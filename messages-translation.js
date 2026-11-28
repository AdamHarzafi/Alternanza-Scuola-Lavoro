(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.HarzafiTranslation=api;})(globalThis,function(){
    'use strict';
    const languages=Object.freeze({it:'Italiano',en:'Inglese',fr:'Francese',es:'Spagnolo',de:'Tedesco'});
    function route(source,target){if(!languages[source]||!languages[target]||source===target)throw new Error('invalid-languages');return source==='en'||target==='en'?[[source,target]]:[[source,'en'],['en',target]];}
    // Preserve paragraphs and whitespace; keep each inference comfortably below the model token limit.
    function chunks(text){
        const sentences=globalThis.Intl?.Segmenter?[...new Intl.Segmenter(undefined,{granularity:'sentence'}).segment(String(text))].map(s=>s.segment):String(text).split(/(?<=[.!?])(?=\s)/u);
        return sentences.flatMap(sentence=>sentence.split(/(\n+)/)).flatMap(part=>{
            if(!part||/^\n+$/.test(part))return part?[part]:[];const out=[];let rest=part;
            while([...rest].length>280){const prefix=[...rest].slice(0,280).join('');let cut=prefix.lastIndexOf(' ');if(cut<80)cut=prefix.length;out.push(rest.slice(0,cut));rest=rest.slice(cut);}
            if(rest)out.push(rest);return out;
        });
    }
    async function run({text,source,target,onProgress=()=>{},signal}){
        route(source,target);if(typeof text!=='string'||!text.trim()||text.length>12000)throw new Error('invalid-text');signal?.throwIfAborted();
        if(globalThis.Translator){let translator;try{const options={sourceLanguage:source,targetLanguage:target},available=await Translator.availability(options);signal?.throwIfAborted();if(available!=='unavailable'){onProgress({phase:'prepare'});translator=await Translator.create({...options,signal,monitor:m=>m.addEventListener('downloadprogress',e=>onProgress({phase:'download',progress:e.loaded*100}))});const result=await translator.translate(text,{signal});signal?.throwIfAborted();if(!result?.trim())throw new Error('empty-translation');return result;}}catch(error){if(signal?.aborted)throw error;}finally{translator?.destroy();}}
        return new Promise((resolve,reject)=>{
            const worker=new Worker(new URL('messages-translation-worker.js?v=20261128-stickers-translate-v1',document.baseURI),{type:'module'});
            let settled=false;const done=(error,value)=>{if(settled)return;settled=true;signal?.removeEventListener('abort',abort);worker.terminate();error?reject(error):resolve(value);};
            const abort=()=>done(new DOMException('Operazione annullata','AbortError'));
            signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted){abort();return;}
            worker.onmessage=e=>{if(e.data.type==='result')done(null,e.data.text);else if(e.data.type==='error')done(new Error('translation-unavailable'));else onProgress(e.data);};
            worker.onerror=e=>{e.preventDefault();done(new Error('translation-unavailable'));};
            onProgress({phase:'prepare'});worker.postMessage({text,source,target});
        });
    }
    return{languages,route,chunks,run};
});
