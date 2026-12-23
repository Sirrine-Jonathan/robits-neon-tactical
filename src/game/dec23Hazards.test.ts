import { describe, expect, it } from "vitest";
import { executeTurn } from "./rules";
import { generateBoardElements, getArenaStartPositions } from "./boardGenerator";
import {
  battleForViewer,
  executionLogForViewer,
  historyForViewer,
  visibleMines,
} from "./mineVisibility";
import { BattleState, CommandType, Direction, RobotState, Team } from "../types";

const robot = (
  id: string,
  x: number,
  y: number,
  facing: Direction,
  coins = 0
): RobotState => ({
  id,
  name: id.toUpperCase(),
  team: Team.PLAYER,
  position: { x, y },
  facing,
  maxHp: 100,
  currentHp: 100,
  coins,
  color: "cyan",
  skipCommandFlag: false,
});
const battle = (
  robots: RobotState[],
  specialMoves: any,
  extra: Partial<BattleState> = {}
): BattleState => ({
  gridSize: 12,
  coinsToWin: 10,
  turn: Team.PLAYER,
  phase: "PROGRAMMING",
  isThinking: false,
  playerRobot: robots[0],
  enemies: robots.slice(1),
  walls: [],
  coins: [],
  hazards: [],
  turnCount: 1,
  specialMoves,
  ...extra,
});
const cmd = (type: CommandType) => ({ id: Math.random().toString(36), type });
const byId = (s: BattleState) =>
  Object.fromEntries([s.playerRobot, ...s.enemies].map((r) => [r.id, r]));

