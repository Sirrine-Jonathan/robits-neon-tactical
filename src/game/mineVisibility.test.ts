import { describe, expect, it } from "vitest";
import {
  battleForViewer,
  executionLogForViewer,
  historyForViewer,
  visibleMines,
} from "./mineVisibility";

const mines = [
  { id: "m-a", ownerId: "a", pos: { x: 3, y: 4 }, armed: true },
  { id: "m-b", ownerId: "b", pos: { x: 7, y: 8 }, armed: false },
];

const snap = (extra: any = {}) => ({
  reason: "A moved",
  activePlayerId: "a",
  robots: [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
  ],
  mines: mines.map((m) => ({ ...m, pos: { ...m.pos } })),
  ...extra,
});

const placed = () =>
  snap({
    reason: "A placed a mine at column 4, row 5",
    commandType: "MINE",
    effect: {
      kind: "MINE",
      mineAction: "placed",
      robotId: "a",
      from: { x: 3, y: 4 },
      tiles: [{ x: 3, y: 4 }],
      hitIds: [],
      blockedIds: [],
    },
  });

describe("hidden-mine non-leakage", () => {
  it("visibleMines: only own, spectators none, copies do not alias", () => {
    expect(visibleMines(mines, "a").map((m) => m.id)).toEqual(["m-a"]);
    expect(visibleMines(mines, "b").map((m) => m.id)).toEqual(["m-b"]);
    expect(visibleMines(mines, null)).toEqual([]);
    expect(visibleMines(mines, undefined)).toEqual([]);
    expect(visibleMines(undefined, "a")).toEqual([]);
    const copy = visibleMines(mines, "a")[0];
    copy.pos.x = 99;
    expect(mines[0].pos.x).toBe(3);
  });

  it("battleForViewer strips other mines for players and spectators", () => {
    const battle: any = { mines, playerRobot: { id: "b" }, enemies: [] };
    expect(battleForViewer(battle, "b").mines.map((m: any) => m.id)).toEqual(["m-b"]);
    expect(battleForViewer(battle, null).mines).toEqual([]);
  });

  it("live log: placement moment shown to others, hidden again after", () => {
    const log = [snap(), placed(), snap()];
    const forB = executionLogForViewer(log, "b", "live");
    expect(forB[0].mines.map((m: any) => m.id)).toEqual(["m-b"]);
    expect(forB[1].mines.map((m: any) => m.id).sort()).toEqual(["m-a", "m-b"]);
    expect(forB[2].mines.map((m: any) => m.id)).toEqual(["m-b"]);
    const spectator = executionLogForViewer(log, null, "live");
    expect(spectator[0].mines).toEqual([]);
    expect(spectator[2].mines).toEqual([]);
  });

  it("playback/history: placement tile and coordinates never leak", () => {
    const history = [{ turnNumber: 1, executionLog: [snap(), placed(), snap()] }];
    for (const viewer of ["b", null]) {
      const out = historyForViewer(history, viewer);
      const text = JSON.stringify(out);
      expect(text).not.toContain("placed a mine at");
      expect(text).not.toContain('"m-a"');
      const placement = out[0].executionLog[1];
      expect(placement.reason).toBe("A placed a hidden mine");
      expect(placement.effect.from).toBeUndefined();
      expect(placement.effect.tiles).toEqual([]);
    }
    // The placer still sees their own mine in playback.
    const forA = historyForViewer(history, "a");
    expect(forA[0].executionLog[1].mines.map((m: any) => m.id)).toEqual(["m-a"]);
  });

  it("failed placement in playback does not reveal the occupied tile", () => {
    const failed = snap({
      reason: "B could not place a mine here",
      activePlayerId: "b",
      commandType: "MINE",
      effect: {
        kind: "MINE",
        mineAction: "failed",
        robotId: "b",
        from: { x: 3, y: 4 },
        tiles: [{ x: 3, y: 4 }],
        hitIds: [],
        blockedIds: [],
      },
    });
    const out = executionLogForViewer([failed], "a", "playback");
    expect(out[0].effect.from).toBeUndefined();
    expect(out[0].effect.tiles).toEqual([]);
    expect(out[0].mines.map((m: any) => m.id)).toEqual(["m-a"]);
  });

  it("explosion reveals its tile but other hidden mines stay hidden", () => {
    const boom = snap({
      reason: "B triggered a hidden mine at column 4, row 5",
      activePlayerId: "b",
      commandType: "MINE",
      effect: {
        kind: "MINE",
        mineAction: "exploded",
        robotId: "b",
        from: { x: 3, y: 4 },
        tiles: [{ x: 3, y: 4 }],
        hitIds: ["b"],
        blockedIds: [],
      },
    });
    const out = executionLogForViewer([boom], "b", "playback");
    expect(out[0].effect.from).toEqual({ x: 3, y: 4 });
    expect(out[0].mines.map((m: any) => m.id)).toEqual(["m-b"]);
  });
});
