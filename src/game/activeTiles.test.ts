import { describe, expect, it } from "vitest";
import { accumulateActiveTiles, activeTilesForSnapshot } from "./activeTiles";
import { soundForHazard } from "./sounds";
import { MOVE_ANIMATION_DELAY } from "./constants";

const snap = (x: number, commandIndex = 0, extra: any = {}) => ({
  activePlayerId: "p1",
  commandIndex,
  commandType: "CONVEYOR",
  robots: [{ id: "p1", position: { x, y: 5 } }],
  bullets: [],
  ...extra,
});

describe("active move tiles", () => {
  it("marks origin and landing tiles", () => {
    expect(activeTilesForSnapshot(snap(5), snap(6))).toEqual([
      { x: 5, y: 5 },
      { x: 6, y: 5 },
    ]);
  });
  it("accumulates a conveyor/oil chain beyond two tiles in one command", () => {
    const log = [snap(5), snap(6), snap(7), snap(8)];
    expect(accumulateActiveTiles(log, 3)).toEqual([
      { x: 5, y: 5 },
      { x: 6, y: 5 },
      { x: 7, y: 5 },
      { x: 8, y: 5 },
    ]);
  });
  it("rotation marks just the robot tile", () => {
    expect(activeTilesForSnapshot(snap(5), snap(5, 0, { commandType: "TURN_LEFT" })))
      .toEqual([{ x: 5, y: 5 }]);
  });
});

describe("hazard inspection sounds and playback pace", () => {
  it("maps every hazard type to a sound", () => {
    for (const type of ["CONVEYOR", "SLICK", "WARP", "MAGNET", "SHOCK", "COIN_SPAWNER", "INSTANT_ROTATOR_CW", "INSTANT_ROTATOR_CCW"]) {
      expect(soundForHazard(type)).toBeTruthy();
    }
    expect(soundForHazard("NOPE")).toBeNull();
  });
  it("playback is 10% slower than the old 800ms step", () => {
    expect(MOVE_ANIMATION_DELAY).toBe(880);
  });
});
