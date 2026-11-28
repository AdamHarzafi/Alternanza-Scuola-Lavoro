(function(){
    'use strict';
    const $=id=>document.getElementById(id),make=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
    const dialog=make('dialog','messages-dialog message-translation-dialog');dialog.id='translate-message-dialog';dialog.setAttribute('aria-labelledby','translation-title');
    const heading=make('div','translation-heading'),title=make('h2','','Traduci messaggio');title.id='translation-title';
    const close=make('button','circle-button');close.type='button';close.setAttribute('data-close-dialog','');close.setAttribute('aria-label','Chiudi traduzione');close.append(window.HarzafiMessageIcons.create('close'));heading.append(window.HarzafiMessageIcons.create('translate'),title,close);
    const original=make('p','translation-original');original.id='translation-original';original.setAttribute('dir','auto');
    const fields=make('div','translation-languages');
    for(const [id,label,value]of [['translation-source','Da','it'],['translation-target','A','en']]){const field=make('label','translation-language',label),select=make('select');select.id=id;for(const [code,name]of Object.entries(window.HarzafiTranslation.languages)){const o=make('option','',name);o.value=code;select.append(o);}select.value=value;field.append(select);fields.append(field);}
    const note=make('p','dialog-note','La traduzione avviene sul tuo dispositivo. Al primo utilizzo vengono scaricati i dati delle lingue: il download può superare 100 MB per lingua e richiedere qualche minuto. Il testo non viene inviato a un servizio di traduzione.');
    const progress=make('div','translation-progress');progress.id='translation-progress';progress.hidden=true;const spinner=make('span','apple-ios14-spinner');spinner.setAttribute('aria-hidden','true');for(let i=0;i<8;i++)spinner.append(make('span','spinner-blade'));const status=make('p','dialog-note');status.id='translation-status';status.setAttribute('role','status');progress.append(spinner,status);
    const result=make('section','translation-result');result.id='translation-result';result.hidden=true;const resultTitle=make('h3','','Traduzione'),text=make('p');text.id='translation-text';text.setAttribute('dir','auto');result.append(resultTitle,text);
    const buttons=make('div','translation-buttons'),run=make('button','primary-button','Traduci'),copy=make('button','secondary-button','Copia traduzione'),cancel=make('button','secondary-button','Annulla');run.id='translation-run';copy.id='translation-copy';cancel.id='translation-cancel';for(const b of [run,copy,cancel])b.type='button';copy.hidden=cancel.hidden=true;buttons.append(run,copy,cancel);
    const notice=make('p','dialog-note translation-notice');notice.id='translation-notice';notice.setAttribute('role','status');dialog.append(heading,original,fields,note,progress,result,buttons,notice);document.body.append(dialog);
    function create({context,current,dismiss,openDialog}){
        let controller,version=0,session,text='';
        function abort(){++version;controller?.abort();controller=null;}
        function stop(){abort();progress.hidden=true;cancel.hidden=true;run.disabled=false;run.textContent='Traduci';for(const select of fields.querySelectorAll('select'))select.disabled=false;}
        const valid=(c,v)=>v===version&&current(c)&&dialog.open;
        async function open(message){
            const c=context(),v=++version;if(!message)return;const value=String(message.text||message.transcript||'').trim();if(!value)return;
            await dismiss($('message-actions'));if(v!==version||!current(c))return;
            stop();session=c;text=value;original.textContent=text;result.hidden=true;copy.hidden=true;notice.textContent='';status.textContent='';openDialog(dialog);
        }
        run.addEventListener('click',async()=>{
            if(!session||!current(session))return;stop();const c=session,v=version,source=$('translation-source').value,target=$('translation-target').value;
            result.hidden=copy.hidden=true;notice.textContent='';if(source===target){notice.textContent='Scegli due lingue diverse per tradurre il messaggio.';return;}
            controller=new AbortController();const signal=controller.signal;run.disabled=true;run.textContent='Traduzione…';cancel.hidden=false;progress.hidden=false;status.textContent='Preparazione della traduzione…';for(const s of fields.querySelectorAll('select'))s.disabled=true;
            try{const translated=await window.HarzafiTranslation.run({text,source,target,signal,onProgress:p=>{if(!valid(c,v))return;const step=p.total>1?` (${p.step} di ${p.total})`:'';status.textContent=p.phase==='download'?`Download dei dati della lingua${step}… ${Math.min(100,Math.floor(p.progress||0))}%`:p.phase==='translate'?`Traduzione sul dispositivo${step}…`:'Preparazione dei dati della lingua…';}});
                if(!valid(c,v))return;textResult(translated,target);notice.textContent='Traduzione automatica. Il significato potrebbe non essere riprodotto con precisione.';
            }catch(error){if(valid(c,v)&&error.name!=='AbortError')notice.textContent='Traduzione non disponibile. Controlla la connessione e riprova. Se il dispositivo ha poca memoria, chiudi le altre schede.';}
            finally{if(valid(c,v)){controller=null;run.disabled=false;run.textContent='Traduci di nuovo';cancel.hidden=true;progress.hidden=true;for(const s of fields.querySelectorAll('select'))s.disabled=false;}}
        });
        function textResult(value,language){$('translation-text').textContent=value;$('translation-text').lang=language;result.hidden=false;copy.hidden=false;window.HarzafiMessageGlass?.animatePanel(result,true);}
        copy.addEventListener('click',async()=>{const c=session,v=version;try{await navigator.clipboard.writeText($('translation-text').textContent);if(valid(c,v))notice.textContent='Traduzione copiata.';}catch(_){if(valid(c,v))notice.textContent='Non è stato possibile copiare la traduzione. Puoi selezionare il testo e copiarlo.';}});
        cancel.addEventListener('click',()=>{stop();notice.textContent='Traduzione annullata.';});
        for(const s of fields.querySelectorAll('select'))s.addEventListener('change',()=>{result.hidden=copy.hidden=true;notice.textContent='';});
        dialog.addEventListener('close',stop);
        // Stop inference immediately on dismissal, including its exit animation.
        close.addEventListener('click',abort);dialog.addEventListener('cancel',abort);dialog.addEventListener('click',e=>{const r=dialog.getBoundingClientRect();if(e.target===dialog&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))abort();});
        return{open,clear(){stop();session=null;text='';original.textContent='';$('translation-text').textContent='';result.hidden=copy.hidden=true;notice.textContent='';}};
    }
    window.HarzafiTranslationUI={create};
})();
