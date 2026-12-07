// End-to-end WebAuthn test with a virtual platform authenticator on the PC.
// The OS-owned hybrid QR handoff is intentionally not replaced with a website QR.
const assert = require('node:assert/strict');
const http = require('node:http');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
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
        const context=await browser.newContext();
        await context.addInitScript(()=>{
            if(location.pathname.endsWith('/impostazioni.html')) sessionStorage.setItem('testPasswordSignIn','1');
            else sessionStorage.removeItem('testPasswordSignIn');
        });
        await context.route('**/*',async route=>{
            const url=new URL(route.request().url());
            if (url.origin!==origin) return route.fulfill({contentType:'text/javascript',body:''});
            if(url.pathname==='/auth-session.js') return route.fulfill({contentType:'text/javascript',body:`
                const user=${JSON.stringify(user)};
                user.getIdToken=async()=>'fixture-id';
                const auth={currentUser:sessionStorage.getItem('testPasswordSignIn')==='1'?user:null,signInWithCustomToken:async token=>{
                    if(token!=='fixture-custom-token')throw Error('wrong token');sessionStorage.setItem('signed','1');auth.currentUser=user;return {user};
                },signOut:async()=>{sessionStorage.removeItem('signed');auth.currentUser=null;}};
                window.HarzafiSession={auth};window.auth=auth;window.firebase={apps:[{}],auth:()=>auth,firestore:()=>({})};
            `});
            if(url.pathname==='/account-settings.js') return route.fulfill({contentType:'text/javascript',body:"document.querySelectorAll('[hidden]').forEach(x=>x.hidden=false)"});
            if(url.pathname==='/dashboard.html') return route.fulfill({contentType:'text/html',body:'<h1>Dashboard di prova</h1>'});
            await route.continue();
        });
        const desktop=await context.newPage();
        const cdp=await context.newCDPSession(desktop);
        await cdp.send('WebAuthn.enable');
        await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
        await desktop.goto(origin+'/impostazioni.html');
        await desktop.locator('#passkey-register').click({force:true});
        await desktop.getByText('Passkey creata.',{exact:false}).waitFor({timeout:15000});
        await desktop.goto(origin+'/login.html');
        assert.equal(await desktop.locator('#passkey-dialog').isVisible(),false,'la schermata Passkeys resta chiusa prima del click');
        assert.equal(await desktop.locator('#passkey-open').evaluate(button=>getComputedStyle(button).borderRadius),'999px','anche il pulsante d’ingresso passkey è a pillola');
        await desktop.locator('#passkey-open').click();
        await desktop.locator('#passkey-dialog').waitFor({state:'visible'});
        assert.equal(await desktop.locator('#pair-code').count(),0,'il telefono non usa il QR applicativo Harzafi');
        const desktopFrame=await desktop.evaluate(()=>{
            const passkey=document.querySelector('#passkey-dialog');
            const recovery=document.querySelector('#forgot-sheet-modal .modal-content');
            const style=getComputedStyle(document.querySelector('#passkey-dialog'));
            return {passkey:{width:passkey.offsetWidth,height:passkey.offsetHeight},recovery:{width:recovery.offsetWidth,height:recovery.offsetHeight},color:style.color,radius:style.borderRadius,scheme:style.colorScheme,background:style.backgroundImage};
        });
        assert.ok(Math.abs(desktopFrame.passkey.width-desktopFrame.recovery.width)<1 && Math.abs(desktopFrame.passkey.height-desktopFrame.recovery.height)<1,
            'il popup passkey ha le stesse dimensioni del riquadro di recupero su desktop');
        assert.equal(desktopFrame.color,'rgb(29, 29, 31)','il popup passkey usa il tema chiaro');
        assert.equal(desktopFrame.radius,'48px','il popup passkey usa lo stesso raggio desktop del recupero');
        assert.equal(desktopFrame.scheme,'light');
        assert.ok(desktopFrame.background.startsWith('linear-gradient'),'il popup usa lo stesso fondo chiaro sfumato');
        await desktop.locator('#passkey-confirm-view').waitFor({state:'visible',timeout:15000});
        assert.equal(await desktop.locator('#passkey-confirm-title').innerText(),'Vuoi accedere sul web?');
        assert.equal(await desktop.locator('#passkey-confirm-name').innerText(),user.displayName);
        assert.equal(await desktop.locator('.passkey-confirm-card').count(),1,'account e sito condividono un solo riquadro');
        assert.equal(await desktop.locator('.passkey-confirm-divider').count(),1,'una linea divide le due sezioni');
        const actionRadii=await desktop.evaluate(()=>[
            getComputedStyle(document.querySelector('#passkey-confirm-continue')).borderRadius,
            getComputedStyle(document.querySelector('#passkey-confirm-decline')).borderRadius
        ]);
        assert.deepEqual(actionRadii,['999px','999px'],'entrambi i pulsanti d’azione sono a pillola');
        assert.equal(await desktop.url().endsWith('/login.html'),true,'la dashboard non si apre prima della conferma');
        await desktop.setViewportSize({width:390,height:844});
        await desktop.waitForTimeout(450);
        const mobileSheet=await desktop.locator('#forgot-sheet-modal .modal-content').boundingBox();
        assert.ok(mobileSheet && mobileSheet.x>=0 && mobileSheet.x+mobileSheet.width<=390 && mobileSheet.height<=844,
            'la conferma resta interamente visibile su uno schermo mobile');
        await desktop.locator('#passkey-confirm-decline').click();
        await desktop.getByText('Richiesta rifiutata.',{exact:false}).waitFor({state:'visible'});
        assert.equal(await desktop.evaluate(()=>sessionStorage.getItem('signed')),null,'il rifiuto chiude la sessione Firebase');
        await desktop.locator('#passkey-open').click();
        await desktop.locator('#passkey-dialog').waitFor({state:'visible'});
        const mobileFrame=await desktop.evaluate(()=>{
            const passkey=document.querySelector('#passkey-dialog');
            const recovery=document.querySelector('#forgot-sheet-modal .modal-content');
            const style=getComputedStyle(passkey);
            return {passkey:{width:passkey.offsetWidth,height:passkey.offsetHeight},recovery:{width:recovery.offsetWidth,height:recovery.offsetHeight},radius:style.borderRadius};
        });
        assert.ok(Math.abs(mobileFrame.passkey.width-mobileFrame.recovery.width)<1 && Math.abs(mobileFrame.passkey.height-mobileFrame.recovery.height)<1,
            'il popup passkey ha le stesse dimensioni del riquadro di recupero su mobile');
        assert.equal(mobileFrame.radius,'36px','il popup passkey usa lo stesso raggio mobile del recupero');
        await desktop.locator('#passkey-confirm-view').waitFor({state:'visible',timeout:15000});
        await desktop.locator('#passkey-confirm-continue').click();
        await desktop.waitForURL('**/dashboard.html',{timeout:15000});
        assert.equal(await desktop.evaluate(()=>sessionStorage.getItem('harzafi_user_uid')),user.uid);
        console.log('PASS: passkey verificata; rifiuto annulla la sessione; la dashboard si apre solo dopo Continua. Firebase simulato.');
    } finally {await browser.close();server.close();service.locals.store.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
