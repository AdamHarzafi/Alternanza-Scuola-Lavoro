import { randomBytes, randomInt, createHash, timingSafeEqual } from 'node:crypto';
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
        CREATE TABLE IF NOT EXISTS pairing (scan TEXT PRIMARY KEY, desktop TEXT UNIQUE NOT NULL, code TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, approved TEXT);
`;

export function registerRoutes(route, db, identity, origin) {
    const rpID = new URL(origin).hostname;
    function purge() {
        db.prepare('DELETE FROM enrollment WHERE expires <= ?').run(now());
        db.prepare('DELETE FROM pairing WHERE expires <= ?').run(now());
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
    route('/pair/start', async (_req, res) => {
        purge();
        const scan = fresh(), desktop = fresh(), code = String(randomInt(1000000)).padStart(6, '0');
        const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
        const expires = now()+180;
        db.prepare('INSERT INTO pairing(scan,desktop,code,challenge,expires) VALUES (?,?,?,?,?)')
          .run(digest(scan), digest(desktop), digest(code), options.challenge, expires);
        res.json({ scan, desktop, code, expires });
    });
    route('/pair/options', (req, res) => {
        if (!validKey(req.body.scan)) reject(400);
        const row = db.prepare('SELECT challenge FROM pairing WHERE scan=? AND approved IS NULL AND expires>? AND attempts<5').get(digest(req.body.scan), now());
        if (!row) reject(410);
        res.json({ challenge: row.challenge, rpId: rpID, timeout: 90000, userVerification: 'required' });
    });
    route('/pair/approve', async (req, res) => {
        const {scan, code, credential} = req.body;
        if (!validKey(scan) || typeof code !== 'string' || !/^\d{6}$/.test(code) || typeof credential?.id !== 'string') reject(400);
        const row = db.prepare('UPDATE pairing SET attempts=attempts+1 WHERE scan=? AND approved IS NULL AND expires>? AND attempts<5 RETURNING challenge,code').get(digest(scan), now());
        if (!row) reject(410);
        if (!timingSafeEqual(Buffer.from(row.code), Buffer.from(digest(code)))) reject(403);
        const key = db.prepare('SELECT * FROM credentials WHERE id=?').get(credential.id);
        if (!key) reject(403);
        const stored = {id:key.id, publicKey:new Uint8Array(key.publicKey), counter:key.counter};
        const result = await verifyAuthenticationResponse({ ...expected(row.challenge), credential:stored, response:credential }).catch(() => reject(403));
        if (!result.verified) reject(403);
        db.transaction(() => {
            const updated = db.prepare('UPDATE credentials SET counter=? WHERE id=? AND counter=?').run(result.authenticationInfo.newCounter, key.id, key.counter);
            const approved = db.prepare('UPDATE pairing SET approved=? WHERE scan=? AND approved IS NULL AND expires>?').run(key.uid, digest(scan), now());
            if (!updated.changes || !approved.changes) reject(409);
        });
        res.json({ approved:true });
    });
    route('/pair/claim', async (req, res) => {
        if (!validKey(req.body.desktop)) reject(400);
        const desktop = digest(req.body.desktop);
        const row = db.prepare('SELECT approved FROM pairing WHERE desktop=? AND expires>? AND attempts<=5').get(desktop, now());
        if (!row) reject(410);
        if (!row.approved) return res.json({ pending:true });
        const user = await identity.getUser(row.approved);
        if (!user.email || user.disabled) reject(403);
        const token = await identity.createCustomToken(user.uid);
        const consumed = db.prepare('DELETE FROM pairing WHERE desktop=? AND approved=? AND expires>?').run(desktop, user.uid, now());
        if (!consumed.changes) reject(410);
        res.json({ token });
    });
    route('/pair/cancel', (req, res) => {
        if (!validKey(req.body.desktop)) reject(400);
        db.prepare('DELETE FROM pairing WHERE desktop=?').run(digest(req.body.desktop));
        res.sendStatus(204);
    });
}
