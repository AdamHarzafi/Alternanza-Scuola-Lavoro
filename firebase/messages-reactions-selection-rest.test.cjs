// Local emulator only. No real identities, accounts or production writes.
const {test}=require('node:test'),assert=require('node:assert/strict');
const base='http://127.0.0.1:8089',project='demo-harzafi-messages-recovery',root=`projects/${project}/databases/(default)/documents`;
const field=value=>value===null?{nullValue:null}:typeof value==='boolean'?{booleanValue:value}:typeof value==='number'?{integerValue:String(value)}:Array.isArray(value)?{arrayValue:{values:value.map(field)}}:typeof value==='object'?{mapValue:{fields:fields(value)}}:{stringValue:value};
const fields=value=>Object.fromEntries(Object.entries(value).map(([key,value])=>[key,field(value)]));
function identity(uid){const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');return `${encode({alg:'none',typ:'JWT'})}.${encode({sub:uid,user_id:uid,aud:project,iss:`https://securetoken.google.com/${project}`,email:uid+'@school.test',iat:Math.floor(Date.now()/1000)-60,exp:Math.floor(Date.now()/1000)+3600,firebase:{sign_in_provider:'password'}})}.`;}
async function request(path,body,uid){const response=await fetch(base+'/v1/'+root+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(uid?identity(uid):'owner')},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,body:await response.json()};}
const commit=(writes,uid)=>request(':commit',{writes},uid),stamp={timestampValue:'2026-11-28T18:00:00Z'};
const seed=(path,value,extra={})=>({update:{name:root+'/'+path,fields:{...fields(value),...extra}}});
const patch=(path,value,transforms=[])=>({update:{name:root+'/'+path,fields:fields(value)},updateMask:{fieldPaths:Object.keys(value)},currentDocument:{exists:true},...(transforms.length?{updateTransforms:transforms.map(fieldPath=>({fieldPath,setToServerValue:'REQUEST_TIME'}))}:{})});
test('Emoji reactions and hidden-message preferences preserve membership, ownership and private access',async()=>{
 const a='reaction-a',b='reaction-b',outsider='reaction-outsider',cid=a+'~'+b,message=`conversations/${cid}/messages/m1`,prefs=`messaging_preferences/${a}/conversations/${cid}`,bPrefs=`messaging_preferences/${b}/conversations/${cid}`,writes=[];
 for(const uid of [a,b,outsider]){writes.push(seed('messaging_profiles/'+uid,{name:uid,role:'studente',photoData:'',enabled:true},{updatedAt:stamp}));writes.push(seed('registri/'+uid,{studentId:uid,email:uid+'@school.test'}));}
 writes.push(seed('conversations/'+cid,{members:[a,b],createdBy:a,lastText:'Testo originale',lastSender:b,lastMessageId:'m1'},{createdAt:stamp,updatedAt:stamp,lastAt:stamp}));
 writes.push(seed(message,{senderUid:b,text:'Testo originale',replyTo:'',reactions:{[b]:'👍'}},{createdAt:stamp}));
 writes.push(seed(prefs,{muted:true,background:'sky',hiddenMessageIds:[]},{updatedAt:stamp}));
 writes.push(seed(bPrefs,{hiddenMessageIds:[]},{updatedAt:stamp}));
 const seeded=await commit(writes);assert.equal(seeded.status,200,JSON.stringify(seeded.body));
 for(const emoji of ['❤️','🩷','🥰','👍🏽','👨‍👩‍👧‍👦','👩🏽‍💻','🇮🇹','1️⃣','🏳️‍🌈','🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}']){
  const saved=await commit([patch(message,{reactions:{[a]:emoji,[b]:'👍'}})],a);assert.equal(saved.status,200,emoji+': '+JSON.stringify(saved.body));
  const received=await request('/'+message,null,b);assert.equal(received.body.fields.reactions.mapValue.fields[a].stringValue,emoji);
 }
 for(const emoji of ['ordinary text','<img>','😀😀','👍🏽🏽','🏽','🇮','😀'.repeat(40),'😀\u0000'])assert.equal((await commit([patch(message,{reactions:{[a]:emoji,[b]:'👍'}})],a)).status,403,'Malformed reaction rejected: '+emoji);
 assert.equal((await commit([patch(message,{reactions:{[a]:'🥰',[b]:'👎'}})],a)).status,403,'Another participant’s reaction is immutable');
 assert.equal((await commit([patch(message,{reactions:{[b]:'👍',[outsider]:'🥰'}})],outsider)).status,403,'An outsider cannot react');
 assert.equal((await commit([patch(message,{reactions:{[b]:'👍'}})],a)).status,200,'Own reaction can be removed');
 assert.equal((await commit([patch(message,{stickers:{[a]:'👩🏽‍💻'}})],a)).status,200,'Can attach own emoji sticker to a received message');
 assert.equal((await commit([patch(message,{stickers:{[a]:'👩🏽‍💻',[b]:'🚀'}})],b)).status,200,'Peer can attach their own sticker');
 assert.equal((await request('/'+message,null,b)).body.fields.stickers.mapValue.fields[a].stringValue,'👩🏽‍💻','Recipient sees attached sticker');
 for(const stickers of [{[a]:'👩🏽‍💻',[b]:'❌'},{[a]:'👩🏽‍💻'},{[a]:'text',[b]:'🚀'},{[a]:'😀😀',[b]:'🚀'},{[a]:'❤️',[b]:'🚀',[outsider]:'👍'}])assert.equal((await commit([patch(message,{stickers})],a)).status,403,'Cannot alter peer stickers, insert text or outsiders');
 assert.equal((await commit([patch(message,{stickers:{[a]:'👍'}})],outsider)).status,403,'Outsiders cannot attach stickers');
 assert.equal((await commit([patch(message,{stickers:{[b]:'🚀'}})],a)).status,200,'Can remove only own sticker');
 assert.equal((await commit([patch(message,{stickers:{[b]:'🚀'},text:'Changed'})],a)).status,403,'Sticker update cannot change message text');
 assert.equal((await commit([patch(prefs,{hiddenMessageIds:['m1','m2']},['updatedAt'])],a)).status,200,'Hide only in own preferences');
 assert.equal((await request('/'+prefs,null,b)).status,403,'Hidden IDs are not visible to a peer');
 assert.equal((await commit([patch(prefs,{hiddenMessageIds:[]},['updatedAt'])],b)).status,403,'A peer cannot restore or change another user’s selection');
 assert.equal((await commit([patch(bPrefs,{hiddenMessageIds:['m1']},['updatedAt'])],a)).status,403,'Cannot hide messages for a peer');
 const original=await request('/'+message,null,b);assert.equal(original.body.fields.text.stringValue,'Testo originale','Source message is preserved');
 assert.equal((await commit([patch(prefs,{hiddenMessageIds:[]},['updatedAt'])],a)).status,200,'Undo is permitted');
 const ids=Array.from({length:500},(_,i)=>'m'+i);assert.equal((await commit([patch(prefs,{hiddenMessageIds:ids},['updatedAt'])],a)).status,200,'500 IDs fit the bounded private preference');
 for(const hiddenMessageIds of [[...ids,'extra'],['m1','m1'],['bad/path'],['x'.repeat(101)],[3],[{id:'m1'}]])assert.equal((await commit([patch(prefs,{hiddenMessageIds},['updatedAt'])],a)).status,403,'Invalid hidden message IDs are rejected');
 const outsiderPrefs=`messaging_preferences/${outsider}/conversations/${cid}`;
 assert.equal((await commit([{update:{name:root+'/'+outsiderPrefs,fields:fields({hiddenMessageIds:['m1']})},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}],outsider)).status,403,'A non-member cannot create preferences for this chat');
});
