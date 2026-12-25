import { describe, it, expect } from "vitest";
import {
  normalizeCardHandSize, normalizeEnabledCards, dealHand, cleanHand, refillHand, publicRobot,
  redactExecutionLog, redactHistory, parseProgramSubmission, validateCardAction,
} from "./cards";
import { executeTurn } from "./rules";
import { BattleState, CommandType, Direction, RobotState, Team } from "../types";

const robot = (id: string, x = 5, y = 5, hand: RobotState["cardHand"] = []): RobotState => ({
  id, name: id.toUpperCase(), team: id === "p1" ? Team.PLAYER : Team.ENEMY,
  position: { x, y }, facing: Direction.EAST, coins: 0, currentHp: 100,
  maxHp: 100, color: "cyan", skipCommandFlag: false, cardHand: hand,
});
const battle = (p: RobotState, e: RobotState, extra: Partial<BattleState> = {}): BattleState => ({
  gridSize: 12, coinsToWin: 10, turn: Team.PLAYER, phase: "PROGRAMMING",
  isThinking: false, playerRobot: p, enemies: [e], walls: [], coins: [],
  hazards: [], turnCount: 1, specialMoves: [], cardHandSize: 3, ...extra,
});
const cmd = (type: CommandType, cardId?: string) => ({ id: `c-${type}`, type, ...(cardId ? { cardId } : {}) });

describe("card hand helpers", () => {
  it("normalizes hand size; missing/invalid means off (legacy)", () => {
    expect(normalizeCardHandSize(3)).toBe(3);
    expect(normalizeCardHandSize("6")).toBe(6);
    expect(normalizeCardHandSize(1)).toBe(3);
    expect(normalizeCardHandSize(5)).toBe(6);
    expect(normalizeCardHandSize(0)).toBe(0);
    expect(normalizeCardHandSize(undefined)).toBe(0);
    expect(normalizeCardHandSize(7)).toBe(0);
    expect(normalizeCardHandSize(2.5)).toBe(0);
    expect(normalizeCardHandSize("x")).toBe(0);
  });
  it("deals, cleans, refills", () => {
    const hand = dealHand(3, () => 0);
    expect(dealHand(3, () => 0.99)[0].type).toBe(CommandType.CARD_FORWARD_3);
    expect(dealHand(3, () => 0.9)[0].type).not.toBe(CommandType.CARD_FORWARD_3);
    expect(hand).toHaveLength(3);
    expect(new Set(hand.map((c) => c.id)).size).toBe(3);
    expect(cleanHand([{ id: "a", type: "CARD_SIDESTEP_RIGHT" }, { id: "a", type: "CARD_U_TURN" }, { id: "b", type: "CARD_BACKSTEP" }, null]))
      .toEqual([{ id: "a", type: "CARD_SIDESTEP_RIGHT" }]);
    expect(refillHand(hand.slice(0, 1), 3)).toHaveLength(3);
    expect(refillHand(hand, 0)).toEqual([]);
    expect(refillHand(hand, 6)).toHaveLength(6);
  });
  it("enabled card subset controls dealing, refill, and validation", () => {
    expect(normalizeEnabledCards(undefined)).toHaveLength(9);
    expect(normalizeEnabledCards("")).toEqual([]);
    expect(normalizeEnabledCards(["CARD_SIDESTEP_RIGHT", "CARD_SIDESTEP_RIGHT", "NOPE"])).toEqual(["CARD_SIDESTEP_RIGHT"]);
    expect(dealHand(6, () => 0.99, ["CARD_SIDESTEP_RIGHT"]).every((c) => c.type === "CARD_SIDESTEP_RIGHT")).toBe(true);
    expect(dealHand(6, () => 0, [])).toEqual([]);
    expect(refillHand([{ id: "a", type: CommandType.CARD_U_TURN }], 3, () => 0, ["CARD_SIDESTEP_RIGHT"]))
      .toHaveLength(3);
    expect(refillHand([{ id: "a", type: CommandType.CARD_U_TURN }], 3, () => 0, ["CARD_SIDESTEP_RIGHT"])
      .every((c) => c.type === "CARD_SIDESTEP_RIGHT")).toBe(true);
    expect(validateCardAction({
      cardHandSize: 3,
      enabledCards: ["CARD_SIDESTEP_RIGHT"],
      hand: [{ id: "a", type: CommandType.CARD_U_TURN }],
      commands: [cmd(CommandType.CARD_U_TURN, "a")],
    })).toMatch(/disabled/);
  });
  it("publicRobot/redaction strip types, keep count", () => {
    const r = robot("p1", 1, 1, [{ id: "a", type: CommandType.CARD_SIDESTEP_RIGHT }]);
    const pub: any = publicRobot(r);
    expect(pub.cardHand).toBeUndefined();
    expect(pub.cardCount).toBe(1);
    const log: any = redactExecutionLog([{ robots: [r] }]);
    expect(log[0].robots[0].cardHand).toBeUndefined();
    const hist: any = redactHistory([{ executionLog: [{ robots: [r] }] }]);
    expect(hist[0].executionLog[0].robots[0].cardCount).toBe(1);
  });
  it("parses legacy arrays and envelopes", () => {
    expect(parseProgramSubmission([cmd(CommandType.STAY)]).commands).toHaveLength(1);
    expect(parseProgramSubmission({ commands: [], cardTrashId: "a" }).cardTrashId).toBe("a");
    expect(parseProgramSubmission('{"commands":[],"cardTrashId":"b"}').cardTrashId).toBe("b");
    expect(parseProgramSubmission("junk")).toEqual({ commands: [] });
  });
  it("validates any number, ownership, type, cards off", () => {
    const hand: RobotState["cardHand"] = [
      { id: "b", type: CommandType.CARD_U_TURN },
      { id: "a", type: CommandType.CARD_SIDESTEP_RIGHT },
    ];
    const base = { cardHandSize: 3, hand };
    expect(validateCardAction({ ...base, commands: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "a")] })).toBeNull();
    expect(validateCardAction({ ...base, commands: [], cardTrashId: "a" })).toBeNull();
    expect(validateCardAction({ ...base, commands: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "a"), cmd(CommandType.CARD_U_TURN, "b")] })).toBeNull();
    expect(validateCardAction({ ...base, commands: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "a"), cmd(CommandType.CARD_SIDESTEP_RIGHT, "a")] })).toMatch(/only once/);
    expect(validateCardAction({ ...base, commands: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "a")], cardTrashId: "b" })).toBeNull();
    expect(validateCardAction({ ...base, commands: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "a")], cardTrashId: "a" })).toMatch(/both played and trashed/);
    expect(validateCardAction({ ...base, commands: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "zzz")] })).toMatch(/not in your hand/);
    expect(validateCardAction({ ...base, commands: [cmd(CommandType.CARD_U_TURN, "a")] })).toMatch(/Sidestep Right/);
    expect(validateCardAction({ ...base, commands: [], cardTrashId: "b" })).toBeNull();
    expect(validateCardAction({ cardHandSize: 0, hand, commands: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "a")] })).toMatch(/off/);
  });
});

