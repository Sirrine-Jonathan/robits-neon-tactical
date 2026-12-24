import { describe, expect, it } from "vitest";
import { executeTurn } from "./rules";
import { normalizeSpecialMoves, specialMovesLabel, commandLimitFor } from "./specials";
import { BattleState, CommandType, Direction, RobotState, Team } from "../types";

const robot = (id: string, x: number, y: number, facing: Direction, coins = 0): RobotState => ({
  id, name: id.toUpperCase(), team: Team.PLAYER, position: { x, y }, facing,
  maxHp: 100, currentHp: 100, coins, color: "cyan", skipCommandFlag: false,
});
const battle = (robots: RobotState[], specialMoves: any, extra: Partial<BattleState> = {}): BattleState => ({
  gridSize: 12, coinsToWin: 10, turn: Team.PLAYER, phase: "PROGRAMMING",
  isThinking: false, playerRobot: robots[0], enemies: robots.slice(1),
  walls: [], coins: [], hazards: [], turnCount: 1, specialMoves, ...extra,
});
const cmd = (type: CommandType) => ({ id: Math.random().toString(36), type });
const byId = (s: BattleState) =>
  Object.fromEntries([s.playerRobot, ...s.enemies].map((r) => [r.id, r]));

describe("special move selection", () => {
  it("pool of five, any count 0-5, legacy defaults all five", () => {
    expect(normalizeSpecialMoves(undefined)).toEqual(["SHOOT", "SHIELD", "BLAST", "MINE", "LASER"]);
    expect(normalizeSpecialMoves(null)).toEqual(["SHOOT", "SHIELD", "BLAST", "MINE", "LASER"]);
    expect(normalizeSpecialMoves([])).toEqual([]);
    expect(normalizeSpecialMoves("")).toEqual([]);
    expect(normalizeSpecialMoves(["MINE"])).toEqual(["MINE"]);
    expect(normalizeSpecialMoves(["MINE", "LASER"])).toEqual(["MINE", "LASER"]);
    expect(normalizeSpecialMoves("blast,laser")).toEqual(["BLAST", "LASER"]);
    expect(normalizeSpecialMoves(["SHOOT", "SHIELD", "MINE", "LASER", "BLAST"])).toHaveLength(5);
    expect(normalizeSpecialMoves(["MINE", "MINE", "NOPE"])).toEqual(["MINE"]);
    expect(specialMovesLabel([])).toBe("None");
    expect(specialMovesLabel(["MINE"])).toBe("Mine");
  });
  it("command limit applies drain, floor of one slot", () => {
    expect(commandLimitFor({ drainedSlots: 1 }, 7)).toBe(6);
    expect(commandLimitFor({ drainedSlots: 99 }, 7)).toBe(1);
  });
});

describe("interleaved turns", () => {
  it("runs slot 1 for everyone, then slot 2", () => {
    const a = robot("a", 0, 0, Direction.EAST);
    const b = robot("b", 0, 2, Direction.EAST);
    const { snapshots } = executeTurn(battle([a, b], ["SHOOT", "SHIELD"]), {
      a: [cmd(CommandType.MOVE_FORWARD), cmd(CommandType.MOVE_FORWARD)],
      b: [cmd(CommandType.MOVE_FORWARD), cmd(CommandType.MOVE_FORWARD)],
    });
    const moves = snapshots.filter((s) => s.commandType === "MOVE");
    expect(moves.map((m) => [m.activePlayerId, m.commandIndex])).toEqual([
      ["a", 0], ["b", 0], ["a", 1], ["b", 1],
    ]);
  });
});

describe("playback snapshots", () => {
  it("records walls and hazards on every snapshot for exact playback", () => {
    const a = robot("a", 0, 0, Direction.EAST);
    const walls = [{ x: 1, y: 1 }];
    const hazards = [
      { type: "CONVEYOR" as const, pos: { x: 0, y: 1 }, dir: Direction.EAST },
      { type: "COIN_SPAWNER" as const, pos: { x: 2, y: 2 }, interval: 5, nextSpawnTurn: 9 },
    ];
    const { snapshots } = executeTurn(
      battle([a], [], { walls, hazards }),
      { a: [cmd(CommandType.MOVE_FORWARD)] }
    );
    expect(snapshots.length).toBeGreaterThan(0);
    for (const snap of snapshots) {
      expect(snap.walls).toEqual(walls);
      expect(snap.hazards).toEqual(hazards);
    }
  });
});

