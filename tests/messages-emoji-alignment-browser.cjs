const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const pw=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{createServer}=require('../server.js'),fixture=require('./messages-fixture.js');
(async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const engine=process.env.TEST_WEBKIT==='1'?'webkit':'chromium',browser=await pw[engine].launch({headless:true}),errors=[];
 try{
  const context=await browser.newContext({viewport:{width:1280,height:1000},reducedMotion:'reduce'});await context.addInitScript(fixture,{});
  await context.route('**/*',async route=>{
   const url=route.request().url();if(!url.startsWith(origin+'/'))return route.fulfill({contentType:'text/javascript',body:''});
   for(const [file,tail]of [['auth-session.js',''],['account-settings-model.js',';window.HarzafiAccountSettings.loadProfile=window.__messagesFixture.createUserProfile;'],['messages-store.js',';window.HarzafiMessages.create=window.__messagesFixture.create;'],['messages-media.js','window.HarzafiMessageMedia=window.__messagesFixture.media;']])if(url.includes('/'+file))return route.fulfill({contentType:'text/javascript',body:tail&&file!=='messages-media.js'?await fs.readFile(path.join(__dirname,'../'+file),'utf8')+tail:tail});
   return route.continue();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/messaggi.html');await page.locator('[data-conversation="a~teacher"]').click();
  await page.waitForFunction(()=>document.documentElement.classList.contains('emoji-ready'));await page.evaluate(()=>document.fonts.ready);
  const texts=['CIAO‼️‼️','Ciao 😊👍🏽!','A 👨‍👩‍👧‍👦 🇮🇹 1️⃣ Z','Prima riga 😊\nSeconda riga ‼️👍🏽','Questo messaggio con emoji 😊 e molte parole deve andare a capo senza spostare la riga o le emoji 👍🏽.','😊👍🏽‼️'];
  const rows=[];
  for(const text of texts){
   await page.locator('#message-input').fill(text);await page.locator('#send-message').click();
   await page.waitForFunction(text=>[...__messagesFixture.rows.get('a~teacher').values()].some(m=>m.senderUid==='a'&&m.text===text),text);
   const sent=await page.evaluate(text=>[...__messagesFixture.rows.get('a~teacher').values()].find(m=>m.senderUid==='a'&&m.text===text).id,text);
   const received=await page.evaluate(text=>__messagesFixture.peerText(text),text);await page.locator(`[data-message-id="${received}"]`).waitFor();rows.push(sent,received);
  }
  async function alignment(body){return body.evaluate(element=>{
   const font=getComputedStyle(element),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font=`${font.fontWeight} ${font.fontSize} ${font.fontFamily}`;
   const cap=ctx.measureText('HI'),capCenter=-(cap.actualBoundingBoxAscent-cap.actualBoundingBoxDescent)/2;
   return [...element.querySelectorAll('.apple-emoji')].map(glyph=>{
    const marker=document.createElement('span');Object.assign(marker.style,{display:'inline-block',width:'0',height:'0',verticalAlign:'baseline'});glyph.after(marker);
    const baseline=marker.getBoundingClientRect().top,art=glyph.querySelector('.apple-emoji-art').getBoundingClientRect(),scale=art.height/parseFloat(getComputedStyle(glyph).height);
    const center=((art.top+art.bottom)/2-baseline)/scale;marker.remove();return {emoji:glyph.textContent,center,capCenter,difference:Math.abs(center-capCenter)};
   });
  });}
  for(const size of [{width:1280,height:1000},{width:390,height:844},{width:320,height:740}]){
   await page.setViewportSize(size);
   for(const id of rows){const body=page.locator(`[data-message-id="${id}"] .message-text`);const values=await alignment(body);assert.ok(values.length);for(const value of values)assert.ok(value.difference<1.4,`${engine} ${size.width}px ${id}: emoji and letter centers must align: ${JSON.stringify(value)}`);}
  }
  // The exact reported sample must have the same geometry before and after delivery.
  const sent=page.locator(`[data-message-id="${rows[0]}"] .message-text`),received=page.locator(`[data-message-id="${rows[1]}"] .message-text`);
  assert.deepEqual(await alignment(sent),await alignment(received));assert.equal(await sent.textContent(),texts[0]);
  for(const zoom of [1.25,1.75]){await page.evaluate(zoom=>document.documentElement.style.zoom=String(zoom),zoom);for(const row of [sent,received])for(const value of await alignment(row))assert.ok(value.difference<1.4,'Zoom preserves the shared baseline');}await page.evaluate(()=>document.documentElement.style.zoom='');
  // Large emoji in reactions and sticker controls retain a centered, unclipped image.
  await page.evaluate(id=>{const f=__messagesFixture,m=f.rows.get('a~teacher').get(id);m.reactions={a:'🥰'};m.stickers={a:'🚀'};f.emit('messages','a~teacher');},rows[1]);
  const chip=page.locator(`[data-message-id="${rows[1]}"] .reaction-chip`);await chip.waitFor();const centered=await chip.evaluate(e=>{const a=e.querySelector('.apple-emoji-art').getBoundingClientRect(),b=e.getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2)<1;});assert.ok(centered);
  await page.locator(`[data-message-id="${rows[1]}"] .message-sticker`).waitFor();
  await sent.scrollIntoViewIfNeeded();await page.locator(`[data-message-id="${rows[0]}"]`).screenshot({path:path.join(os.tmpdir(),`harzafi-emoji-alignment-${engine}.png`)});
  assert.deepEqual(errors,[]);await context.close();console.log(`PASS (${engine}): actual send/receive, reported sample, mixed text, ZWJ, tones, flags, multiline, three widths, zoom, reactions and stickers.`);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
