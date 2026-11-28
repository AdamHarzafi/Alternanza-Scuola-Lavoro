import {pipeline,env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js';
import './messages-translation.js?v=20261128-stickers-translate-v1';
env.allowLocalModels=false;
env.backends.onnx.wasm.numThreads=1;
self.onmessage=async event=>{
    let translator;
    try{
        const {source,target}=event.data,legs=HarzafiTranslation.route(source,target);let text=event.data.text;
        if(typeof text!=='string'||!text.trim()||text.length>12000)throw new Error('invalid-text');
        for(const [step,[from,to]] of legs.entries()){
            self.postMessage({phase:'prepare',step:step+1,total:legs.length});
            translator=await pipeline('translation',`Xenova/opus-mt-${from}-${to}`,{device:'wasm',dtype:'q8',progress_callback:p=>{if(p.status==='progress')self.postMessage({phase:'download',file:p.file,progress:p.progress||0,step:step+1,total:legs.length});}});
            const parts=HarzafiTranslation.chunks(text),result=[];
            for(const [i,part]of parts.entries()){
                self.postMessage({phase:'translate',progress:i/parts.length*100,step:step+1,total:legs.length});
                if(!part.trim()){result.push(part);continue;}
                const leading=part.match(/^\s*/)[0],trailing=part.match(/\s*$/)[0];
                const output=await translator(part.trim(),{max_new_tokens:384,num_beams:2});
                const translated=output[0]?.translation_text?.trim();if(!translated)throw new Error('empty-translation');
                result.push(leading+translated+trailing);
            }
            text=result.join('');await translator.dispose();translator=null;
        }
        self.postMessage({type:'result',text});
    }catch(_){self.postMessage({type:'error'});}finally{await translator?.dispose();}
};
