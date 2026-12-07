import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { passkeyService } from './service.mjs';

test('La richiesta usa due segreti distinti, scade e può essere annullata', async t => {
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
    assert.equal((await post('/pair/start',{},'https://example.test')).status,403);
    const pair = await (await post('/pair/start',{})).json();
    assert.notEqual(pair.scan,pair.desktop);
    assert.equal((await post('/pair/claim',{desktop:pair.scan})).status,410);
    assert.deepEqual(await (await post('/pair/claim',{desktop:pair.desktop})).json(),{pending:true});
    assert.equal((await post('/enroll/start',{})).status,401);
    assert.equal((await post('/pair/cancel',{desktop:pair.desktop})).status,204);
    assert.equal((await post('/pair/options',{scan:pair.scan})).status,410);
    const expired = await (await post('/pair/start',{})).json();
    db.exec('UPDATE pairing SET expires=0');
    assert.equal((await post('/pair/claim',{desktop:expired.desktop})).status,410);
});