describe("temporal shoot", () => {
  it("enters next tile now, advances one tile per round, hits on entry", () => {
    const a = robot("a", 0, 5, Direction.EAST, 3);
    const b = robot("b", 4, 5, Direction.NORTH, 2);
    // Fire round 0; bullet at x=1, advances rounds 1,2,3 -> hits x=4.
    const { finalState, snapshots } = executeTurn(
      battle([a, b], ["SHOOT", "SHIELD"]),
      { a: [cmd(CommandType.SHOOT)] }
    );
    expect(byId(finalState).b.coins).toBe(1);
    expect(byId(finalState).a.coins).toBe(3); // no transfer
    expect(finalState.bullets).toEqual([]);
    const advances = snapshots.filter((s) => s.effect?.kind === "BULLET" && s.reason.startsWith("Bullet advanced"));
    expect(advances.map((s) => s.effect?.to?.x)).toEqual([2, 3]);
  });
  it("persists across turns until hit or edge", () => {
    const a = robot("a", 0, 5, Direction.EAST);
    const b = robot("b", 11, 5, Direction.NORTH, 2);
    // Fire in the last slot: bullet only reaches x=1 this turn.
    const moves = Array.from({ length: 6 }, () => cmd(CommandType.STAY));
    moves.push(cmd(CommandType.SHOOT));
    const t1 = executeTurn(battle([a, b], ["SHOOT", "SHIELD"]), { a: moves });
    expect(t1.finalState.bullets).toHaveLength(1);
    expect(t1.finalState.bullets![0].pos).toEqual({ x: 1, y: 5 });
    // Next turn it advances rounds 0..6 to x=8, still flying.
    const t2 = executeTurn(t1.finalState, {});
    expect(t2.finalState.bullets![0].pos).toEqual({ x: 8, y: 5 });
    const t3 = executeTurn(t2.finalState, {});
    expect(byId(t3.finalState).b.coins).toBe(1);
    expect(t3.finalState.bullets).toEqual([]);
  });
  it("shield raised in an earlier round blocks the arriving bullet", () => {
    const b = robot("b", 3, 5, Direction.NORTH, 2);
    const a = robot("a", 0, 5, Direction.EAST);
    const { finalState } = executeTurn(battle([b, a], ["SHOOT", "SHIELD"]), {
      b: [cmd(CommandType.SHIELD)],
      a: [cmd(CommandType.SHOOT)],
    });
    expect(byId(finalState).b.coins).toBe(2);
    expect(finalState.bullets).toEqual([]);
  });
  it("robit moving onto a bullet tile is hit", () => {
    const a = robot("a", 0, 5, Direction.EAST);
    const b = robot("b", 2, 4, Direction.SOUTH, 2);
    const { finalState } = executeTurn(battle([a, b], ["SHOOT", "SHIELD"]), {
      a: [cmd(CommandType.SHOOT), cmd(CommandType.STAY), cmd(CommandType.STAY)],
      b: [cmd(CommandType.STAY), cmd(CommandType.MOVE_FORWARD)],
    });
    // Bullet: x=1 round0, advances to x=2 at round1 start; b moves
    // south onto (2,5) in round1 and runs into it.
    expect(byId(finalState).b.coins).toBe(1);
  });
});

describe("laser", () => {
  it("instant beam hits everyone in line, floor 0", () => {
    const a = robot("a", 0, 5, Direction.EAST, 3);
    const b = robot("b", 4, 5, Direction.NORTH, 2);
    const c = robot("c", 11, 5, Direction.NORTH, 0);
    const d = robot("d", 4, 6, Direction.NORTH, 5);
    const { finalState, snapshots } = executeTurn(
      battle([a, b, c, d], ["LASER", "SHIELD"]),
      { a: [cmd(CommandType.LASER)] }
    );
    const r = byId(finalState);
    expect([r.a.coins, r.b.coins, r.c.coins, r.d.coins]).toEqual([3, 1, 0, 5]);
    expect(snapshots.find((s) => s.effect?.kind === "LASER")?.effect?.tiles).toHaveLength(11);
  });
  it("not enabled when not chosen", () => {
    const a = robot("a", 0, 5, Direction.EAST);
    const b = robot("b", 4, 5, Direction.NORTH, 2);
    const { finalState } = executeTurn(battle([a, b], ["SHOOT", "SHIELD"]), {
      a: [cmd(CommandType.LASER)],
    });
    expect(byId(finalState).b.coins).toBe(2);
  });
});

