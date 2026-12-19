import { describe, expect, it } from "vitest";
import { getWarpPairInfo } from "./warps";
const warp=(x:number,y:number,tx?:number,ty?:number)=>({type:"WARP" as const,pos:{x,y},...(tx!==undefined?{targetPos:{x:tx,y:ty!}}:{})});
describe("warp pairing",()=>{
 it("pairs even warps deterministically with same color and non-color cue",()=>{
  const hazards=[warp(5,5,1,1),warp(1,1,5,5),warp(9,1,2,8),warp(2,8,9,1)];
  const a=getWarpPairInfo(hazards,hazards[0])!, b=getWarpPairInfo(hazards,hazards[1])!;
  expect(a.destination).toEqual({x:1,y:1}); expect(b.destination).toEqual({x:5,y:5});
  expect(a.color).toBe(b.color); expect(a.label).toBe(b.label); expect(a.symbol).toBe(b.symbol);
  expect(getWarpPairInfo(hazards,hazards[2])!.label).not.toBe(a.label);
 });
 it("odd legacy warps use fallback (no pair)",()=>{
  expect(getWarpPairInfo([warp(1,1),warp(2,2),warp(3,3)],warp(1,1))).toBeNull();
 });
});
