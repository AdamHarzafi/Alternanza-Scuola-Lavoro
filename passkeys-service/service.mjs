import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { DatabaseSync } from 'node:sqlite';
import { schema, registerRoutes } from './routes.mjs';
export function passkeyService({ origin, database, identity }) {
    const db = new DatabaseSync(database);
    db.exec(schema);
    const app = express();
    app.locals.store = db;
    app.disable('x-powered-by');
    app.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        res.vary('Origin');
        if (req.headers.origin !== origin) return res.sendStatus(403);
        res.set('Access-Control-Allow-Origin', origin);
        res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
        if (req.method === 'OPTIONS') return res.sendStatus(204);
        if (req.method !== 'POST' || !req.is('application/json')) return res.sendStatus(415);
        next();
    });
    app.use(rateLimit({ windowMs: 60000, limit: 150 }), express.json({ limit: '32kb' }));
    const starts = rateLimit({ windowMs: 60000, limit: 15 });
    registerRoutes((path, handler) => {
        app.post(path, ...(path.endsWith('/start') ? [starts] : []), handler);
    }, {
        prepare: sql => db.prepare(sql),
        transaction(fn) {
            db.exec('BEGIN IMMEDIATE');
            try { fn(); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
        }
    }, identity, origin);
    app.use((err, _req, res, _next) => {
        res.status(Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 503).json({ error:'request_failed' });
    });
    return app;
}
