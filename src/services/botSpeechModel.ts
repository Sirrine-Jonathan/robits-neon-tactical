import { buildBotSpeechPrompt, fallbackBotLine, sanitizeBotLine, type BotSpeechContext } from "../game/botSpeech";
export const BOT_SPEECH_SETTING_KEY="robits_bot_speech_enabled";
export const BOT_SPEECH_MODEL_ID="HuggingFaceTB/SmolLM2-135M-Instruct";
export function isBotSpeechEnabled(){try{return localStorage.getItem(BOT_SPEECH_SETTING_KEY)==="true";}catch{return false;}}
export function setBotSpeechEnabled(on:boolean){try{localStorage.setItem(BOT_SPEECH_SETTING_KEY,String(on));}catch{/* best effort */}}
let generatorPromise:Promise<any>|null=null;
/** Lazy: transformers.js and the model download only after explicit opt-in. Browser cache keeps the model between sessions. */
async function loadGenerator(){
  if(!generatorPromise){
    generatorPromise=(async()=>{
      const url="https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2";
      const mod:any=await import(/* @vite-ignore */ url);
      const device=(navigator as any).gpu?"webgpu":"wasm";
      try{return await mod.pipeline("text-generation",BOT_SPEECH_MODEL_ID,{device,dtype:"q4"});}
      catch{return await mod.pipeline("text-generation",BOT_SPEECH_MODEL_ID,{device:"wasm",dtype:"q4"});}
    })();
    generatorPromise.catch(()=>{generatorPromise=null;});
  }
  return generatorPromise;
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
export async function removeBotSpeechModel(){
  setBotSpeechEnabled(false); generatorPromise=null;
  try{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>/transformers|huggingface|smollm/i.test(k)).map(k=>caches.delete(k)));
  }catch{/* cache API unavailable */}
}
