import { describe, expect, it } from "vitest";
import { getWarpPairInfo } from "./warps";
const warp=(x:number,y:number,tx?:number,ty?:number)=>({type:"WARP" as const,pos:{x,y},...(tx!==undefined?{targetPos:{x:tx,y:ty!}}:{})});
describe("warp pairing",()=>{
 it("pairs even warps deterministically with same color and non-color cue",()=>{
  const hazards=[warp(5,5,1,1),warp(1,1,5,5),warp(9,1,2,8),warp(2,8,9,1)];
  const a=getWarpPairInfo(hazards,hazards[0])!, b=getWarpPairInfo(hazards,hazards[1])!;
  expect(a.destination).toEqual({x:1,y:1}); expect(b.destination).toEqual({x:5,y:5});
  expect(a.color).toBe(b.color); expect(a.colorName).toBe(b.colorName); expect(a.borderStyle).toBe(b.borderStyle);
  expect(getWarpPairInfo(hazards,hazards[2])!.borderStyle).not.toBe(a.borderStyle);
 });
 it("legacy warps without targets pair farthest apart, spreading like colors",()=>{
  // Reading-order pairing would pair (0,0)-(1,0) and (10,11)-(11,11),
  // both adjacent. Farthest-first must cross the board instead.
  const hazards=[warp(0,0),warp(1,0),warp(10,11),warp(11,11)];
  const a=getWarpPairInfo(hazards,hazards[0])!;
  expect(Math.abs(a.destination.x-0)+Math.abs(a.destination.y-0)).toBeGreaterThanOrEqual(20);
  const b=getWarpPairInfo(hazards,hazards[1])!;
  expect(Math.abs(b.destination.x-1)+Math.abs(b.destination.y-0)).toBeGreaterThanOrEqual(19);
  expect(a.borderStyle).not.toBe(b.borderStyle);
 });
 it("odd legacy warps use fallback (no pair)",()=>{
  expect(getWarpPairInfo([warp(1,1),warp(2,2),warp(3,3)],warp(1,1))).toBeNull();
 });
});
