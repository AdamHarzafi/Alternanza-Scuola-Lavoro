import { randomBytes, createHash } from 'node:crypto';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';

const fresh = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('hex');
const now = () => Math.floor(Date.now() / 1000);
const validKey = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
function reject(status) { throw Object.assign(new Error('Request rejected'), { status }); }

export const schema = `
        CREATE TABLE IF NOT EXISTS credentials (id TEXT PRIMARY KEY, uid TEXT NOT NULL, publicKey BLOB NOT NULL, counter INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS user_keys ON credentials(uid);
        CREATE TABLE IF NOT EXISTS enrollment (ticket TEXT PRIMARY KEY, uid TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS auth_sessions (ticket TEXT PRIMARY KEY, challenge TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
`;

export function registerRoutes(route, db, identity, origin) {
    const rpID = new URL(origin).hostname;
    function purge() {
        db.prepare('DELETE FROM enrollment WHERE expires <= ?').run(now());
        db.prepare('DELETE FROM auth_sessions WHERE expires <= ?').run(now());
    }
    async function recentAccount(req) {
        const bearer = /^Bearer ([^ ]+)$/.exec(req.get('Authorization') || '');
        if (!bearer) reject(401);
        const account = await identity.verifyIdToken(bearer[1], true).catch(() => reject(401));
        if (!account.email || account.firebase?.sign_in_provider !== 'password' || !account.auth_time || now() - account.auth_time > 300) reject(401);
        return account;
    }
    function expected(challenge) {
        return { expectedRPID: rpID, expectedOrigin: origin, expectedChallenge: challenge, requireUserVerification: true };
    }
    route('/enroll/start', async (req, res) => {
        const account = await recentAccount(req);
        purge();
        const keys = db.prepare('SELECT id FROM credentials WHERE uid=?').all(account.uid);
        const options = await generateRegistrationOptions({ rpName: 'Harzafi FSL', rpID, userName: account.email,
            userID: createHash('sha256').update(account.uid).digest(), excludeCredentials: keys,
            attestationType: 'none', authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
        const ticket = fresh();
        db.prepare('INSERT INTO enrollment VALUES (?,?,?,?)').run(digest(ticket), account.uid, options.challenge, now()+120);
        res.json({ options, ticket });
    });
    route('/enroll/finish', async (req, res) => {
        const account = await recentAccount(req);
        if (!validKey(req.body.ticket)) reject(400);
        const pending = db.prepare('DELETE FROM enrollment WHERE ticket=? AND uid=? AND expires>? RETURNING challenge').get(digest(req.body.ticket), account.uid, now());
        if (!pending) reject(410);
        const verified = await verifyRegistrationResponse({ ...expected(pending.challenge), response: req.body.credential }).catch(() => reject(403));
        if (!verified.verified) reject(403);
        const {id, publicKey, counter} = verified.registrationInfo.credential;
        const added = db.prepare('INSERT OR IGNORE INTO credentials VALUES (?,?,?,?)').run(id, account.uid, publicKey, counter);
        if (!added.changes) reject(409);
        res.json({ registered: true });
    });
    route('/enroll/remove', async (req, res) => {
        const account = await recentAccount(req);
        if (typeof req.body.id !== 'string' || req.body.id.length > 1500) reject(400);
        db.prepare('DELETE FROM credentials WHERE id=? AND uid=?').run(req.body.id,account.uid);
        res.sendStatus(204);
    });
    route('/auth/start', async (_req, res) => {
        purge();
        const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
        // Ask the browser to prioritize the platform's secure phone-to-computer flow.
        // Unsupported browsers ignore hints and keep their regular passkey chooser.
        options.hints = ['hybrid', 'client-device'];
        const ticket = fresh();
        const expires = now()+180;
        db.prepare('INSERT INTO auth_sessions VALUES (?,?,?,0)').run(digest(ticket), options.challenge, expires);
        res.json({ ticket, options, expires });
    });
    route('/auth/finish', async (req, res) => {
        const {ticket, credential} = req.body;
        if (!validKey(ticket) || typeof credential?.id !== 'string' || credential.id.length > 1500) reject(400);
        const pending = db.prepare('UPDATE auth_sessions SET attempts=attempts+1 WHERE ticket=? AND expires>? AND attempts<5 RETURNING challenge')
            .get(digest(ticket), now());
        if (!pending) reject(410);
        const key = db.prepare('SELECT * FROM credentials WHERE id=?').get(credential.id);
        if (!key) reject(403);
        const stored = {id:key.id, publicKey:new Uint8Array(key.publicKey), counter:key.counter};
        const result = await verifyAuthenticationResponse({ ...expected(pending.challenge), credential:stored, response:credential }).catch(() => reject(403));
        if (!result.verified) reject(403);
        const user = await identity.getUser(key.uid);
        if (!user.email || user.disabled) reject(403);
        const token = await identity.createCustomToken(user.uid);
        db.transaction(() => {
            const updated = db.prepare('UPDATE credentials SET counter=? WHERE id=? AND counter=?')
                .run(result.authenticationInfo.newCounter, key.id, key.counter);
            const consumed = db.prepare('DELETE FROM auth_sessions WHERE ticket=? AND expires>?').run(digest(ticket), now());
            if (!updated.changes || !consumed.changes) reject(409);
        });
        res.json({ token });
    });
}
