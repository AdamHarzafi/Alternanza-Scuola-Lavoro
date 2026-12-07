// Isolated two-device test. A virtual authenticator performs real registration and signing.
const assert = require('node:assert/strict');
const http = require('node:http');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const {PNG} = require('pngjs');
const jsQR = require('jsqr');
const {createServer} = require('../server.js');
const {once} = require('node:events');

(async () => {
    const {passkeyService} = await import('./service.mjs');
    const staticServer = createServer();
    let service;
    const server = http.createServer((req,res)=>{
        if (req.url.startsWith('/api/passkeys/')) { req.url=req.url.slice(13); return service(req,res); }
        staticServer.emit('request',req,res);
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    const origin='http://localhost:'+server.address().port;
    const user={uid:'fsl-test',email:'passkeys@example.test',displayName:'Prova FSL',isAnonymous:false};
    service=passkeyService({origin,database:':memory:',identity:{
        verifyIdToken:async token=>{assert.equal(token,'fixture-id');return {...user,auth_time:Math.floor(Date.now()/1000),firebase:{sign_in_provider:'password'}};},
        getUser:async uid=>{assert.equal(uid,user.uid);return user;},
        createCustomToken:async uid=>{assert.equal(uid,user.uid);return 'fixture-custom-token';}
    }});
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true});
    try {
        const pc=await browser.newContext(), phone=await browser.newContext({viewport:{width:390,height:844}});
        for(const [ctx,isPhone] of [[pc,false],[phone,true]]){
            await ctx.route('**/*',async route=>{
                const url=new URL(route.request().url());
                if (url.origin!==origin) return route.fulfill({contentType:'text/javascript',body:''});
                if(url.pathname==='/auth-session.js') return route.fulfill({contentType:'text/javascript',body:`
                    const user=${JSON.stringify(user)};user.getIdToken=async()=>'fixture-id';
                    const auth={currentUser:${isPhone}||sessionStorage.signed?user:null,signInWithCustomToken:async token=>{
                        if(token!=='fixture-custom-token')throw Error('wrong token');sessionStorage.signed='1';auth.currentUser=user;return {user};}};
                    window.HarzafiSession={auth};window.firebase={apps:[{}],auth:()=>auth,firestore:()=>({})};
                `});
                if(url.pathname==='/account-settings.js') return route.fulfill({contentType:'text/javascript',body:"document.querySelectorAll('[hidden]').forEach(x=>x.hidden=false)"});
                if(url.pathname==='/dashboard.html') return route.fulfill({contentType:'text/html',body:'<h1>Dashboard di prova</h1>'});
                await route.continue();
            });
        }
        const mobile=await phone.newPage(), desktop=await pc.newPage();
        const cdp=await phone.newCDPSession(mobile);
        await cdp.send('WebAuthn.enable');
        await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
        await mobile.goto(origin+'/impostazioni.html');
        await mobile.locator('#passkey-register').click({force:true});
        await mobile.getByText('Passkey creata.',{exact:false}).waitFor({timeout:15000});
        await desktop.goto(origin+'/login.html');
        assert.equal(await desktop.locator('#passkey-dialog').isVisible(),false,'la schermata Passkeys resta chiusa prima del click');
        await desktop.locator('#passkey-open').click();
        await desktop.locator('#passkey-dialog').waitFor({state:'visible'});
        const png=PNG.sync.read(await desktop.locator('#passkey-art').screenshot());
        const scan=jsQR(new Uint8ClampedArray(png.data),png.width,png.height);
        assert.ok(scan,'QR leggibile');assert.equal(new URL(scan.data).origin,origin);
        const code=(await desktop.locator('#pair-code').innerText()).replace(/\s/g,'');
        const pairing = /^#passkey=([A-Za-z0-9_-]{43})\.(\d{6})$/.exec(new URL(scan.data).hash);
        assert.ok(pairing,'QR contiene token di sessione e codice di confronto');
        assert.equal(pairing[2],code,'codice breve coerente col PC');
        await mobile.goto(scan.data);
        assert.equal((await mobile.locator('#pair-code').innerText()).replace(/\s/g,''),code,'codice coerente sui due dispositivi');
        await mobile.waitForFunction(()=>document.querySelector('#passkey-heading')?.textContent==='Accesso confermato'||!document.querySelector('#pair-approve')?.hidden,{timeout:15000});
        if (await mobile.locator('#pair-approve').isVisible()) await mobile.locator('#pair-approve').click();
        await mobile.getByText('Accesso confermato',{exact:true}).waitFor();
        await desktop.waitForURL('**/dashboard.html',{timeout:15000});
        assert.equal(await desktop.evaluate(()=>sessionStorage.getItem('harzafi_user_uid')),user.uid);
        console.log('PASS: QR decodificato, firma WebAuthn verificata e dashboard raggiunta dal PC con UID atteso. Firebase simulato.');
    } finally {await browser.close();server.close();service.locals.store.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