describe("bullet push", () => {
  it("pushes the hit robit one tile in the bullet direction, facing preserved", () => {
    const a = robot("a", 0, 5, Direction.EAST);
    const b = robot("b", 2, 5, Direction.NORTH, 2);
    const { finalState, snapshots } = executeTurn(battle([a, b], ["SHOOT"]), {
      a: [cmd(CommandType.SHOOT)],
    });
    const r = byId(finalState);
    expect(r.b.coins).toBe(1);
    expect(r.b.position).toEqual({ x: 3, y: 5 });
    expect(r.b.facing).toBe(Direction.NORTH);
    const hit = snapshots.find((s) => s.effect?.kind === "BULLET" && s.effect.hitIds.length);
    expect(hit?.effect?.pushedIds).toEqual(["b"]);
    expect(hit?.reason).toMatch(/pushed east/);
  });

  it("pushes a contiguous chain together; only the direct target loses a coin", () => {
    const a = robot("a", 0, 5, Direction.EAST);
    const b = robot("b", 2, 5, Direction.NORTH, 2);
    const c = robot("c", 3, 5, Direction.SOUTH, 3);
    const d = robot("d", 4, 5, Direction.WEST, 4);
    const { finalState, snapshots } = executeTurn(battle([a, b, c, d], ["SHOOT"]), {
      a: [cmd(CommandType.SHOOT)],
    });
    const r = byId(finalState);
    expect([r.b.position, r.c.position, r.d.position]).toEqual([
      { x: 3, y: 5 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
    ]);
    expect([r.b.facing, r.c.facing, r.d.facing]).toEqual([
      Direction.NORTH,
      Direction.SOUTH,
      Direction.WEST,
    ]);
    expect([r.b.coins, r.c.coins, r.d.coins]).toEqual([1, 3, 4]);
    const hit = snapshots.find((s) => s.effect?.pushedIds?.length === 3);
    expect(hit?.reason).toMatch(/chain/);
  });

  it("a wall behind the chain blocks the whole push but not the coin loss", () => {
    const a = robot("a", 0, 5, Direction.EAST);
    const b = robot("b", 2, 5, Direction.NORTH, 2);
    const c = robot("c", 3, 5, Direction.SOUTH, 3);
    const { finalState, snapshots } = executeTurn(
      battle([a, b, c], ["SHOOT"], { walls: [{ x: 4, y: 5 }] }),
      { a: [cmd(CommandType.SHOOT)] }
    );
    const r = byId(finalState);
    expect([r.b.position, r.c.position]).toEqual([
      { x: 2, y: 5 },
      { x: 3, y: 5 },
    ]);
    expect(r.b.coins).toBe(1);
    const hit = snapshots.find((s) => s.effect?.pushBlocked);
    expect(hit?.reason).toMatch(/push east blocked by a wall/);
  });

  it("the board edge blocks the push", () => {
    const a = robot("a", 9, 5, Direction.EAST);
    const b = robot("b", 11, 5, Direction.NORTH, 2);
    const { finalState, snapshots } = executeTurn(battle([a, b], ["SHOOT"]), {
      a: [cmd(CommandType.SHOOT)],
    });
    expect(byId(finalState).b.position).toEqual({ x: 11, y: 5 });
    expect(byId(finalState).b.coins).toBe(1);
    expect(snapshots.some((s) => /blocked by the board edge/.test(s.reason))).toBe(true);
  });

  it("a shield blocks both the coin loss and the push", () => {
    const b = robot("b", 2, 5, Direction.NORTH, 2);
    const a = robot("a", 0, 5, Direction.EAST);
    const { finalState } = executeTurn(battle([b, a], ["SHOOT", "SHIELD"]), {
      b: [cmd(CommandType.SHIELD)],
      a: [cmd(CommandType.SHOOT)],
    });
    expect(byId(finalState).b.coins).toBe(2);
    expect(byId(finalState).b.position).toEqual({ x: 2, y: 5 });
  });

  it("running into a bullet pushes in the bullet direction; pushed robits collect coins", () => {
    const a = robot("a", 0, 5, Direction.EAST);
    const b = robot("b", 2, 4, Direction.SOUTH, 2);
    const { finalState } = executeTurn(
      battle([a, b], ["SHOOT"], { coins: [{ x: 3, y: 5 }] }),
      {
        a: [cmd(CommandType.SHOOT), cmd(CommandType.STAY), cmd(CommandType.STAY)],
        b: [cmd(CommandType.STAY), cmd(CommandType.MOVE_FORWARD)],
      }
    );
    // Bullet advances to (2,5); b moves south onto it, loses 1,
    // is pushed east (the bullet direction) to (3,5) and collects
    // the coin there, still facing south.
    expect(byId(finalState).b.position).toEqual({ x: 3, y: 5 });
    expect(byId(finalState).b.coins).toBe(2);
    expect(byId(finalState).b.facing).toBe(Direction.SOUTH);
  });
});

describe("hidden mines", () => {
  it("is inactive while the placer stands on it, arms on leaving, then triggers on the placer", () => {
    const a = robot("a", 5, 5, Direction.EAST, 2);
    const t1 = executeTurn(battle([a], ["MINE"]), {
      a: [cmd(CommandType.MINE), cmd(CommandType.STAY)],
    });
    expect(t1.finalState.mines).toHaveLength(1);
    expect(t1.finalState.mines![0].armed).toBe(false);
    expect(byId(t1.finalState).a.coins).toBe(2);

    // Leave (arms), turn around, come back: own mine triggers.
    const t2 = executeTurn(t1.finalState, {
      a: [
        cmd(CommandType.MOVE_FORWARD),
        cmd(CommandType.TURN_LEFT),
        cmd(CommandType.TURN_LEFT),
        cmd(CommandType.MOVE_FORWARD),
      ],
    });
    expect(t2.finalState.mines).toEqual([]);
    expect(byId(t2.finalState).a.coins).toBe(1);
    expect(
      t2.snapshots.some((s) =>
        /triggered a hidden mine at column 6, row 6/.test(s.reason)
      )
    ).toBe(true);
  });

  it("placing on a hidden mine fizzles without revealing it", () => {
    const a = robot("a", 5, 5, Direction.EAST);
    const b = robot("b", 5, 6, Direction.NORTH);
    const t1 = executeTurn(battle([a, b], ["MINE"]), {
      a: [cmd(CommandType.MINE), cmd(CommandType.MOVE_FORWARD)],
      b: [cmd(CommandType.STAY), cmd(CommandType.STAY)],
    });
    // b steps onto the armed mine tile would trigger it, so instead
    // b tries to place while a is still standing on the mine in a
    // fresh game where b shares the tile via a saved state.
    void t1;
    const state = battle([b], ["MINE"], {
      mines: [{ id: "m1", ownerId: "a", pos: { x: 5, y: 6 }, armed: true }],
    });
    const { snapshots, finalState } = executeTurn(state, {
      b: [cmd(CommandType.MINE)],
    });
    // b is standing on a's armed mine: placement fizzles generically
    // and the landing then triggers the mine.
    const failed = snapshots.find((s) => s.effect?.mineAction === "failed");
    expect(failed?.reason).toBe("B could not place a mine here");
    expect(failed?.reason).not.toMatch(/already|hidden/);
    expect(finalState.mines).toEqual([]);
  });

  it("visibility: placer marker, live placement shown, playback hidden, explosion revealed", () => {
    const a = robot("a", 5, 5, Direction.EAST);
    const b = robot("b", 5, 7, Direction.NORTH, 2);
    const t1 = executeTurn(battle([a, b], ["MINE"]), {
      a: [cmd(CommandType.MINE), cmd(CommandType.MOVE_FORWARD)],
      b: [cmd(CommandType.STAY), cmd(CommandType.STAY)],
    });
    // Programming state: only the placer receives the mine.
    expect(visibleMines(t1.finalState.mines, "a")).toHaveLength(1);
    expect(visibleMines(t1.finalState.mines, "b")).toEqual([]);
    expect(visibleMines(t1.finalState.mines, null)).toEqual([]);
    expect(battleForViewer(t1.finalState, "b").mines).toEqual([]);

    // Live execution: b sees the placement moment, then it hides.
    const liveForB = executionLogForViewer(t1.snapshots, "b", "live");
    const placementIdx = liveForB.findIndex(
      (s) => s.effect?.mineAction === "placed"
    );
    expect(placementIdx).toBeGreaterThanOrEqual(0);
    expect(liveForB[placementIdx].mines).toHaveLength(1);
    expect(liveForB[placementIdx].reason).toMatch(/column 6, row 6/);
    for (const snap of liveForB.slice(placementIdx + 1)) {
      expect(snap.mines).toEqual([]);
    }

    // Playback/history: no tile, no marker for b or spectators.
    const playbackForB = executionLogForViewer(t1.snapshots, "b", "playback");
    const playbackPlacement = playbackForB[placementIdx];
    expect(playbackPlacement.mines).toEqual([]);
    expect(playbackPlacement.reason).toBe("A placed a hidden mine");
    expect(playbackPlacement.effect.tiles).toEqual([]);
    expect(JSON.stringify(playbackForB)).not.toMatch(/placed a mine at/);
    const spectator = historyForViewer(
      [{ turnNumber: 1, executionLog: t1.snapshots }],
      null
    );
    expect(JSON.stringify(spectator)).not.toMatch(/placed a mine at/);
    for (const snap of spectator[0].executionLog) {
      expect(snap.mines ?? []).toEqual([]);
    }

    // Placer playback keeps the marker and tile.
    const playbackForA = executionLogForViewer(t1.snapshots, "a", "playback");
    expect(playbackForA[placementIdx].mines).toHaveLength(1);
    expect(playbackForA[placementIdx].reason).toMatch(/column 6, row 6/);

    // Explosion reveals the tile to everyone, even in playback.
    const t2 = executeTurn(t1.finalState, {
      b: [cmd(CommandType.MOVE_FORWARD), cmd(CommandType.MOVE_FORWARD)],
    });
    const explosion = executionLogForViewer(t2.snapshots, "b", "playback").find(
      (s) => s.effect?.mineAction === "exploded"
    );
    expect(explosion?.reason).toMatch(/column 6, row 6/);
    expect(explosion?.effect.tiles).toEqual([{ x: 5, y: 5 }]);
  });
});

describe("lightning reroll", () => {
  it("rerolls to open, unoccupied, distinct tiles just before execution", () => {
    const a = robot("a", 0, 0, Direction.EAST);
    const b = robot("b", 11, 11, Direction.WEST);
    const state = battle([a, b], [], {
      walls: [{ x: 3, y: 3 }],
      coins: [{ x: 4, y: 4 }],
      hazards: [
        { type: "SHOCK", pos: { x: 1, y: 1 } },
        { type: "SHOCK", pos: { x: 2, y: 2 } },
        { type: "CONVEYOR", pos: { x: 5, y: 5 }, dir: Direction.EAST },
        { type: "COIN_SPAWNER", pos: { x: 6, y: 6 }, interval: 5, nextSpawnTurn: 99 },
      ],
      mines: [{ id: "m1", ownerId: "a", pos: { x: 7, y: 7 }, armed: true }],
      bullets: [{ id: "b1", ownerId: "a", pos: { x: 8, y: 8 }, direction: Direction.EAST }],
    });
    let seed = 42;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    const { finalState, snapshots } = executeTurn(
      state,
      { a: [cmd(CommandType.STAY)] },
      false,
      undefined,
      { random }
    );
    const lightning = finalState.hazards.filter((h) => h.type === "SHOCK");
    expect(lightning).toHaveLength(2);
    const keys = lightning.map((h) => `${h.pos.x},${h.pos.y}`);
    expect(new Set(keys).size).toBe(2);
    for (const pos of lightning.map((h) => h.pos)) {
      expect(pos).not.toEqual({ x: 0, y: 0 });
      expect(pos).not.toEqual({ x: 11, y: 11 });
      expect(pos).not.toEqual({ x: 3, y: 3 });
      expect(pos).not.toEqual({ x: 4, y: 4 });
      expect(pos).not.toEqual({ x: 5, y: 5 });
      expect(pos).not.toEqual({ x: 6, y: 6 });
      expect(pos).not.toEqual({ x: 7, y: 7 });
      expect(pos).not.toEqual({ x: 8, y: 8 });
    }
    const reroll = snapshots[0];
    expect(reroll.commandType).toBe("LIGHTNING");
    expect(reroll.phase).toBe("EXECUTION_OPENING");
    expect(reroll.reason).toMatch(/^Lightning rerolled to column/);
    expect(reroll.effect?.tiles).toHaveLength(2);
  });

  it("deterministic fixtures opt out; ending a move on lightning skips the next command", () => {
    const a = robot("a", 0, 1, Direction.EAST);
    const state = battle([a], [], {
      hazards: [{ type: "SHOCK", pos: { x: 1, y: 1 } }],
      lightningReroll: false,
    });
    const { finalState, snapshots } = executeTurn(state, {
      a: [cmd(CommandType.MOVE_FORWARD), cmd(CommandType.MOVE_FORWARD), cmd(CommandType.MOVE_FORWARD)],
    });
    expect(finalState.hazards[0].pos).toEqual({ x: 1, y: 1 });
    expect(snapshots.some((s) => /Lightning shock/.test(s.reason))).toBe(true);
    expect(byId(finalState).a.position).toEqual({ x: 2, y: 1 });
  });
});

describe("spawner spread, preload, stagger", () => {
  it("spreads spawners, keeps them off start doorsteps, preloads most, staggers schedules", () => {
    const starts = getArenaStartPositions(12);
    let boards = 0;
    let totalSpawners = 0;
    let totalPreloaded = 0;
    for (let i = 0; i < 60; i++) {
      const { coins, hazards } = generateBoardElements(false, 12);
      const spawners = hazards.filter((h) => h.type === "COIN_SPAWNER");
      expect(spawners.length).toBeGreaterThan(3);
      boards++;
      totalSpawners += spawners.length;
      // Spread: no two spawners adjacent on a 12x12 board.
      for (let x = 0; x < spawners.length; x++) {
        for (let y = x + 1; y < spawners.length; y++) {
          const d =
            Math.abs(spawners[x].pos.x - spawners[y].pos.x) +
            Math.abs(spawners[x].pos.y - spawners[y].pos.y);
          expect(d).toBeGreaterThanOrEqual(2);
        }
      }
      // Fair: no spawner on or next to a start.
      for (const spawner of spawners) {
        const nearestStart = Math.min(
          ...starts.map(
            (s) => Math.abs(s.x - spawner.pos.x) + Math.abs(s.y - spawner.pos.y)
          )
        );
        expect(nearestStart).toBeGreaterThanOrEqual(2);
        expect(spawner.interval).toBeGreaterThanOrEqual(3);
        expect(spawner.interval).toBeLessThanOrEqual(7);
        expect(spawner.nextSpawnTurn).toBeDefined();
      }
      // Every start has a spawner within a fair distance.
      for (const start of starts) {
        const nearest = Math.min(
          ...spawners.map(
            (s) => Math.abs(s.pos.x - start.x) + Math.abs(s.pos.y - start.y)
          )
        );
        expect(nearest).toBeLessThanOrEqual(7);
      }
      // Preload: most, but at least one counting down.
      const preloaded = spawners.filter((s) =>
        coins.some((c) => c.x === s.pos.x && c.y === s.pos.y)
      );
      totalPreloaded += preloaded.length;
      expect(preloaded.length).toBeGreaterThan(spawners.length / 2);
      expect(preloaded.length).toBeLessThan(spawners.length);
      // Stagger: due turns are not all the same.
      const dueTurns = new Set(spawners.map((s) => s.nextSpawnTurn));
      expect(dueTurns.size).toBeGreaterThan(1);
    }
    expect(boards).toBe(60);
    expect(totalPreloaded / totalSpawners).toBeGreaterThan(0.75);
  });
});

