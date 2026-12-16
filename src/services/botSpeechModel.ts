import { buildBotSpeechPrompt, fallbackBotLine, sanitizeBotLine, type BotSpeechContext } from "../game/botSpeech";
export const BOT_SPEECH_SETTING_KEY="robits_bot_speech_enabled";
export const BOT_SPEECH_MODEL_ID="HuggingFaceTB/SmolLM2-135M-Instruct";
export function isBotSpeechEnabled(){try{return localStorage.getItem(BOT_SPEECH_SETTING_KEY)==="true";}catch{return false;}}
export function setBotSpeechEnabled(on:boolean){try{localStorage.setItem(BOT_SPEECH_SETTING_KEY,String(on));}catch{/* best effort */}}
let generatorPromise:Promise<any>|null=null;
let generatorLoaded=false;

export type BotSpeechModelState="none"|"downloaded"|"active";
export type BotSpeechProgress=(percent:number,file?:string)=>void;

/** Cache entries belonging to our model only (never other models/sites). */
async function ourModelCacheEntries():Promise<{cacheName:string;request:Request}[]>{
  const found:{cacheName:string;request:Request}[]=[];
  try{
    for(const cacheName of await caches.keys()){
      const cache=await caches.open(cacheName);
      for(const request of await cache.keys()){
        if(decodeURIComponent(request.url).includes(BOT_SPEECH_MODEL_ID)){
          found.push({cacheName,request});
        }
      }
    }
  }catch{/* Cache API unavailable */}
  return found;
}

export async function getBotSpeechModelState():Promise<BotSpeechModelState>{
  if(generatorLoaded) return "active";
  return (await ourModelCacheEntries()).length>0?"downloaded":"none";
}

/** Lazy: transformers.js and the model download only after explicit opt-in. Browser cache keeps the model between sessions. */
async function loadGenerator(onProgress?:BotSpeechProgress){
  if(!generatorPromise){
    generatorPromise=(async()=>{
      const url="https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2";
      const mod:any=await import(/* @vite-ignore */ url);
      const device=(navigator as any).gpu?"webgpu":"wasm";
      // transformers.js reports per-file progress; surface the
      // largest file's percent as overall download progress.
      const progress_callback=onProgress?(e:any)=>{
        if(typeof e?.progress==="number") onProgress(e.progress,e.file);
        else if(e?.status==="ready") onProgress(100);
      }:undefined;
      try{return await mod.pipeline("text-generation",BOT_SPEECH_MODEL_ID,{device,dtype:"q4",progress_callback});}
      catch{return await mod.pipeline("text-generation",BOT_SPEECH_MODEL_ID,{device:"wasm",dtype:"q4",progress_callback});}
    })();
    generatorPromise.then(()=>{generatorLoaded=true;},()=>{generatorPromise=null;generatorLoaded=false;});
  }
  return generatorPromise;
}

/** Download (and load) the model now, reporting progress. */
export async function downloadBotSpeechModel(onProgress?:BotSpeechProgress):Promise<void>{
  await loadGenerator(onProgress);
  onProgress?.(100);
}

export async function generateBotLine(ctx:BotSpeechContext):Promise<string>{
  if(!isBotSpeechEnabled()) return fallbackBotLine(ctx);
  try{
    const gen=await loadGenerator();
    const {system,user}=buildBotSpeechPrompt(ctx);
    const out=await Promise.race([
      gen([{role:"system",content:system},{role:"user",content:user}],{max_new_tokens:40,temperature:0.9,do_sample:true}),
      new Promise((_,rej)=>setTimeout(()=>rej(new Error("timeout")),20000)),
    ]) as any;
    const text=out?.[0]?.generated_text;
    const raw=Array.isArray(text)?text[text.length-1]?.content??"":String(text??"");
    const line=sanitizeBotLine(raw);
    return line||fallbackBotLine(ctx);
  }catch{return fallbackBotLine(ctx);}
}

/**
 * Turn off and delete our model's cached files (only ours), then
 * verify by re-scanning the caches. Returns true only when no
 * entries for this model remain.
 */
export async function removeBotSpeechModel():Promise<boolean>{
  setBotSpeechEnabled(false);
  if(generatorPromise){
    try{const gen=await generatorPromise; await gen?.dispose?.();}catch{/* already failed */}
  }
  generatorPromise=null; generatorLoaded=false;
  try{
    for(const {cacheName,request} of await ourModelCacheEntries()){
      const cache=await caches.open(cacheName);
      await cache.delete(request);
    }
  }catch{/* Cache API unavailable */}
  return (await ourModelCacheEntries()).length===0;
}
