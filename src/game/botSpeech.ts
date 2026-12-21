export type BotPersonality = "offensive hunter" | "defensive guardian" | "balanced tactician";
export interface SpeechRobot { id: string; name: string; coins: number; currentHp?: number; position: {x:number;y:number}; }
export interface RoundPlayerEvent { id:string; name:string; isHuman:boolean; coinsBefore:number; coinsAfter:number; coinDelta:number; hpBefore:number; hpAfter:number; rankBefore:number; rankAfter:number; movedTiles:number; }
export interface BotSpeechContext {
  turn:number; phase:string; coinsToWin:number; humanUsername:string;
  speaker:{id:string;name:string;personality:BotPersonality;coins:number;rank:number};
  standings:{name:string;coins:number;isHuman:boolean}[];
  events:RoundPlayerEvent[]; headline:string;
}
export const BOT_SPEECH_MAX_CHARS = 90;
/** Bubble stays at least 10s, longer for longer lines (~160ms/char, capped). */
export function botSpeechDurationMs(text:string):number{
  return Math.min(20000, Math.max(10000, Math.round((text?.length ?? 0) * 160)));
}
export function personalityForBot(index:number):BotPersonality{
  return (["offensive hunter","defensive guardian","balanced tactician"] as const)[Math.abs(index)%3];
}
function ranks(robots:SpeechRobot[]){const sorted=[...robots].sort((a,b)=>b.coins-a.coins);const m=new Map<string,number>();sorted.forEach((r,i)=>m.set(r.id,i+1));return m;}
export function buildRoundEvents(before:SpeechRobot[],after:SpeechRobot[],humanId:string):RoundPlayerEvent[]{
  const rb=ranks(before),ra=ranks(after);
  return after.map(a=>{const b=before.find(r=>r.id===a.id)??a;return{id:a.id,name:a.name,isHuman:a.id===humanId,coinsBefore:b.coins,coinsAfter:a.coins,coinDelta:a.coins-b.coins,hpBefore:b.currentHp??0,hpAfter:a.currentHp??0,rankBefore:rb.get(a.id)??99,rankAfter:ra.get(a.id)??99,movedTiles:Math.abs(a.position.x-b.position.x)+Math.abs(a.position.y-b.position.y)};});
}
/** Smart selection: exactly one speaker, the bot with the most significant round. */
export function selectBotSpeaker(events:RoundPlayerEvent[],bots:SpeechRobot[],coinsToWin:number,turn:number): {bot:SpeechRobot;index:number;score:number;headline:string}|null {
  let best:{bot:SpeechRobot;index:number;score:number;headline:string}|null=null;
  bots.forEach((bot,index)=>{
    const e=events.find(ev=>ev.id===bot.id); if(!e) return;
    const human=events.find(ev=>ev.isHuman);
    let score=0; const reasons:string[]=[];
    if(e.coinsAfter>=coinsToWin){score+=100;reasons.push("won the game");}
    if(e.coinDelta>0){score+=e.coinDelta*30;reasons.push(`gained ${e.coinDelta} coin${e.coinDelta>1?"s":""}`);}
    if(e.coinDelta<0){score+=Math.abs(e.coinDelta)*28;reasons.push(`lost ${Math.abs(e.coinDelta)} coin${e.coinDelta<-1?"s":""}`);}
    if(e.hpAfter<e.hpBefore){score+=(e.hpBefore-e.hpAfter)*20;reasons.push("took a hit");}
    if(e.rankAfter<e.rankBefore){score+=(e.rankBefore-e.rankAfter)*18;reasons.push(e.rankBefore>=3&&e.rankAfter===1?"completed a comeback to first place":`climbed to rank ${e.rankAfter}`);}
    if(e.rankAfter>e.rankBefore){score+=(e.rankAfter-e.rankBefore)*12;reasons.push(`dropped to rank ${e.rankAfter}`);}
    if(e.rankAfter===1&&e.coinDelta>0){score+=15;reasons.push("extended the lead");}
    if(coinsToWin-e.coinsAfter===1){score+=20;reasons.push("is one coin from winning");}
    if(human&&human.coinDelta>0&&e.coinDelta<0){score+=22;reasons.push(`lost ground while ${human.name} gained, a nemesis swing`);}
    if(human&&human.coinDelta<0&&e.coinDelta>0){score+=18;reasons.push(`gained while ${human.name} lost ground`);}
    score+=Math.min(e.movedTiles,6);
    // Deterministic rotation tie-break so quiet rounds rotate speakers.
    score+=((turn+index)%Math.max(bots.length,1)===0)?0.5:0;
    const headline=reasons.length?reasons.join(", "):"had a quiet round";
    if(!best||score>best.score) best={bot,index,score,headline};
  });
  return best;
}
export function buildBotSpeechPrompt(ctx:BotSpeechContext):{system:string;user:string}{
  const system=`You are ${ctx.speaker.name}, a robot competitor in Robits, a turn-based arena game where robots program secret moves and race to collect coins. Your personality is ${ctx.speaker.personality}. Speak in first person, in character, with wit. You may address the human player ${ctx.humanUsername} by name. Reply with exactly one short spoken line, at most ${BOT_SPEECH_MAX_CHARS} characters. No quotation marks, no hashtags, no stage directions, no explanation.`;
  const user=`Round ${ctx.turn} just finished. Phase now: ${ctx.phase}. First to ${ctx.coinsToWin} coins wins.
You are ${ctx.speaker.name} (${ctx.speaker.personality}), rank ${ctx.speaker.rank}, ${ctx.speaker.coins} coins. Your headline this round: you ${ctx.headline}.
Standings: ${ctx.standings.map(s=>`${s.name}${s.isHuman?" (human)":""}: ${s.coins}`).join(", ")}.
What happened to everyone this round:
${ctx.events.map(e=>`- ${e.name}${e.isHuman?" (human)":""}: coins ${e.coinsBefore} -> ${e.coinsAfter}, rank ${e.rankBefore} -> ${e.rankAfter}, health ${e.hpBefore} -> ${e.hpAfter}, moved ${e.movedTiles} tiles`).join("\n")}
Say something appropriate and personal about this exact situation.`;
  return{system,user};
}
export function sanitizeBotLine(raw:string):string{
  let line=(raw||"").split("\n").map(s=>s.trim()).filter(Boolean)[0]??"";
  line=line.replace(/^["'“”]+|["'“”]+$/g,"").replace(/\s+/g," ").trim();
  if(line.length>BOT_SPEECH_MAX_CHARS) line=line.slice(0,BOT_SPEECH_MAX_CHARS-1).trimEnd()+"…";
  return line;
}
export function fallbackBotLine(ctx:BotSpeechContext):string{
  const lines:Record<BotPersonality,string[]>={
    "offensive hunter":[`Nice round, ${ctx.humanUsername}. I am still coming for those coins.`,"That headline was mine. Watch the next round."],
    "defensive guardian":["Steady circuits. I will hold my ground.","A quiet round is a safe round. Mostly."],
    "balanced tactician":[`Interesting round, ${ctx.humanUsername}. The board is shifting.`,"Every tile tells a story. Mine is not finished."],
  };
  return sanitizeBotLine(lines[ctx.speaker.personality][ctx.turn%2]);
}
