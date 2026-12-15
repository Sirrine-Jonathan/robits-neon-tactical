import { describe, expect, it } from "vitest";
import { executeTurn } from "./rules";
import { normalizeSpecialMoves, commandLimitFor } from "./specials";
import { BattleState, CommandType, Direction, RobotState, Team } from "../types";

const robot = (id: string, x: number, y: number, facing: Direction, coins = 0): RobotState => ({
  id, name: id.toUpperCase(), team: Team.PLAYER, position: { x, y }, facing,
  maxHp: 100, currentHp: 100, coins, color: "cyan", skipCommandFlag: false,
});
const battle = (robots: RobotState[], specialMoves: any): BattleState => ({
  gridSize: 12, coinsToWin: 10, turn: Team.PLAYER, phase: "PROGRAMMING",
  isThinking: false, playerRobot: robots[0], enemies: robots.slice(1),
  walls: [], coins: [], hazards: [], turnCount: 1, specialMoves,
});
const cmd = (type: CommandType) => ({ id: Math.random().toString(36), type });

describe("special move selection", () => {
  it("defaults legacy/invalid to Shoot+Shield, keeps a valid pair", () => {
    expect(normalizeSpecialMoves(undefined)).toEqual(["SHOOT", "SHIELD"]);
    expect(normalizeSpecialMoves(["BLAST"])).toEqual(["SHOOT", "SHIELD"]);
    expect(normalizeSpecialMoves(["BLAST", "SHOOT", "SHOOT"])).toEqual(["BLAST", "SHOOT"]);
    expect(normalizeSpecialMoves("shield,blast")).toEqual(["SHIELD", "BLAST"]);
  });
  it("command limit applies drain, floor of one slot", () => {
    expect(commandLimitFor({ drainedSlots: 1 }, 7)).toBe(6);
    expect(commandLimitFor({ drainedSlots: 99 }, 7)).toBe(1);
    expect(commandLimitFor(undefined, 7)).toBe(7);
  });
});

describe("shoot", () => {
  it("hits every robit in the line across the board, floor 0, no transfer", () => {
    const a = robot("a", 0, 5, Direction.EAST, 3);
    const b = robot("b", 4, 5, Direction.NORTH, 2);
    const c = robot("c", 11, 5, Direction.NORTH, 0);
    const d = robot("d", 4, 6, Direction.NORTH, 5);
    const { finalState, snapshots } = executeTurn(
      battle([a, b, c, d], ["SHOOT", "SHIELD"]),
      { a: [cmd(CommandType.SHOOT)] }
    );
    const byId = Object.fromEntries([finalState.playerRobot, ...finalState.enemies].map(r => [r.id, r]));
    expect(byId.a.coins).toBe(3);
    expect(byId.b.coins).toBe(1);
    expect(byId.c.coins).toBe(0);
    expect(byId.d.coins).toBe(5);
    const shot = snapshots.find(s => s.effect?.kind === "SHOOT");
    expect(shot?.effect?.tiles).toHaveLength(11);
    expect(shot?.effect?.hitIds.sort()).toEqual(["b", "c"]);
  });
  it("does nothing when Shoot is not one of the chosen pair", () => {
    const a = robot("a", 0, 5, Direction.EAST);
    const b = robot("b", 4, 5, Direction.NORTH, 2);
    const { finalState } = executeTurn(battle([a, b], ["SHIELD", "BLAST"]), { a: [cmd(CommandType.SHOOT)] });
    expect(finalState.enemies[0].coins).toBe(2);
  });
});

describe("shield", () => {
  it("blocks one shoot hit for the rest of the turn, then drops", () => {
    // Sequential: b programs first (shield), then a shoots twice.
    const b = robot("b", 4, 5, Direction.NORTH, 2);
    const a = robot("a", 0, 5, Direction.EAST);
    const { finalState, snapshots } = executeTurn(
      battle([b, a], ["SHOOT", "SHIELD"]),
      { b: [cmd(CommandType.SHIELD)], a: [cmd(CommandType.SHOOT), cmd(CommandType.SHOOT)] }
    );
    expect(finalState.playerRobot.coins).toBe(1); // first blocked, second landed
    const shots = snapshots.filter(s => s.effect?.kind === "SHOOT");
    expect(shots[0].effect?.blockedIds).toEqual(["b"]);
    expect(shots[1].effect?.hitIds).toEqual(["b"]);
    expect(finalState.playerRobot.shieldActive).toBe(false);
  });
  it("blocks blast move drain", () => {
    const b = robot("b", 5, 5, Direction.NORTH);
    const a = robot("a", 5, 6, Direction.NORTH);
    const { finalState } = executeTurn(
      battle([b, a], ["SHIELD", "BLAST"]),
      { b: [cmd(CommandType.SHIELD)], a: [cmd(CommandType.BLAST)] }
    );
    expect(finalState.playerRobot.drainedSlots).toBe(0);
  });
});

describe("blast", () => {
  it("drains one slot next turn from all 8-neighbors incl diagonals", () => {
    const a = robot("a", 5, 5, Direction.NORTH);
    const diag = robot("b", 6, 6, Direction.NORTH);
    const side = robot("c", 4, 5, Direction.NORTH);
    const far = robot("d", 8, 5, Direction.NORTH);
    const { finalState, snapshots } = executeTurn(
      battle([a, diag, side, far], ["SHOOT", "BLAST"]),
      { a: [cmd(CommandType.BLAST)] }
    );
    const byId = Object.fromEntries([finalState.playerRobot, ...finalState.enemies].map(r => [r.id, r]));
    expect(byId.a.drainedSlots).toBe(0);
    expect(byId.b.drainedSlots).toBe(1);
    expect(byId.c.drainedSlots).toBe(1);
    expect(byId.d.drainedSlots).toBe(0);
    expect(snapshots.find(s => s.effect?.kind === "BLAST")?.effect?.tiles).toHaveLength(8);
    // Next turn consumes the drain.
    const next = executeTurn(finalState, {});
    expect(next.finalState.enemies[0].drainedSlots).toBe(0);
  });
  it("interleaved: shield in slot 1 blocks blast in slot 1 of a later robot", () => {
    const b = robot("b", 5, 5, Direction.NORTH);
    const a = robot("a", 5, 6, Direction.NORTH);
    const state = battle([b, a], ["SHIELD", "BLAST"]);
    state.turnSequencing = "INTERLEAVED";
    const { finalState } = executeTurn(state, {
      b: [cmd(CommandType.SHIELD)], a: [cmd(CommandType.BLAST)],
    });
    expect(finalState.playerRobot.drainedSlots).toBe(0);
  });
});
