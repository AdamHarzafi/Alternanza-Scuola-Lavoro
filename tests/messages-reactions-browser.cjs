// All accounts, messages, preferences, sharing and failures are local fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const pw=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{createServer}=require('../server.js'),fixture=require('./messages-fixture.js');
(async()=>{
 const server=createServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin=`http://127.0.0.1:${server.address().port}`;
 const engine=process.env.TEST_WEBKIT==='1'?'webkit':'chromium',browser=await pw[engine].launch({headless:true}),errors=[];
 try{
  async function open(viewport={width:390,height:844},reduced=false){
   const context=await browser.newContext({viewport,reducedMotion:reduced?'reduce':'no-preference'});await context.addInitScript(fixture,{});
   await context.route('**/*',async route=>{
    const url=route.request().url();if(!url.startsWith(origin+'/'))return route.fulfill({contentType:'text/javascript',body:''});
    for(const [file,tail]of [['auth-session.js',''],['account-settings-model.js',';window.HarzafiAccountSettings.loadProfile=window.__messagesFixture.createUserProfile;'],['messages-store.js',';window.HarzafiMessages.create=window.__messagesFixture.create;'],['messages-media.js','window.HarzafiMessageMedia=window.__messagesFixture.media;']])if(url.includes('/'+file))return route.fulfill({contentType:'text/javascript',body:tail&&file!=='messages-media.js'?await fs.readFile(path.join(__dirname,'../'+file),'utf8')+tail:tail});
    return route.continue();
   });
   const page=await context.newPage();page.setDefaultTimeout(7000);page.on('pageerror',error=>errors.push(error.stack||error.message));
   await page.goto(origin+'/messaggi.html');await page.locator('[data-conversation="a~teacher"]').click();await page.locator('[data-message-id="m1"]').waitFor();
   await page.waitForFunction(()=>window.HarzafiEmoji?.catalog?.length>3000&&document.documentElement.classList.contains('emoji-ready'));
   return {context,page};
  }
  async function actions(page,id='m1'){
   await page.locator(`[data-message-id="${id}"] .bubble-actions`).click();await page.locator('#message-actions').waitFor({state:'visible'});
   await page.waitForFunction(()=>!document.querySelector('#message-actions').getAnimations({subtree:true}).some(a=>a.playState==='running'));
  }
  async function selection(page,id='m1'){
   await actions(page,id);await page.locator('#more-message-action').click();await page.locator('#message-actions').waitFor({state:'hidden'});
   await page.waitForFunction(()=>document.querySelector('#active-conversation').classList.contains('selection-active'));
  }
  for(const viewport of [{width:320,height:740},{width:390,height:844},{width:834,height:1194},{width:1440,height:1000}]){
   const {context,page}=await open(viewport);
   await actions(page);
   const strip=page.locator('#reaction-picker .reaction-picker-scroll');assert.ok(await strip.locator('button').count()>=26);
   const sizes=await strip.evaluate(e=>({available:e.clientWidth,total:e.scrollWidth}));assert.ok(sizes.total>sizes.available,'The reaction strip is genuinely scrollable');
   await strip.hover();await page.mouse.wheel(0,360);await page.waitForFunction(()=>document.querySelector('.reaction-picker-scroll').scrollLeft>20);
   await page.locator('#reaction-more').click();await page.locator('#reaction-emoji-picker').waitFor({state:'visible'});
   assert.equal(await page.locator('#reaction-more').getAttribute('aria-expanded'),'true');assert.equal(await page.locator('#message-actions .action-menu').isVisible(),false);
   assert.ok(await page.locator('#emoji-picker-categories button').count()>=6);assert.ok(await page.locator('#reaction-emoji-grid .reaction-choice').count()>20);
   const category=page.locator('#emoji-picker-categories button').nth(2);await category.click();assert.equal(await category.getAttribute('aria-pressed'),'true');
   const choices=page.locator('#reaction-emoji-grid .reaction-choice');await choices.first().focus();await choices.first().press('ArrowRight');
   assert.equal(await choices.nth(1).evaluate(e=>e===document.activeElement),true,'ArrowRight moves focus to the next emoji');
   await page.keyboard.press('ArrowDown');assert.ok(await page.locator('#reaction-emoji-grid').evaluate(e=>[...e.children].indexOf(document.activeElement)>1),'ArrowDown follows the visual grid');
   await page.keyboard.press('Home');assert.equal(await choices.first().evaluate(e=>e===document.activeElement),true);
   await page.keyboard.press('End');assert.equal(await choices.last().evaluate(e=>e===document.activeElement),true);assert.equal(await page.locator('#reaction-emoji-grid .reaction-choice[tabindex="0"]').count(),1,'The emoji grid has one tab stop');
   await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.querySelector('#message-actions').contains(document.activeElement)&&!document.querySelector('#reaction-emoji-grid').contains(document.activeElement)),true,'Tab exits the grid while staying inside the dialog');
   await page.locator('#emoji-picker-search').fill('unarisercasenzarisultati');assert.equal(await page.locator('#reaction-emoji-grid .reaction-choice').count(),0);assert.match(await page.locator('#emoji-picker-status').innerText(),/Nessuna emoji/);
   await page.locator('#emoji-picker-search').fill('razzo');const rocket=page.locator('#reaction-emoji-grid .reaction-choice[data-emoji="🚀"]');await rocket.waitFor();
   assert.equal(await page.locator('#reaction-emoji-grid .reaction-choice').first().getAttribute('data-emoji'),'🚀','An exact label ranks ahead of substrings such as imbarazzo');
   await page.evaluate(()=>__messagesFixture.emit('states','a~teacher'));assert.equal(await page.locator('#reaction-emoji-picker').isVisible(),true);assert.equal(await page.locator('#emoji-picker-search').inputValue(),'razzo','Read snapshots preserve the open selector and search');
   const geometry=await page.evaluate(()=>{const d=document.querySelector('#message-actions').getBoundingClientRect(),grid=document.querySelector('#reaction-emoji-grid').getBoundingClientRect();return{x:d.x,right:d.right,y:d.y,bottom:d.bottom,gridWidth:grid.width,overflow:document.documentElement.scrollWidth>innerWidth+1};});
   assert.ok(!geometry.overflow&&geometry.x>=0&&geometry.right<=viewport.width+1&&geometry.y>=0&&geometry.bottom<=viewport.height+1&&geometry.gridWidth>100,JSON.stringify({viewport,...geometry}));
   if(viewport.width===390||viewport.width===1440)await page.screenshot({path:path.join(os.tmpdir(),`harzafi-reaction-picker-${engine}-${viewport.width}.png`)});
   await rocket.click();await page.locator('#message-actions').waitFor({state:'hidden'});
   await page.waitForFunction(()=>__messagesFixture.rows.get('a~teacher').get('m1').reactions.a==='🚀');
   assert.equal(await page.locator('[data-message-id="m1"] .reaction-chip[aria-pressed="true"]').textContent(),'🚀','A custom reaction appears on the actual message');
   await actions(page);await page.evaluate(()=>__messagesFixture.failNextReaction=true);await page.locator('#reaction-picker [data-emoji="🔥"]').click();
   await page.getByText('La reazione non è stata salvata. Riprova.',{exact:true}).waitFor();assert.equal(await page.locator('#message-actions').isVisible(),true);
   assert.equal(await page.locator('#reaction-picker [data-emoji="🔥"]').isDisabled(),false);assert.equal(await page.evaluate(()=>__messagesFixture.rows.get('a~teacher').get('m1').reactions.a),'🚀');
   await page.locator('#reaction-picker [data-emoji="🔥"]').click();await page.locator('#message-actions').waitFor({state:'hidden'});
   await page.waitForFunction(()=>__messagesFixture.rows.get('a~teacher').get('m1').reactions.a==='🔥');
   await actions(page);await page.locator('#reaction-more').click();await page.locator('#reaction-emoji-picker').waitFor({state:'visible'});await page.keyboard.press('Escape');
   await page.locator('#reaction-emoji-picker').waitFor({state:'hidden'});assert.equal(await page.locator('#message-actions').isVisible(),true,'First Escape returns from the selector to message actions');
   await page.keyboard.press('Escape');await page.locator('#message-actions').waitFor({state:'hidden'});
   await selection(page);assert.equal(await page.locator('[data-message-id="m1"]>.message-select-toggle').getAttribute('aria-pressed'),'true');
   await page.locator('[data-message-id="m2"]>.message-select-toggle').click();assert.equal(await page.locator('#selection-count').innerText(),'2 messaggi');
   assert.equal(await page.locator('#message-form').isVisible(),false);assert.equal(await page.locator('#selection-delete').isEnabled(),true);
   if(viewport.width===390)await page.screenshot({path:path.join(os.tmpdir(),`harzafi-message-selection-${engine}.png`)});
   await page.locator('#selection-delete').click();await page.locator('#hide-selected-dialog').waitFor({state:'visible'});await page.locator('#cancel-hide-selected').click();await page.locator('#hide-selected-dialog').waitFor({state:'hidden'});assert.equal(await page.locator('#selection-count').innerText(),'2 messaggi');
   await page.locator('#selection-delete').click();await page.evaluate(()=>__messagesFixture.failNextHide=true);await page.locator('#confirm-hide-selected').click();
   await page.getByText('Non è stato possibile nascondere i messaggi. Riprova.',{exact:true}).waitFor();assert.equal(await page.locator('#confirm-hide-selected').isDisabled(),false);
   assert.equal(await page.locator('[data-message-id="m1"]').count(),1,'A failed save does not hide source content');
   await page.locator('#confirm-hide-selected').click();await page.locator('#hide-selected-dialog').waitFor({state:'hidden'});await page.locator('#message-selection-notice').waitFor({state:'visible'});
   await page.locator('[data-message-id="m1"]').waitFor({state:'detached'});await page.locator('[data-message-id="m2"]').waitFor({state:'detached'});
   const saved=await page.evaluate(()=>({own:__messagesFixture.preferences.get('a').get('a~teacher').hiddenMessageIds,peer:__messagesFixture.preferences.get('teacher')?.get('a~teacher')?.hiddenMessageIds||[],source:__messagesFixture.rows.get('a~teacher').size}));assert.deepEqual(saved,{own:['m1','m2'],peer:[],source:5});
   await page.locator('#selection-undo').click();await page.locator('[data-message-id="m1"]').waitFor();await page.locator('[data-message-id="m2"]').waitFor();await page.locator('#message-selection-notice').waitFor({state:'hidden'});
   await selection(page);await page.evaluate(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async payload=>window.__sharedMessages=payload}));await page.locator('[data-message-id="m2"]>.message-select-toggle').click();await page.locator('#selection-share').click();
   const share=await page.evaluate(()=>window.__sharedMessages);assert.equal(share.title,'Messaggi · Harzafi FSL');assert.match(share.text,/Ciao Giulia/);assert.match(share.text,/riepilogo domani/);assert.ok(share.text.indexOf('Ciao Giulia')<share.text.indexOf('riepilogo domani'),'Selection sharing follows message chronology');
   await page.evaluate(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:undefined});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>window.__copiedMessages=text}});});await page.locator('#selection-share').click();assert.equal(await page.evaluate(()=>__copiedMessages),share.text);
   await page.locator('#selection-delete').click();await page.locator('#confirm-hide-selected').click();await page.locator('#message-selection-notice').waitFor({state:'visible'});
   await page.locator('#conversation-info').click();await page.locator('#restore-hidden-messages').waitFor({state:'visible'});await page.locator('#restore-hidden-messages').click();
   await page.getByText('I messaggi nascosti sono di nuovo visibili.',{exact:true}).waitFor();await page.getByRole('button',{name:'Chiudi informazioni',exact:true}).click();await page.locator('#conversation-details').waitFor({state:'hidden'});await page.locator('[data-message-id="m1"]').waitFor();
   assert.deepEqual(await page.evaluate(()=>__messagesFixture.preferences.get('a').get('a~teacher').hiddenMessageIds),[]);
   await context.close();
  }
  const reduced=await open({width:390,height:844},true);await actions(reduced.page);await reduced.page.locator('#reaction-more').click();await reduced.page.locator('#reaction-emoji-picker').waitFor({state:'visible'});
  assert.equal(await reduced.page.locator('#message-actions').evaluate(e=>e.getAnimations({subtree:true}).some(a=>a.playState==='running'&&a.effect?.getTiming().iterations!==Infinity)),false,'Reduced motion avoids selector and glass transitions');await reduced.page.keyboard.press('Escape');await reduced.page.locator('#reaction-emoji-picker').waitFor({state:'hidden'});await reduced.context.close();
  const switched=await open({width:390,height:844}),page=switched.page;
  await page.getByRole('button',{name:'Torna alle conversazioni',exact:true}).click();await page.locator('#new-conversation').waitFor({state:'visible'});
  await page.locator('#new-conversation').click();await page.getByRole('button',{name:'Scrivi a Marco Bianchi',exact:true}).click();await page.locator('#conversation-name').filter({hasText:'Marco Bianchi'}).waitFor();
  const id=await page.evaluate(()=>__messagesFixture.peerText('Messaggio privato di prova','a~b','b'));await page.locator(`[data-message-id="${id}"]`).waitFor();
  await selection(page,id);await page.locator('#selection-delete').click();await page.evaluate(()=>__messagesFixture.hideDelay=350);await page.locator('#confirm-hide-selected').click();await page.evaluate(()=>__messagesFixture.changeUser('b'));
  await page.getByRole('button',{name:'Apri la conversazione con Giulia Rossi',exact:true}).click();await page.locator(`[data-message-id="${id}"]`).waitFor();
  await page.waitForFunction(id=>__messagesFixture.preferences.get('a')?.get('a~b')?.hiddenMessageIds?.includes(id),id);
  assert.equal(await page.locator('#message-selection-notice').isVisible(),false);assert.equal(await page.locator('#active-conversation').evaluate(e=>e.classList.contains('selection-active')),false);
  assert.equal(await page.locator(`[data-message-id="${id}"]`).isVisible(),true,'The other account still sees the original message');assert.deepEqual(await page.evaluate(()=>__messagesFixture.preferences.get('b')?.get('a~b')?.hiddenMessageIds||[]),[]);
  await actions(page,id);await page.locator('#reaction-more').click();await page.locator('#reaction-emoji-picker').waitFor({state:'visible'});await page.locator('#emoji-picker-search').fill('razzo');await page.evaluate(()=>__messagesFixture.changeUser('a'));
  await page.locator('#messages-app').waitFor({state:'visible'});await page.locator('#message-actions').waitFor({state:'hidden'});assert.equal(await page.locator('#reaction-emoji-picker').isVisible(),false);assert.equal(await page.locator('.message-select-toggle').count(),0);
  await switched.context.close();assert.deepEqual(errors,[]);console.log(`PASS (${engine}): scrolling reaction strip, searchable categorized emoji selector, custom reaction retry/snapshots, glass bounds, four viewports, reduced motion, private multi-selection hide/undo/restore, sharing/clipboard and account-switch isolation.`);
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
