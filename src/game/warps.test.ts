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

describe("player-placed warp styles", () => {
  const placed = (pair: string, x: number, y: number, active = true, owner = "p1") => ({
    type: "WARP" as const, pos: { x, y }, warpPairId: pair, warpOwnerId: owner,
    warpOwnerName: "Ada", warpActive: active,
  });
  it("reserved colors/borders distinct from board warps, mates match", () => {
    const board = [warp(0, 0, 11, 11), warp(11, 11, 0, 0), warp(0, 11, 11, 0), warp(11, 0, 0, 11),
      warp(1, 1, 10, 10), warp(10, 10, 1, 1), warp(2, 2, 9, 9), warp(9, 9, 2, 2)];
    const boardColors = new Set(board.map((h) => getWarpPairInfo(board, h)!.color));
    for (const pair of ["alpha", "beta", "gamma"]) {
      const hazards = [placed(pair, 3, 3), placed(pair, 8, 8)];
      const a = getWarpPairInfo(hazards, hazards[0])!;
      const b = getWarpPairInfo(hazards, hazards[1])!;
      expect(a.playerPlaced).toBe(true);
      expect(boardColors.has(a.color)).toBe(false);
      expect([a.color, a.borderStyle, a.pairLabel]).toEqual([b.color, b.borderStyle, b.pairLabel]);
      expect(a.destination).toEqual({ x: 8, y: 8 });
      expect(a.active).toBe(true);
    }
    const styles = ["alpha", "beta", "gamma"].map((pair) =>
      getWarpPairInfo([placed(pair, 3, 3)], placed(pair, 3, 3))!);
    expect(new Set(styles.map((s) => s.color)).size).toBe(3);
    expect(new Set(styles.map((s) => s.borderStyle)).size).toBe(3);
  });
  it("inert first endpoint already carries its pair style", () => {
    const h = placed("beta", 4, 4, false);
    const info = getWarpPairInfo([h], h)!;
    expect(info).toMatchObject({ playerPlaced: true, pairLabel: "Beta", colorName: "blue", borderStyle: "dashed", active: false });
  });
});
