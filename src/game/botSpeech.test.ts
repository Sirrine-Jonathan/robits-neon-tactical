import { describe,it,expect } from "vitest";
import { buildRoundEvents,selectBotSpeaker,buildBotSpeechPrompt,sanitizeBotLine,personalityForBot,botSpeechDurationMs } from "./botSpeech";
const r=(id:string,name:string,coins:number,x=0,y=0)=>({id,name,coins,currentHp:3,position:{x,y}});
describe("bot speech selection",()=>{
  it("picks exactly one bot with the most significant event",()=>{
    const before=[r("h","Jonathan",5),r("b1","Alpha",2),r("b2","Beta",4)];
    const after=[r("h","Jonathan",5),r("b1","Alpha",5,2,0),r("b2","Beta",4,1,0)];
    const events=buildRoundEvents(before,after,"h");
    const pick=selectBotSpeaker(events,after.slice(1),10,3);
    expect(pick?.bot.id).toBe("b1"); expect(pick?.headline).toContain("gained 3 coins");
  });
  it("prompt carries usernames, standings and personality, line is clamped",()=>{
    const ctx={turn:4,phase:"PROGRAMMING",coinsToWin:10,humanUsername:"Jonathan",speaker:{id:"b1",name:"Alpha",personality:personalityForBot(0),coins:5,rank:1},standings:[{name:"Alpha",coins:5,isHuman:false},{name:"Jonathan",coins:3,isHuman:true}],events:buildRoundEvents([r("h","Jonathan",3),r("b1","Alpha",4)],[r("h","Jonathan",3),r("b1","Alpha",5)],"h"),headline:"gained 1 coin"};
    const p=buildBotSpeechPrompt(ctx);
    expect(p.system).toContain("Jonathan"); expect(p.user).toContain("Standings");
    expect(sanitizeBotLine('"'+("x".repeat(200))+'"').length).toBeLessThanOrEqual(90);
  });
  it("bubble duration is at least 10s and scales with line length",()=>{
    expect(botSpeechDurationMs("hi")).toBe(10000);
    expect(botSpeechDurationMs("x".repeat(62))).toBe(10000);
    expect(botSpeechDurationMs("x".repeat(90))).toBe(14400);
    expect(botSpeechDurationMs("x".repeat(90))).toBeGreaterThan(botSpeechDurationMs("x".repeat(70)));
  });
});