describe("executeTurn cards", () => {
  it.each([
    [CommandType.CARD_DOUBLE_FORWARD, { x: 7, y: 5 }, Direction.EAST],
    [CommandType.CARD_U_TURN, { x: 5, y: 5 }, Direction.WEST],
    [CommandType.CARD_SIDESTEP_LEFT, { x: 5, y: 4 }, Direction.EAST],
    [CommandType.CARD_SIDESTEP_RIGHT, { x: 5, y: 6 }, Direction.EAST],
    [CommandType.CARD_FORWARD_3, { x: 8, y: 5 }, Direction.EAST],
  ])("%s moves correctly and refills", (type, pos, facing) => {
    const p = robot("p1", 5, 5, [{ id: "b", type: CommandType.CARD_U_TURN }, { id: "c", type: CommandType.CARD_SIDESTEP_RIGHT }, { id: "a", type: type as any }]);
    const e = robot("e1", 9, 9, dealHand(3));
    const { finalState, snapshots } = executeTurn(battle(p, e), {
      p1: [cmd(type, "a")], e1: [cmd(CommandType.STAY)],
    }, true);
    expect(finalState.playerRobot.position).toEqual(pos);
    expect(finalState.playerRobot.facing).toBe(facing);
    expect(finalState.playerRobot.cardHand).toHaveLength(3);
    expect(finalState.playerRobot.cardHand!.some((c) => c.id === "a")).toBe(false);
    for (const s of snapshots) for (const r of s.robots) expect((r as any).cardHand).toBeUndefined();
  });

  it("trash is private, occupies no slot, refills", () => {
    const p = robot("p1", 5, 5, [{ id: "b", type: CommandType.CARD_U_TURN }, { id: "c", type: CommandType.CARD_DOUBLE_FORWARD }, { id: "a", type: CommandType.CARD_SIDESTEP_RIGHT }]);
    const e = robot("e1", 9, 9, dealHand(3));
    const { finalState, snapshots } = executeTurn(battle(p, e), {
      p1: { commands: [cmd(CommandType.MOVE_FORWARD)], cardTrashId: "a" },
      e1: [cmd(CommandType.STAY)],
    }, true);
    expect(finalState.playerRobot.position).toEqual({ x: 6, y: 5 });
    expect(finalState.playerRobot.cardHand).toHaveLength(3);
    const reasons = snapshots.map((s) => s.reason).join(" | ");
    expect(reasons).toMatch(/trashed a card/);
    expect(reasons).not.toMatch(/Sidestep Right/);
  });

  it("multiple cards execute; duplicate/not-in-hand/play+trash-same fizzle", () => {
    const hand: RobotState["cardHand"] = [{ id: "b", type: CommandType.CARD_U_TURN }, { id: "c", type: CommandType.CARD_DOUBLE_FORWARD }, { id: "a", type: CommandType.CARD_SIDESTEP_RIGHT }];
    const run = (sub: any) => executeTurn(
      battle(robot("p1", 5, 5, [...hand]), robot("e1", 9, 9, dealHand(3))),
      { p1: sub, e1: [cmd(CommandType.STAY)] }, true);
    // any number: sidestep-right and u-turn both apply
    let r = run([cmd(CommandType.CARD_SIDESTEP_RIGHT, "a"), cmd(CommandType.CARD_U_TURN, "b")]);
    expect(r.finalState.playerRobot.position).toEqual({ x: 5, y: 6 });
    expect(r.finalState.playerRobot.facing).toBe(Direction.WEST);
    // duplicate play of same card fizzles second time
    r = run([cmd(CommandType.CARD_SIDESTEP_RIGHT, "a"), cmd(CommandType.CARD_SIDESTEP_RIGHT, "a")]);
    expect(r.finalState.playerRobot.position).toEqual({ x: 5, y: 6 });
    // not in hand
    r = run([cmd(CommandType.CARD_SIDESTEP_RIGHT, "nope")]);
    expect(r.finalState.playerRobot.position).toEqual({ x: 5, y: 5 });
    // play + trash same card: trash removes it, play fizzles
    r = run({ commands: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "a")], cardTrashId: "a" });
    expect(r.finalState.playerRobot.position).toEqual({ x: 5, y: 5 });
    // cards off
    r = executeTurn(battle(robot("p1", 5, 5, [...hand]), robot("e1", 9, 9), { cardHandSize: 0 }),
      { p1: [cmd(CommandType.CARD_SIDESTEP_RIGHT, "a")], e1: [cmd(CommandType.STAY)] }, true);
    expect(r.finalState.playerRobot.position).toEqual({ x: 5, y: 5 });
    expect(r.finalState.playerRobot.cardHand).toEqual([]);
  });

  it("magnet pull collects adjacent coins including diagonals", () => {
    const p = robot("p1", 5, 5, [{ id: "a", type: CommandType.CARD_MAGNET_PULL }]);
    const { finalState } = executeTurn(
      battle(p, robot("e1", 9, 9), { coins: [{ x: 6, y: 5 }, { x: 4, y: 4 }, { x: 8, y: 5 }], cardHandSize: 3 }),
      { p1: [cmd(CommandType.CARD_MAGNET_PULL, "a")], e1: [cmd(CommandType.STAY)] }, true);
    expect(finalState.playerRobot.coins).toBe(2);
    expect(finalState.coins).toEqual([{ x: 8, y: 5 }]);
  });
  it("warp endpoints are inert until the pair is placed, then teleport and never reshuffle", () => {
    const hand: RobotState["cardHand"] = [
      { id: "w1", type: CommandType.CARD_WARP_ALPHA },
      { id: "w2", type: CommandType.CARD_WARP_ALPHA },
    ];
    const first = executeTurn(
      battle(robot("p1", 2, 2, [...hand]), robot("e1", 9, 9), { cardHandSize: 3 }),
      { p1: [cmd(CommandType.CARD_WARP_ALPHA, "w1")], e1: [cmd(CommandType.STAY)] }, true);
    const inert = first.finalState.hazards.find((h) => h.warpPairId === "alpha");
    expect(inert?.warpActive).toBe(false);
    expect(first.finalState.playerRobot.cardHand?.filter((c) => c.type === "CARD_WARP_ALPHA")).toHaveLength(1);
    const p2 = { ...first.finalState.playerRobot, position: { x: 7, y: 7 } };
    const second = executeTurn(
      { ...first.finalState, playerRobot: p2, enemies: [robot("e1", 9, 9)] },
      { p1: [cmd(CommandType.CARD_WARP_ALPHA, "w2")], e1: [cmd(CommandType.STAY)] }, true);
    const endpoints = second.finalState.hazards.filter((h) => h.warpPairId === "alpha");
    expect(endpoints).toHaveLength(2);
    expect(endpoints.every((h) => h.warpActive)).toBe(true);
    expect(second.finalState.playerRobot.spentWarpPairs).toContain("alpha");
    expect(second.finalState.playerRobot.cardHand?.some((c) => c.type === "CARD_WARP_ALPHA")).toBe(false);
    const p3 = { ...second.finalState.playerRobot, position: { x: 2, y: 3 }, facing: Direction.NORTH };
    const third = executeTurn(
      { ...second.finalState, playerRobot: p3, enemies: [robot("e1", 9, 9)] },
      { p1: [cmd(CommandType.MOVE_FORWARD)], e1: [cmd(CommandType.STAY)] }, true);
    expect(third.finalState.playerRobot.position).toEqual({ x: 7, y: 7 });
  });
  it("warp endpoint can be placed on a conveyor; conveyor phase carries placer off", () => {
    const p = robot("p1", 2, 2, [{ id: "w1", type: CommandType.CARD_WARP_BETA }]);
    const { finalState } = executeTurn(
      battle(p, robot("e1", 9, 9), {
        cardHandSize: 3,
        hazards: [{ type: "CONVEYOR", pos: { x: 2, y: 2 }, dir: Direction.EAST }],
      }),
      { p1: [cmd(CommandType.CARD_WARP_BETA, "w1")], e1: [cmd(CommandType.STAY)] }, true);
    expect(finalState.hazards.some((h) => h.warpPairId === "beta")).toBe(true);
    expect(finalState.playerRobot.position).toEqual({ x: 3, y: 2 });
  });
  it("double forward collects coin on first tile", () => {
    const p = robot("p1", 5, 5, [{ id: "a", type: CommandType.CARD_DOUBLE_FORWARD }]);
    const { finalState } = executeTurn(
      battle(p, robot("e1", 9, 9), { coins: [{ x: 6, y: 5 }], cardHandSize: 1 }),
      { p1: [cmd(CommandType.CARD_DOUBLE_FORWARD, "a")], e1: [cmd(CommandType.STAY)] }, true);
    expect(finalState.playerRobot.position).toEqual({ x: 7, y: 5 });
    expect(finalState.playerRobot.coins).toBe(1);
  });
});

describe("cards take a register slot", () => {
  it("card in the 7th slot executes; an 8th command does not", () => {
    const p = robot("p1", 5, 5, [{ id: "a", type: CommandType.CARD_U_TURN }]);
    const inSlot = [...Array.from({length:6},(_,i)=>({id:`s${i}`,type:CommandType.STAY})), cmd(CommandType.CARD_U_TURN,"a")];
    let r = executeTurn(battle(p, robot("e1",9,9), {cardHandSize:1}), {p1:inSlot,e1:[cmd(CommandType.STAY)]}, true);
    expect(r.finalState.playerRobot.facing).toBe(Direction.WEST);
    const overLong = [...Array.from({length:7},(_,i)=>({id:`s${i}`,type:CommandType.STAY})), cmd(CommandType.CARD_U_TURN,"a")];
    r = executeTurn(battle(robot("p1",5,5,[{ id: "a", type: CommandType.CARD_U_TURN }]), robot("e1",9,9), {cardHandSize:1}), {p1:overLong,e1:[cmd(CommandType.STAY)]}, true);
    expect(r.finalState.playerRobot.facing).toBe(Direction.EAST);
  });
});