describe("mine", () => {
  it("placed on own tile, next other robit landing loses a coin, spent", () => {
    const a = robot("a", 5, 5, Direction.EAST);
    const b = robot("b", 5, 7, Direction.NORTH, 2);
    const t1 = executeTurn(battle([a, b], ["MINE", "SHIELD"]), {
      a: [cmd(CommandType.MINE), cmd(CommandType.MOVE_FORWARD)],
      b: [cmd(CommandType.STAY)],
    });
    expect(t1.finalState.mines).toHaveLength(1);
    const t2 = executeTurn(t1.finalState, {
      b: [cmd(CommandType.MOVE_FORWARD), cmd(CommandType.MOVE_FORWARD)],
    });
    expect(byId(t2.finalState).b.coins).toBe(1);
    expect(t2.finalState.mines).toEqual([]);
  });
  it("cannot place on a coin spawner; mine is inactive while placer stands on it", () => {
    const a = robot("a", 5, 5, Direction.EAST, 2);
    const state = battle([a], ["MINE", "SHIELD"], {
      hazards: [{ type: "COIN_SPAWNER", pos: { x: 5, y: 5 }, interval: 3 }],
    });
    const { finalState } = executeTurn(state, { a: [cmd(CommandType.MINE)] });
    expect(finalState.mines).toEqual([]);
    const b = robot("b", 5, 5, Direction.EAST, 2);
    const t = executeTurn(battle([b], ["MINE", "SHIELD"]), {
      b: [cmd(CommandType.MINE), cmd(CommandType.STAY)],
    });
    expect(byId(t.finalState).b.coins).toBe(2);
    expect(t.finalState.mines).toHaveLength(1);
  });
  it("shield blocks mine coin loss and consumes the mine", () => {
    const a = robot("a", 5, 5, Direction.EAST);
    const b = robot("b", 5, 6, Direction.NORTH, 2);
    const { finalState } = executeTurn(battle([a, b], ["MINE", "SHIELD"]), {
      a: [cmd(CommandType.MINE), cmd(CommandType.MOVE_FORWARD)],
      b: [cmd(CommandType.SHIELD), cmd(CommandType.MOVE_FORWARD)],
    });
    expect(byId(finalState).b.coins).toBe(2);
    expect(finalState.mines).toEqual([]);
  });
});

describe("shield and blast", () => {
  it("shield blocks laser once, then drops", () => {
    const b = robot("b", 4, 5, Direction.NORTH, 2);
    const a = robot("a", 0, 5, Direction.EAST);
    const { finalState } = executeTurn(battle([b, a], ["LASER", "SHIELD"]), {
      b: [cmd(CommandType.SHIELD)],
      a: [cmd(CommandType.LASER), cmd(CommandType.LASER)],
    });
    expect(byId(finalState).b.coins).toBe(1);
  });
  it("blast drains one slot next turn from 8-neighbors, shield blocks", () => {
    const a = robot("a", 5, 5, Direction.NORTH);
    const diag = robot("b", 6, 6, Direction.NORTH);
    const far = robot("d", 8, 5, Direction.NORTH);
    const { finalState } = executeTurn(battle([a, diag, far], ["BLAST", "SHIELD"]), {
      a: [cmd(CommandType.BLAST)],
    });
    const r = byId(finalState);
    expect([r.a.drainedSlots, r.b.drainedSlots, r.d.drainedSlots]).toEqual([0, 1, 0]);
    const next = executeTurn(finalState, {});
    expect(byId(next.finalState).b.drainedSlots).toBe(0);
  });
});
