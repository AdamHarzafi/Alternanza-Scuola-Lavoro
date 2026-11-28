const {test}=require('node:test'),assert=require('node:assert/strict');
const model=require('../messages-store.js');
function database(seed=[]){
 const data=new Map(seed),writes=[];
 function ref(path){return {path,doc:id=>ref(path+'/'+id),collection:name=>ref(path+'/'+name)};}
 return {data,writes,db:{collection:ref,runTransaction:async work=>work({
  get:async target=>({exists:data.has(target.path),data:()=>data.get(target.path)}),
  set:(target,value,options)=>{data.set(target.path,options?.merge?{...data.get(target.path),...value}:value);writes.push(target.path);},
  update:(target,value)=>{data.set(target.path,{...data.get(target.path),...value});writes.push(target.path);}
 })}};
}
test('Reactions accept one emoji, including skin tones, families, flags and keycaps, while preserving the legacy choices',()=>{
 for(const value of [...model.REACTIONS,'🩷','🥰','👍🏽','👨‍👩‍👧‍👦','👩🏽‍💻','🧑🏿‍🤝‍🧑🏻','🇮🇹','🇺🇳','1️⃣','#️⃣','🏳️‍🌈','🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}'])assert.equal(model.reactionEmoji(value),value);
 for(const value of ['',null,{},'test','<img>','😀😀','x😀','😀 x','👍🏽🏽','🏽','🇮','🇮🇹🇺🇸','1','👩‍','\u202e😀','😀'.repeat(40)])assert.throws(()=>model.reactionEmoji(value),{code:'invalid-reaction'},String(value));
});
test('Adding and removing a custom reaction preserves the other participant’s reaction and message',async()=>{
 const f=database([['conversations/chat/messages/message',{text:'Il messaggio',senderUid:'b',reactions:{b:'👍'}}]]),store=model.create(f.db,{uid:'a'},()=>123);
 await store.react('chat','message','🥰');assert.deepEqual(f.data.get('conversations/chat/messages/message').reactions,{b:'👍',a:'🥰'});
 await store.react('chat','message','🥰');assert.deepEqual(f.data.get('conversations/chat/messages/message'),{text:'Il messaggio',senderUid:'b',reactions:{b:'👍'}});
 await assert.rejects(store.react('chat','message','ordinary text'),{code:'invalid-reaction'});assert.equal(f.writes.length,2);
});
test('Hidden messages are private account preferences, reversible and idempotent, without mutating the conversation',async()=>{
 const f=database([['messaging_preferences/a/conversations/chat',{muted:true,background:'sky',readAt:100}],['conversations/chat/messages/one',{text:'Testo originale'}]]);
 const a=model.create(f.db,{uid:'a'},()=>123),b=model.create(f.db,{uid:'b'},()=>456);
 assert.deepEqual(await a.setMessagesHidden('chat',['one','two']),['one','two']);
 assert.deepEqual(f.data.get('messaging_preferences/a/conversations/chat'),{muted:true,background:'sky',readAt:100,hiddenMessageIds:['one','two'],updatedAt:123});
 assert.equal(f.data.has('messaging_preferences/b/conversations/chat'),false);
 const writes=f.writes.length;await a.setMessagesHidden('chat',['one']);assert.equal(f.writes.length,writes,'A repeated hide is a no-op');
 assert.deepEqual(await a.setMessagesHidden('chat',['one'],false),['two']);await a.setMessagesHidden('chat',['two'],false);assert.deepEqual(f.data.get('messaging_preferences/a/conversations/chat').hiddenMessageIds,[]);
 await b.setMessagesHidden('chat',['one']);assert.deepEqual(f.data.get('messaging_preferences/a/conversations/chat').hiddenMessageIds,[]);
 assert.deepEqual(f.data.get('conversations/chat/messages/one'),{text:'Testo originale'});assert.ok(f.writes.every(path=>path.startsWith('messaging_preferences/')));
});
test('Selection limits, malformed paths and a failed server write never report hidden messages as saved',async()=>{
 const existing=Array.from({length:500},(_,i)=>'m'+i),f=database([['messaging_preferences/a/conversations/chat',{hiddenMessageIds:existing}]]),store=model.create(f.db,{uid:'a'},()=>123);
 for(const ids of [[],['bad/path'],['bad.dot'],['one','one'],[42],Array.from({length:101},(_,i)=>'n'+i)])await assert.rejects(store.setMessagesHidden('chat',ids),{code:'invalid-message-selection'});
 await assert.rejects(store.setMessagesHidden('bad/path',['one']),{code:'invalid-message-selection'});
 await assert.rejects(store.setMessagesHidden('chat',['extra']),{code:'hidden-messages-limit'});assert.equal(f.writes.length,0);
 await store.setMessagesHidden('chat',existing.slice(0,100),false);assert.equal(f.data.get('messaging_preferences/a/conversations/chat').hiddenMessageIds.length,400);
 const failure=Object.assign(new Error('offline'),{code:'unavailable'}),denied=model.create({...f.db,runTransaction:async()=>{throw failure;}},{uid:'a'},()=>123);
 await assert.rejects(denied.setMessagesHidden('chat',['one']),failure);
});

test('Sticker attachment is idempotent and removal preserves peers, text and reactions',async()=>{
 const path='conversations/chat/messages/message',f=database([[path,{text:'Originale',senderUid:'b',reactions:{b:'👍'},stickers:{b:'🚀'}}]]),store=model.create(f.db,{uid:'a'},()=>123);
 await store.setSticker('chat','message','🥰');await store.setSticker('chat','message','🥰');assert.deepEqual(f.data.get(path).stickers,{b:'🚀',a:'🥰'});
 await store.setSticker('chat','message',null);assert.deepEqual(f.data.get(path),{text:'Originale',senderUid:'b',reactions:{b:'👍'},stickers:{b:'🚀'}});
 await assert.rejects(store.setSticker('chat','message','text'),{code:'invalid-reaction'});await assert.rejects(store.setSticker('chat','missing','🥰'),{code:'message-unavailable'});
});
