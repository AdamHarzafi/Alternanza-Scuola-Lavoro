const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const pw=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{createServer}=require('../server.js'),fixture=require('./messages-fixture.js');
(async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const engine=process.env.TEST_WEBKIT==='1'?'webkit':'chromium',browser=await pw[engine].launch({headless:true}),errors=[];
 try{
  for(const viewport of [{width:390,height:844},{width:1440,height:1000}]){
   const context=await browser.newContext({viewport});await context.addInitScript(fixture,{history:true});
   await context.addInitScript(()=>{
    const f=__messagesFixture,now=Date.now(),canvas=document.createElement('canvas');canvas.width=300;canvas.height=1600;canvas.getContext('2d').fillRect(0,0,300,1600);f.photoUrl=canvas.toDataURL('image/png');f.photoWaiters=[];
    const mediaLoad=f.media.load;f.media.load=async attachment=>{if(attachment.path.includes('/late-photo/')){await new Promise(resolve=>f.photoWaiters.push(resolve));return f.photoUrl;}return mediaLoad(attachment);};
    f.rows.get('a~teacher').set('late-photo',{id:'late-photo',senderUid:'teacher',text:'',type:'image',attachment:{path:'message_media/a~teacher/late-photo/portrait.png',name:'Foto di prova.png',mime:'image/png',size:2000},replyTo:'',reactions:{},createdAt:f.ts(now-2000)});
    f.rows.get('a~teacher').set('last-opening',{id:'last-opening',senderUid:'teacher',text:'Ultimo messaggio della conversazione.',replyTo:'',reactions:{},createdAt:f.ts(now-1000)});
    f.chats.set('a~b',{members:['a','b'],createdBy:'a',lastText:'Seconda chat',lastSender:'b',lastMessageId:'other-last',updatedAt:f.ts(now)});
    f.rows.set('a~b',new Map(Array.from({length:45},(_,i)=>['other-'+i,{id:'other-'+i,senderUid:'b',text:'Messaggio nella seconda chat '+i,replyTo:'',reactions:{},createdAt:f.ts(now-45000+i*1000)}])));
    const create=f.create;f.create=(...args)=>{const store=create(...args),listen=store.listen;store.listen=(id,receive,fail)=>{let live=true,first=true;receive({docs:[],metadata:{fromCache:true}});const stop=listen(id,snapshot=>{if(first){first=false;setTimeout(()=>{if(live)receive(snapshot);},80);}else if(live)receive(snapshot);},fail);return()=>{live=false;stop();};};return store;};
   });
   await context.route('**/*',async route=>{const url=route.request().url();if(!url.startsWith(origin+'/'))return route.fulfill({contentType:'text/javascript',body:''});for(const [file,tail]of [['auth-session.js',''],['account-settings-model.js',';window.HarzafiAccountSettings.loadProfile=window.__messagesFixture.createUserProfile;'],['messages-store.js',';window.HarzafiMessages.create=window.__messagesFixture.create;'],['messages-media.js','window.HarzafiMessageMedia=window.__messagesFixture.media;']])if(url.includes('/'+file))return route.fulfill({contentType:'text/javascript',body:tail&&file!=='messages-media.js'?await fs.readFile(path.join(__dirname,'../'+file),'utf8')+tail:tail});return route.continue();});
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/messaggi.html');
   const gap=()=>page.locator('#message-scroll').evaluate(e=>e.scrollHeight-e.scrollTop-e.clientHeight);
   const settled=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
   async function open(id){const item=page.locator(`[data-conversation="${id}"]`);if(!await item.isVisible())await page.locator('.mobile-back').click();await item.click();await page.waitForFunction(id=>document.querySelector('.conversation-item[aria-current="true"]')?.dataset.conversation===id,id);await page.locator('.message-row').first().waitFor();await settled();}
   await open('a~teacher');await page.waitForFunction(()=>__messagesFixture.photoWaiters.length>0);assert.ok(await gap()<2,'Opening immediately shows the latest message');
   await page.evaluate(()=>__messagesFixture.photoWaiters.splice(0).forEach(resolve=>resolve()));await page.waitForFunction(()=>document.querySelector('[data-message-id="late-photo"] img')?.naturalHeight===1600);await settled();
   assert.ok(await gap()<2,`A photo finishing after opening must not leave the latest message below the viewport (${engine}, ${viewport.width}px, gap ${await gap()})`);
   // Quotes, typography and other asynchronous layout changes must follow the same rule.
   await page.addStyleTag({content:'.message-bubble{line-height:2.4!important}'});await settled();assert.ok(await gap()<2,'Late text layout stays anchored to the end');
   await page.locator('#message-scroll').evaluate(e=>e.scrollTop-=450);await settled();const reading=await page.locator('#message-scroll').evaluate(e=>e.scrollTop);assert.ok(await gap()>200);
   await page.evaluate(()=>__messagesFixture.peerText('Un nuovo messaggio mentre leggi quelli precedenti.'));await page.locator('#new-messages-indicator').waitFor({state:'visible'});await settled();assert.ok(Math.abs(await page.locator('#message-scroll').evaluate(e=>e.scrollTop)-reading)<2,'Incoming messages preserve an older reading position');
   await page.addStyleTag({content:'.message-bubble{line-height:2.8!important}'});await settled();assert.ok(Math.abs(await page.locator('#message-scroll').evaluate(e=>e.scrollTop)-reading)<2,'A layout update cannot override intentional reading');
   await page.locator('#new-messages-indicator').click();await page.waitForFunction(()=>{const e=document.querySelector('#message-scroll');return e.scrollHeight-e.scrollTop-e.clientHeight<2;});
   await open('a~b');assert.ok(await gap()<2,'Switching chats also opens at the latest message');
   await page.locator('#message-scroll').evaluate(e=>e.scrollTop=0);await settled();await open('a~teacher');await settled();assert.ok(await gap()<2,'Reopening a chat starts from its latest message');
   await page.waitForFunction(()=>__messagesFixture.photoWaiters.length>0);await page.locator('#message-scroll').hover();await page.mouse.wheel(0,-450);await page.waitForFunction(()=>{const e=document.querySelector('#message-scroll');return e.scrollHeight-e.scrollTop-e.clientHeight>200;});await settled();
   const beforePhoto=await page.locator('#message-scroll').evaluate(e=>e.scrollTop);await page.evaluate(()=>__messagesFixture.photoWaiters.splice(0).forEach(resolve=>resolve()));await page.waitForFunction(()=>document.querySelector('[data-message-id="late-photo"] img')?.naturalHeight===1600);await settled();
   assert.ok(Math.abs(await page.locator('#message-scroll').evaluate(e=>e.scrollTop)-beforePhoto)<2,'A late photo must respect a user wheel gesture toward older messages');
   await page.locator('#load-older').click();await page.waitForFunction(()=>document.querySelectorAll('.message-row').length>50);await settled();assert.ok(await gap()>100,'Loading older messages must not pull the reader back to the end');
   await context.close();
  }
  assert.deepEqual(errors,[]);console.log(`PASS (${engine}): opening/reopening and switching chats, late portrait image and text layout, intentional reading, incoming indicator and older messages.`);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
