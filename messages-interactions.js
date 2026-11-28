(function () {
    'use strict';
    const $=id=>document.getElementById(id), make=(tag,className,text)=>{const e=document.createElement(tag);if(className)e.className=className;if(text!==undefined)e.textContent=text;return e;};
    const paths={close:'M12.12 10l4.07-4.06a1.5 1.5 0 1 0-2.11-2.12L10 7.88 5.94 3.81a1.5 1.5 0 1 0-2.12 2.12L7.88 10l-4.07 4.06a1.5 1.5 0 0 0 2.13 2.12L10 12.12l4.06 4.07a1.5 1.5 0 1 0 2.12-2.12Z',trash:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v8m4-8v8',share:'M8 8H5v13h14V8h-3M12 15V2m-4 4 4-4 4 4',more:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M7 12h.01M12 12h.01M17 12h.01',check:'m5 12 4 4L19 6',smile:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 9h.01M16 9h.01M7 13a5 5 0 0 0 10 0M7 13h10',search:'m16 16 5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0'};
    function icon(name){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox',name==='close'?'0 0 20 20':'0 0 24 24');svg.setAttribute('aria-hidden','true');const path=document.createElementNS(svg.namespaceURI,'path');path.setAttribute('d',paths[name]);if(name==='close'){svg.setAttribute('fill','currentColor');}else{svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.8');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');}svg.append(path);return svg;}
    function button(id,label,kind){const e=make('button',kind||'circle-button');e.id=id;e.type='button';e.setAttribute('aria-label',label);return e;}
    function reactionGlass(picker,own){
        const surface=make('div','reaction-glass-surface');surface.setAttribute('aria-hidden','true');
        const outline=document.createElementNS('http://www.w3.org/2000/svg','svg'),edge=document.createElementNS(outline.namespaceURI,'path');outline.setAttribute('preserveAspectRatio','none');outline.append(edge);surface.append(outline);picker.prepend(surface);
        let frame=0;
        function draw(){
            frame=0;const width=picker.clientWidth;if(!width)return;
            const x=Math.max(66,Math.min(width-66,width*(own ? .4 : .32))),right=width-.5;
            let shape=`M32 .5H${width-32}A31.5 31.5 0 0 1 ${right} 32A31.5 31.5 0 0 1 ${width-32} 63.5H${x+29}C${x+22} 63.5 ${x+18} 64 ${x+21} 71`;
            shape+=own?`C${x+28} 87 ${x+15} 102 ${x-2} 101C${x-5} 102 ${x-5} 107 ${x-9} 108C${x-17} 112 ${x-23} 101 ${x-14} 96C${x-20} 94 ${x-26} 83 ${x-21} 71`:`C${x+26} 83 ${x+20} 94 ${x+14} 96C${x+23} 101 ${x+17} 112 ${x+9} 108C${x+5} 107 ${x+5} 102 ${x+2} 101C${x-15} 102 ${x-28} 87 ${x-21} 71`;
            shape+=`C${x-18} 64 ${x-22} 63.5 ${x-29} 63.5H32A31.5 31.5 0 0 1 .5 32A31.5 31.5 0 0 1 32 .5Z`;
            const dot=x+(own?-25:25);shape+=`M${dot-3.5} 117a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0Z`;
            surface.style.clipPath=`path('${shape}')`;edge.setAttribute('d',shape);outline.setAttribute('viewBox',`0 0 ${width} 122`);picker.style.setProperty('--reaction-more-x',x+'px');
        }
        const resize=new ResizeObserver(()=>{if(!frame)frame=requestAnimationFrame(draw);});resize.observe(picker);draw();
        return{destroy(){resize.disconnect();cancelAnimationFrame(frame);surface.remove();}};
    }
    function install(){
        const sheet=$('message-actions').querySelector('.message-action-sheet'),panel=make('section','reaction-emoji-panel');panel.id='reaction-emoji-picker';panel.hidden=true;panel.setAttribute('aria-label','Scegli una reazione');
        const heading=make('div','emoji-picker-heading'),title=make('h3','','Scegli una reazione'),close=button('emoji-picker-close','Chiudi selettore emoji');close.append(icon('close'));heading.append(title,close);
        const search=make('label','emoji-picker-search'),input=make('input');input.id='emoji-picker-search';input.type='search';input.placeholder='Cerca emoji';input.autocomplete='off';input.setAttribute('aria-label','Cerca emoji');search.append(icon('search'),input);
        const categories=make('div','emoji-picker-categories');categories.id='emoji-picker-categories';categories.setAttribute('role','group');categories.setAttribute('aria-label','Categorie emoji');
        const grid=make('div','emoji-picker-grid');grid.id='reaction-emoji-grid';grid.setAttribute('role','group');grid.setAttribute('aria-label','Emoji disponibili');
        const count=make('p','emoji-picker-status');count.id='emoji-picker-status';count.setAttribute('role','status');const more=button('emoji-picker-next','Mostra altre emoji','emoji-picker-next');more.textContent='Mostra altre';panel.append(heading,search,categories,grid,count,more);sheet.insertBefore(panel,sheet.querySelector('.action-menu'));
        const menu=sheet.querySelector('.action-menu');
        for(const [id,name]of [['reply-action','reply'],['copy-message','copy'],['select-message-action','select'],['edit-message-action','edit']]){$(id).querySelector('svg')?.replaceWith(window.HarzafiMessageIcons.create(name));}
        const sticker=button('attach-sticker-action','Allega adesivo','action-row');sticker.append(make('span','','Allega adesivo'),window.HarzafiMessageIcons.create('sticker'));$('reply-action').after(sticker);
        const translate=button('translate-message-action','Traduci','action-row');translate.append(make('span','','Traduci'),window.HarzafiMessageIcons.create('translate'));$('copy-message').after(translate);
        const unstick=button('remove-sticker-action','Rimuovi il mio adesivo','action-row');unstick.hidden=true;unstick.append(make('span','','Rimuovi il mio adesivo'),window.HarzafiMessageIcons.create('trash'));sticker.after(unstick);
        menu.classList.add('has-message-tools');
        const extra=button('more-message-action','Altre azioni sul messaggio','action-row');extra.append(make('span','','Altro…'),window.HarzafiMessageIcons.create('more'));menu.append(extra);
        const toolbar=make('div','message-selection-toolbar');toolbar.id='message-selection-toolbar';toolbar.hidden=true;toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Messaggi selezionati');
        const remove=button('selection-delete','Nascondi i messaggi selezionati per me','selection-action-button'),share=button('selection-share','Condividi i messaggi selezionati','selection-action-button'),counter=make('span','selection-count');counter.id='selection-count';counter.setAttribute('role','status');remove.append(window.HarzafiMessageIcons.create('trash'));share.append(icon('share'));toolbar.append(remove,counter,share);$('message-form').after(toolbar);
        const cancel=button('cancel-message-selection','Annulla selezione','circle-button selection-cancel-control');cancel.hidden=true;cancel.append(icon('close'));$('active-conversation').querySelector('.conversation-header').append(cancel);
        const notice=make('div','message-selection-notice');notice.id='message-selection-notice';notice.hidden=true;notice.setAttribute('role','status');const copy=make('span'),undo=button('selection-undo','Annulla messaggi nascosti','selection-undo');copy.id='selection-notice-text';undo.textContent='Annulla';notice.append(copy,undo);$('message-form').before(notice);
        const restore=button('restore-hidden-messages','Mostra i messaggi nascosti','action-row');restore.textContent='Mostra i messaggi nascosti';restore.hidden=true;$('conversation-details').append(restore);
        const dialog=make('dialog','messages-dialog');dialog.id='hide-selected-dialog';dialog.setAttribute('aria-labelledby','hide-selected-title');const h=make('h2','','Nascondere i messaggi selezionati?');h.id='hide-selected-title';const p=make('p','dialog-note','I messaggi saranno nascosti soltanto nel tuo account. Gli altri partecipanti continueranno a vederli. Puoi mostrarli di nuovo dalle informazioni della conversazione.');
        const actions=make('div','selection-confirm-actions'),confirm=button('confirm-hide-selected','Nascondi per me','primary-button'),abort=button('cancel-hide-selected','Annulla','secondary-button');confirm.textContent='Nascondi per me';abort.textContent='Annulla';abort.setAttribute('data-close-dialog','');const status=make('p','dialog-note');status.id='hide-selection-status';status.setAttribute('role','status');actions.append(confirm,abort);dialog.append(h,p,actions,status);document.body.append(dialog);
    }
    install();
    function create({context,dismiss,openDialog,positionActions,renderMessages,nameOf,previewText,status}){
        let reactionMessage, reactionVersion=0, busy=false, selection=false, selected=new Set(), category='faces',limit=160,undoIds=[],selectionVersion=0,markerFrame=0,pickerMode='reaction',reactionSurface,pickerEpoch=0;
        const translation=window.HarzafiTranslationUI.create({context,current:c=>current(c),dismiss,openDialog});
        const current=c=>{const now=context();return c.cid===now.cid&&c.chatVersion===now.chatVersion&&c.user?.uid===now.user?.uid;};
        const hidden=()=>new Set(context().preferences?.hiddenMessageIds || []);
        function drawEmoji(target,value){if(window.HarzafiEmoji)window.HarzafiEmoji.render(target,value,{large:true});else target.textContent=value;}
        function labelFor(emoji){return window.HarzafiEmoji?.catalog?.find(e=>e.emoji===emoji)?.label || emoji;}
        async function react(emoji,mode='reaction'){
            if(busy||!reactionMessage)return;const c=context(),request=reactionVersion,id=reactionMessage.id;busy=true;$('message-actions').setAttribute('aria-busy','true');
            $('message-actions').querySelectorAll('#reaction-picker button,#reaction-emoji-picker button').forEach(b=>b.disabled=true);
            try{if(mode==='sticker')await c.store.setSticker(c.cid,id,emoji);else await c.store.react(c.cid,id,emoji);if(current(c)&&request===reactionVersion)await dismiss($('message-actions'));}
            catch(_){if(current(c)&&request===reactionVersion)$('action-status').textContent=mode==='sticker'?'L’adesivo non è stato salvato. Riprova.':'La reazione non è stata salvata. Riprova.';}
            finally{if(request===reactionVersion){busy=false;$('message-actions').removeAttribute('aria-busy');$('message-actions').querySelectorAll('#reaction-picker button,#reaction-emoji-picker button').forEach(b=>b.disabled=false);}}
        }
        function pickerButton(emoji,label,mode=pickerMode){const b=button('',label||labelFor(emoji),'reaction-choice');b.removeAttribute('id');b.dataset.emoji=emoji;b.setAttribute('aria-pressed',String(reactionMessage?.[pickerMode==='sticker'?'stickers':'reactions']?.[context().user?.uid]===emoji));drawEmoji(b,emoji);b.addEventListener('click',()=>react(emoji,mode));return b;}
        function openReactions(message){
            ++reactionVersion;++pickerEpoch;reactionMessage=message;pickerMode='reaction';busy=false;$('message-actions').removeAttribute('aria-busy');$('message-actions').classList.remove('emoji-picker-open','sticker-picker-open');$('reaction-emoji-picker').hidden=true;$('message-actions').querySelector('.action-menu').hidden=false;
            $('remove-sticker-action').disabled=false;$('remove-sticker-action').hidden=!message.stickers?.[context().user?.uid];$('translate-message-action').disabled=!String(message.text||message.transcript||'').trim();
            const picker=$('reaction-picker'),strip=make('div','reaction-picker-scroll');strip.setAttribute('aria-label','Scorri le reazioni');strip.tabIndex=0;
            const labels=['Cuore','Mi piace','Non mi piace','Risata','Punto esclamativo','Domanda'],extras=['🩷','😊','🥰','🤣','😮','😢','🔥','👏','🎉','🤔','🙏','💙','👌','💯','🤝','😎','😍','✅','👀','✨'];
            const choices=[...new Set(['🩷','👍','👎','😂','‼️','❓','😊','🤣',...context().model.REACTIONS,...extras])];
            for(const emoji of choices){const choice=pickerButton(emoji,labels[context().model.REACTIONS.indexOf(emoji)]);if(emoji==='😂'){const laugh=make('span','tapback-laugh');laugh.setAttribute('aria-hidden','true');laugh.append(make('span','','AH'),make('span','','AH'));choice.replaceChildren(laugh);}strip.append(choice);}
            strip.addEventListener('wheel',event=>{if(Math.abs(event.deltaY)>Math.abs(event.deltaX)&&strip.scrollWidth>strip.clientWidth){strip.scrollLeft+=event.deltaY;event.preventDefault();}},{passive:false});
            const more=button('reaction-more','Scegli altre emoji','reaction-more'),image=make('img','reaction-more-icon');image.src='IMMAGINI/BOTTONE%20EMOJI.svg';image.alt='';image.width=image.height=27;image.decoding='async';image.draggable=false;more.append(image);more.setAttribute('aria-expanded','false');more.setAttribute('aria-controls','reaction-emoji-picker');more.addEventListener('click',()=>{pickerMode='reaction';showPicker(true);});reactionSurface?.destroy();picker.replaceChildren(strip,more);reactionSurface=reactionGlass(picker,message.senderUid===context().user?.uid);
        }
        function catalog(){
            const normalize=value=>String(value).toLocaleLowerCase('it').normalize('NFD').replace(/[\u0300-\u036f]/g,''),query=normalize($('emoji-picker-search').value.trim()),all=window.HarzafiEmoji?.catalog || [];
            if(!query)return all.filter(e=>e.category===category);
            return all.map((entry,index)=>{const label=normalize(entry.label),text=normalize(entry.label+' '+entry.keywords),words=text.split(/[^\p{L}\p{N}_+-]+/u);const score=entry.emoji===query||label===query?0:label.startsWith(query)?1:words.includes(query)?2:words.some(word=>word.startsWith(query))?3:text.includes(query)?4:5;return {entry,index,score};}).filter(e=>e.score<5).sort((a,b)=>a.score-b.score||a.index-b.index).map(e=>e.entry);
        }
        function renderPicker(){
            const entries=catalog(),grid=$('reaction-emoji-grid'),focused=document.activeElement?.dataset?.emoji;grid.replaceChildren(...entries.slice(0,limit).map((e,index)=>{const b=pickerButton(e.emoji,e.label);b.tabIndex=index===0?0:-1;return b;}));
            $('emoji-picker-status').textContent=entries.length?`${Math.min(limit,entries.length)} di ${entries.length} emoji`:'Nessuna emoji trovata.';$('emoji-picker-next').hidden=entries.length<=limit;
            for(const b of $('emoji-picker-categories').children)b.setAttribute('aria-pressed',String(b.dataset.category===category&&!$('emoji-picker-search').value));
            if(focused)[...grid.children].find(b=>b.dataset.emoji===focused)?.focus({preventScroll:true});
        }
        async function showPicker(show){
            const panel=$('reaction-emoji-picker'),dialog=$('message-actions'),request=reactionVersion,epoch=++pickerEpoch;
            const positions=()=>[$('action-message-text'),$('reaction-picker'),dialog.querySelector('.dialog-heading')].map(element=>[element,element.getBoundingClientRect()]);
            const previous=positions();
            if(show){if(!dialog.open)return;const groups=window.HarzafiEmoji?.categories || [];if(!$('emoji-picker-categories').childElementCount)for(const group of groups){const b=button('',group.label,'emoji-picker-category');b.removeAttribute('id');b.textContent=group.label;b.dataset.category=group.id;b.addEventListener('click',()=>{category=group.id;$('emoji-picker-search').value='';limit=160;renderPicker();$('reaction-emoji-grid').scrollTop=0;});$('emoji-picker-categories').append(b);}
                const title=pickerMode==='sticker'?'Scegli un adesivo':'Scegli una reazione';panel.setAttribute('aria-label',title);panel.querySelector('h3').textContent=title;dialog.classList.toggle('sticker-picker-open',pickerMode==='sticker');
                $('emoji-picker-search').value='';limit=160;renderPicker();panel.hidden=false;dialog.classList.add('emoji-picker-open');dialog.querySelector('.action-menu').hidden=true;$('reaction-more').setAttribute('aria-expanded','true');positionActions(previous);await window.HarzafiMessageGlass?.animatePanel(panel,true,$('reaction-more'));if(request===reactionVersion&&epoch===pickerEpoch&&dialog.open)positionActions();
            }else{await window.HarzafiMessageGlass?.animatePanel(panel,false,$('reaction-more'));if(request!==reactionVersion||epoch!==pickerEpoch)return;const before=positions();panel.hidden=true;dialog.classList.remove('emoji-picker-open','sticker-picker-open');pickerMode='reaction';dialog.querySelector('.action-menu').hidden=false;$('reaction-more')?.setAttribute('aria-expanded','false');positionActions(before);window.HarzafiMessageGlass?.animatePanel(dialog.querySelector('.action-menu'),true);}
        }
        $('attach-sticker-action').addEventListener('click',()=>{pickerMode='sticker';showPicker(true);});
        $('remove-sticker-action').addEventListener('click',async()=>{if(busy||!reactionMessage)return;const c=context(),id=reactionMessage.id,request=reactionVersion;busy=true;$('remove-sticker-action').disabled=true;try{await c.store.setSticker(c.cid,id,null);if(current(c)&&request===reactionVersion)await dismiss($('message-actions'));}catch(_){if(current(c))$('action-status').textContent='L’adesivo non è stato rimosso. Riprova.';}finally{if(request===reactionVersion){busy=false;$('remove-sticker-action').disabled=false;}}});
        $('translate-message-action').addEventListener('click',()=>translation.open(reactionMessage));
        $('emoji-picker-search').addEventListener('input',()=>{limit=160;renderPicker();});$('emoji-picker-next').addEventListener('click',()=>{limit+=160;renderPicker();});$('emoji-picker-close').addEventListener('click',()=>showPicker(false));
        $('reaction-emoji-grid').addEventListener('keydown',event=>{
            const items=[...$('reaction-emoji-grid').children],index=items.indexOf(document.activeElement);if(index<0)return;const columns=getComputedStyle($('reaction-emoji-grid')).gridTemplateColumns.split(/\s+/).length;
            const target=event.key==='ArrowRight'?index+1:event.key==='ArrowLeft'?index-1:event.key==='ArrowDown'?index+columns:event.key==='ArrowUp'?index-columns:event.key==='Home'?0:event.key==='End'?items.length-1:-1;
            if(target<0||target>=items.length)return;event.preventDefault();items.forEach((b,i)=>b.tabIndex=i===target?0:-1);items[target].focus({preventScroll:true});items[target].scrollIntoView({block:'nearest',inline:'nearest'});
        });
        function updateSelection(){
            const count=selected.size;$('selection-count').textContent=count?count+(count===1?' messaggio':' messaggi'):'Seleziona i messaggi';$('selection-delete').disabled=$('selection-share').disabled=!count;
        }
        function scheduleMarkers(){if(!selection||markerFrame)return;markerFrame=requestAnimationFrame(()=>{markerFrame=0;if(!selection)return;const positions=[...$('message-list').children].map(row=>{const b=row.querySelector('.message-bubble');if(!b)return null;const r=row.getBoundingClientRect(),box=b.getBoundingClientRect();return [row,Math.max(0,box.top-r.top+box.height/2)];}).filter(Boolean);for(const [row,top]of positions)row.style.setProperty('--selection-marker-top',top+'px');});}
        new ResizeObserver(scheduleMarkers).observe($('message-list'));
        function applyRow(row,message){
            const wrap=row.querySelector('.message-bubble-wrap');if(wrap){const values=Object.entries(message.stickers||{}).filter(([,emoji])=>{try{return !!context().model.reactionEmoji(emoji);}catch(_){return false;}}),signature=JSON.stringify(values);if(wrap.dataset.stickers!==signature){wrap.dataset.stickers=signature;wrap.querySelector('.message-stickers')?.remove();if(values.length){const group=make('div','message-stickers');group.setAttribute('role','group');group.setAttribute('aria-label','Adesivi sul messaggio');for(const [uid,emoji]of values){const b=button('','Adesivo di '+nameOf(uid)+': '+labelFor(emoji)+(uid===context().user?.uid?'. Tocca per gestirlo.':''),'message-sticker');b.removeAttribute('id');drawEmoji(b,emoji);b.title='Adesivo di '+nameOf(uid);b.addEventListener('click',()=>{const actions=row.querySelector('.bubble-actions');actions?.click();});group.append(b);}wrap.append(group);}}}
            let toggle=row.querySelector(':scope > .message-select-toggle');
            if(!selection){toggle?.remove();row.classList.remove('message-selected');return;}
            if(!toggle){toggle=button('','Seleziona messaggio','message-select-toggle');toggle.removeAttribute('id');toggle.append(icon('check'));toggle.addEventListener('click',()=>toggleSelection(message.id));row.prepend(toggle);}
            const checked=selected.has(message.id);row.classList.toggle('message-selected',checked);toggle.setAttribute('aria-pressed',String(checked));toggle.setAttribute('aria-label',(checked?'Deseleziona':'Seleziona')+' il messaggio di '+nameOf(message.senderUid)+': '+previewText(message).slice(0,80));
            scheduleMarkers();
        }
        function toggleSelection(id){
            if(!selection)return;
            if(selected.has(id))selected.delete(id);else if(selected.size<(context().model.MAX_SELECTION_MESSAGES||100))selected.add(id);else{status('Puoi selezionare fino a 100 messaggi alla volta.',true);return;}
            const row=[...$('message-list').children].find(e=>e.dataset.messageId===id),message=context().messages.get(id);if(row&&message)applyRow(row,message);updateSelection();
        }
        async function startSelection(){const c=context(),id=reactionMessage?.id,inputMode=$('message-actions').dataset.inputMode||'pointer';if(!id||!current(c))return;await dismiss($('message-actions'));if(!current(c))return;$('active-conversation').dataset.selectionInputMode=inputMode;selection=true;++selectionVersion;selected=new Set([id]);$('message-input').blur();$('active-conversation').classList.add('selection-active');$('message-form').hidden=true;$('message-selection-toolbar').hidden=false;$('cancel-message-selection').hidden=false;$('message-selection-notice').hidden=true;renderMessages();updateSelection();$('cancel-message-selection').focus({preventScroll:true});window.HarzafiMessageGlass?.animatePanel($('message-selection-toolbar'),true);}
        async function exitSelection(animate=true){
            const c=context(),request=++selectionVersion,wasSelecting=selection;
            if(animate&&wasSelecting){await Promise.all([window.HarzafiMessageGlass?.animatePanel($('message-selection-toolbar'),false),window.HarzafiMessageGlass?.animatePanel($('cancel-message-selection'),false)]);if(request!==selectionVersion||!current(c))return;}
            selection=false;cancelAnimationFrame(markerFrame);markerFrame=0;selected.clear();$('active-conversation').classList.remove('selection-active');$('message-form').hidden=false;$('message-selection-toolbar').hidden=true;$('cancel-message-selection').hidden=true;for(const row of $('message-list').children){row.querySelector(':scope > .message-select-toggle')?.remove();row.classList.remove('message-selected');}updateSelection();
            if(animate&&wasSelecting)window.HarzafiMessageGlass?.animatePanel($('message-form'),true);
        }
        $('more-message-action').addEventListener('click',startSelection);$('cancel-message-selection').addEventListener('click',exitSelection);
        $('selection-delete').addEventListener('click',()=>{if(!selected.size)return;$('hide-selection-status').textContent='';openDialog($('hide-selected-dialog'));});
        $('confirm-hide-selected').addEventListener('click',async()=>{
            const c=context(),ids=[...selected],version=selectionVersion;if(!ids.length)return;const b=$('confirm-hide-selected');b.disabled=true;
            try{await c.store.setMessagesHidden(c.cid,ids,true);if(!current(c)||version!==selectionVersion)return;undoIds=ids;await dismiss($('hide-selected-dialog'));if(!current(c))return;await exitSelection();if(!current(c))return;$('selection-notice-text').textContent=ids.length===1?'Messaggio nascosto per te.':ids.length+' messaggi nascosti per te.';$('message-selection-notice').hidden=false;window.HarzafiMessageGlass?.animatePanel($('message-selection-notice'),true);}
            catch(error){if(current(c))$('hide-selection-status').textContent=error.code==='hidden-messages-limit'?'Hai raggiunto il limite di messaggi nascosti. Mostrane alcuni dalle informazioni della conversazione e riprova.':'Non è stato possibile nascondere i messaggi. Riprova.';}
            finally{if(current(c))b.disabled=false;}
        });
        $('selection-undo').addEventListener('click',async()=>{const c=context(),ids=undoIds.slice();if(!ids.length)return;$('selection-undo').disabled=true;try{await c.store.setMessagesHidden(c.cid,ids,false);if(current(c)){undoIds=[];$('message-selection-notice').hidden=true;}}catch(_){if(current(c))status('Non è stato possibile mostrare i messaggi. Riprova.',true);}finally{if(current(c))$('selection-undo').disabled=false;}});
        $('restore-hidden-messages').addEventListener('click',async()=>{const c=context(),ids=[...hidden()];$('restore-hidden-messages').disabled=true;try{for(let i=0;i<ids.length;i+=100){if(!current(c))return;await c.store.setMessagesHidden(c.cid,ids.slice(i,i+100),false);}if(current(c))$('conversation-preferences-status').textContent='I messaggi nascosti sono di nuovo visibili.';}catch(_){if(current(c))$('conversation-preferences-status').textContent='Non è stato possibile mostrare tutti i messaggi. Riprova.';}finally{if(current(c))$('restore-hidden-messages').disabled=false;}});
        $('selection-share').addEventListener('click',async()=>{
            const c=context(),rows=[...selected].map(id=>c.messages.get(id)).filter(Boolean).sort((a,b)=>c.model.millis(a.createdAt)-c.model.millis(b.createdAt));if(!rows.length)return;
            const text=rows.map(m=>nameOf(m.senderUid)+': '+previewText(m)).join('\n\n');
            try{if(navigator.share){await navigator.share({title:'Messaggi · Harzafi FSL',text});}else{await navigator.clipboard.writeText(text);if(current(c))status('Messaggi copiati. Puoi incollarli dove desideri condividerli.');}}
            catch(error){if(current(c)&&error.name!=='AbortError')status('Condivisione non disponibile. Riprova o copia il testo dei messaggi.',true);}
        });
        function preferencesChanged(){const concealed=hidden();if(selection){for(const id of selected)if(concealed.has(id))selected.delete(id);updateSelection();}const count=concealed.size;$('restore-hidden-messages').hidden=!count;$('restore-hidden-messages').textContent=count?`Mostra i messaggi nascosti (${count})`:'Mostra i messaggi nascosti';}
        $('active-conversation').addEventListener('pointerdown',()=>{if(selection)$('active-conversation').dataset.selectionInputMode='pointer';});
        document.addEventListener('keydown',event=>{if(event.key==='Tab'&&selection)$('active-conversation').dataset.selectionInputMode='keyboard';if(event.key==='Escape'&&selection&&!document.querySelector('dialog[open]')){event.preventDefault();exitSelection();}});
        function clear(){reactionSurface?.destroy();reactionSurface=null;translation.clear();++reactionVersion;++pickerEpoch;reactionMessage=null;busy=false;undoIds=[];exitSelection(false);$('reaction-emoji-picker').hidden=true;$('message-actions').classList.remove('emoji-picker-open');$('message-actions').querySelector('.action-menu').hidden=false;$('message-selection-notice').hidden=true;$('selection-undo').disabled=false;$('confirm-hide-selected').disabled=false;}
        return{openReactions,applyRow,preferencesChanged,clear,hidden,toggleSelection,selectionActive:()=>selection,handleCancel(){if(!$('reaction-emoji-picker').hidden){showPicker(false);return true;}return false;}};
    }
    window.HarzafiMessageInteractions={create};
})();
