import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { passkeyService } from './service.mjs';

test('La richiesta nativa WebAuthn scade e la sessione è monouso', async t => {
    const dir = await mkdtemp(join(tmpdir(), 'fsl-pair-'));
    const database = join(dir,'test.sqlite');
    const app = passkeyService({origin:'http://localhost', database, identity:{}});
    const server = app.listen(0,'127.0.0.1');
    await once(server,'listening');
    const db = new DatabaseSync(database);
    t.after(async () => { await new Promise(resolve=>server.close(resolve)); db.close(); app.locals.store.close(); await rm(dir,{recursive:true}); });
    function post(path, body, origin='http://localhost') {
        return fetch('http://127.0.0.1:'+server.address().port+path, {method:'POST',
            headers:{Origin:origin, 'Content-Type':'application/json'}, body:JSON.stringify(body)});
    }
    assert.equal((await post('/auth/start',{},'https://example.test')).status,403);
    assert.equal((await post('/pair/start',{})).status,404,'il QR applicativo non è più disponibile');
    assert.equal((await post('/enroll/start',{})).status,401);
    const native = await (await post('/auth/start',{})).json();
    assert.match(native.ticket,/^[A-Za-z0-9_-]{43}$/);
    assert.equal(native.options.rpId,'localhost');
    assert.equal(native.options.userVerification,'required');
    assert.deepEqual(native.options.hints,['hybrid','client-device']);
    const stored = db.prepare('SELECT ticket FROM auth_sessions').get();
    assert.notEqual(stored.ticket,native.ticket,'il server conserva solo l’hash del ticket');
    db.exec('UPDATE auth_sessions SET expires=0');
    assert.equal((await post('/auth/finish',{ticket:native.ticket,credential:{id:'cred'}})).status,410);
    assert.equal((await post('/pair/options',{scan:'x'.repeat(43)})).status,404);
});
