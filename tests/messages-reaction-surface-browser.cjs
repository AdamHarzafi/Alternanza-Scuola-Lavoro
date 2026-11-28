const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const pw=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{createServer}=require('../server.js'),fixture=require('./messages-fixture.js');
(async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`,engine=process.env.TEST_WEBKIT==='1'?'webkit':'chromium',browser=await pw[engine].launch({headless:true}),errors=[];
 try{
  for(const width of [320,390,1440]){
   const context=await browser.newContext({viewport:{width,height:900}});await context.addInitScript(fixture,{});
   await context.route('**/*',async route=>{const url=route.request().url();if(!url.startsWith(origin+'/'))return route.fulfill({contentType:'text/javascript',body:''});for(const [file,tail]of [['auth-session.js',''],['account-settings-model.js',';window.HarzafiAccountSettings.loadProfile=window.__messagesFixture.createUserProfile;'],['messages-store.js',';window.HarzafiMessages.create=window.__messagesFixture.create;'],['messages-media.js','window.HarzafiMessageMedia=window.__messagesFixture.media;']])if(url.includes('/'+file))return route.fulfill({contentType:'text/javascript',body:tail&&file!=='messages-media.js'?await fs.readFile(path.join(__dirname,'../'+file),'utf8')+tail:tail});return route.continue();});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/messaggi.html');await page.locator('[data-conversation="a~teacher"]').click();await page.locator('[data-message-id="m1"]').waitFor();await page.waitForFunction(()=>document.documentElement.classList.contains('emoji-ready'));
   for(const id of ['m1','m2']){
    await page.locator('#message-scroll').focus();await page.locator(`[data-message-id="${id}"] .message-bubble`).click({button:'right'});await page.locator('#message-actions').waitFor({state:'visible'});
    await page.waitForFunction(()=>{const e=document.querySelector('#reaction-more img');return e?.complete&&e.naturalWidth>0&&document.querySelector('.reaction-glass-surface')?.style.clipPath;});
    await page.waitForFunction(()=>!document.querySelector('#message-actions').getAnimations({subtree:true}).some(a=>a.playState==='running'));
    const geometry=await page.evaluate(()=>{
     const picker=document.querySelector('#reaction-picker'),surface=picker.querySelector('.reaction-glass-surface'),button=document.querySelector('#reaction-more'),image=button.querySelector('img'),p=picker.getBoundingClientRect(),b=button.getBoundingClientRect(),i=image.getBoundingClientRect(),s=surface.getBoundingClientRect(),style=getComputedStyle(surface),bs=getComputedStyle(button);
     return{src:image.getAttribute('src'),surfaces:picker.querySelectorAll('.reaction-glass-surface').length,clip:style.clipPath,blur:style.backdropFilter||style.webkitBackdropFilter,background:bs.backgroundColor,border:bs.borderTopWidth,before:getComputedStyle(button,'::before').content,iconDx:Math.abs(i.x+i.width/2-b.x-b.width/2),iconDy:Math.abs(i.y+i.height/2-b.y-b.height/2),below:b.y+b.height/2-p.bottom,tailBottom:s.bottom,previewTop:document.querySelector('#action-message-text').getBoundingClientRect().top,left:p.left,right:p.right,barHeight:p.height,hasOutline:!!surface.querySelector('path')?.getAttribute('d')};
    });
    assert.equal(geometry.src,'IMMAGINI/BOTTONE%20EMOJI.svg');assert.equal(geometry.surfaces,1);assert.match(geometry.clip,/path/);assert.match(geometry.blur,/blur/);assert.equal(geometry.background,'rgba(0, 0, 0, 0)');assert.equal(geometry.border,'0px');assert.equal(geometry.before,'none');assert.ok(geometry.iconDx<1&&geometry.iconDy<1);assert.ok(Math.abs(geometry.below-14)<1);assert.ok(geometry.previewTop>=geometry.tailBottom-1,'The whole thought tail clears the lifted message');assert.ok(geometry.left>=0&&geometry.right<=width&&geometry.barHeight===64&&geometry.hasOutline,JSON.stringify(geometry));
    if(width===390)await page.screenshot({path:path.join(os.tmpdir(),`harzafi-reaction-surface-${engine}-${id}.png`)});
    await page.locator('#reaction-more').click();await page.locator('#reaction-emoji-picker').waitFor({state:'visible'});await page.keyboard.press('Escape');await page.locator('#reaction-emoji-picker').waitFor({state:'hidden'});await page.keyboard.press('Escape');await page.locator('#message-actions').waitFor({state:'hidden'});
    assert.equal(await page.locator('#message-scroll').evaluate(e=>getComputedStyle(e).outlineStyle),'none','Esc after a pointer-opened menu leaves no blue line under history');
   }
   await page.keyboard.press('Tab');await page.locator('#message-scroll').focus();assert.equal(await page.locator('#message-scroll').evaluate(e=>getComputedStyle(e).outlineStyle),'solid','Real Tab navigation retains a visible focus indicator');
   await context.close();
  }
  assert.deepEqual(errors,[]);console.log(`PASS (${engine}): supplied SVG, connected glass outline and tail, centered 44px control, own/incoming geometry, three sizes, picker/Escape transitions and keyboard focus.`);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
