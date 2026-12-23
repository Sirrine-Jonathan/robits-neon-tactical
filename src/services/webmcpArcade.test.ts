import { describe, expect, it, vi } from "vitest";
import {
  createArcadeAiInvite,
  publicArcadeState,
  resolveModelContext,
  validateArcadeProgram,
} from "./webmcpArcade";
import { CommandType, Direction, Team, type BattleState } from "../types";

const battle = (): BattleState => ({
  gridSize: 4,
  coinsToWin: 2,
  turn: Team.PLAYER,
  phase: "PROGRAMMING",
  isThinking: false,
  turnCount: 3,
  specialMoves: [CommandType.SHOOT],
  walls: [{ x: 1, y: 1 }],
  coins: [{ x: 2, y: 2 }],
  hazards: [{ type: "WARP", pos: { x: 0, y: 3 }, targetPos: { x: 3, y: 0 } }],
  bullets: [{ id: "b1", ownerId: "secret-owner", pos: { x: 1, y: 2 }, direction: Direction.EAST }],
  mines: [{ id: "m1", ownerId: "bot-0", pos: { x: 3, y: 3 } }],
  playerRobot: {
    id: "player-secret-id", userId: "user-secret", team: Team.PLAYER, name: "HUMAN",
    position: { x: 0, y: 0 }, facing: Direction.EAST, coins: 1,
    currentHp: 100, maxHp: 100, color: "cyan", skipCommandFlag: false,
  },
  enemies: [{
    id: "bot-0", team: Team.ENEMY, name: "SIGMA",
    position: { x: 3, y: 3 }, facing: Direction.WEST, coins: 0,
    currentHp: 100, maxHp: 100, color: "red", skipCommandFlag: false,
  }],
});

describe("publicArcadeState", () => {
  it("exposes public board state without ids or private info", () => {
    const state = publicArcadeState(battle(), "bot-0");
    expect(state.turn).toBe(3);
    expect(state.you).toMatchObject({ seat: "ai_opponent", name: "SIGMA", facing: "WEST" });
    expect(state.player).toMatchObject({ name: "HUMAN", coins: 1 });
    const json = JSON.stringify(state);
    expect(json).not.toContain("player-secret-id");
    expect(json).not.toContain("user-secret");
    expect(json).not.toContain("secret-owner");
    expect(json).not.toContain("bot-0");
    expect(json).not.toContain("mines");
  });
});

describe("validateArcadeProgram", () => {
  it("accepts base moves and enabled specials, normalized", () => {
    expect(validateArcadeProgram(["move_forward", "SHOOT"], battle()))
      .toEqual(["MOVE_FORWARD", "SHOOT"]);
  });
  it("rejects disabled specials and junk", () => {
    expect(() => validateArcadeProgram(["LASER"], battle())).toThrow(/enabled command/);
    expect(() => validateArcadeProgram([], battle())).toThrow(/1 to 7/);
    expect(() => validateArcadeProgram(Array(8).fill("STAY"), battle())).toThrow(/1 to 7/);
  });
});

describe("resolveModelContext", () => {
  it("prefers document.modelContext, falls back to navigator", () => {
    const docMc = { registerTool: vi.fn() };
    const navMc = { registerTool: vi.fn() };
    expect(resolveModelContext({ modelContext: docMc }, { modelContext: navMc })).toBe(docMc);
    expect(resolveModelContext({}, { modelContext: navMc })).toBe(navMc);
    expect(resolveModelContext({}, {})).toBeNull();
  });
});

describe("createArcadeAiInvite", () => {
  it("falls back when WebMCP is unavailable", () => {
    const statuses: string[] = [];
    const invite = createArcadeAiInvite({
      getBattle: battle, aiSeatId: "bot-0",
      onStatus: (s) => statuses.push(s), modelContext: null,
    });
    expect(invite.invite()).toBe(false);
    expect(statuses).toEqual(["fallback"]);
  });

  it("registers tools, connects on first call, accepts a program", async () => {
    const registered: any[] = [];
    const statuses: string[] = [];
    const invite = createArcadeAiInvite({
      getBattle: battle, aiSeatId: "bot-0",
      onStatus: (s) => statuses.push(s),
      modelContext: { registerTool: (tool: any, opts: any) => registered.push({ tool, opts }) },
    });
    expect(invite.invite()).toBe(true);
    expect(registered.map((r) => r.tool.name)).toEqual(["get_arcade_state", "submit_arcade_program"]);
    expect(registered[0].opts.signal).toBeInstanceOf(AbortSignal);

    const state = await registered[0].tool.execute({});
    expect(state.turn).toBe(3);
    expect(statuses).toContain("connected");

    const waiting = invite.waitForProgram(3, 1000);
    const result = await registered[1].tool.execute({ turn: 3, moves: ["MOVE_FORWARD", "STAY"] });
    expect(result).toMatchObject({ accepted: true, turn: 3 });
    await expect(waiting).resolves.toEqual(["MOVE_FORWARD", "STAY"]);
  });

  it("rejects wrong-turn and invalid programs", async () => {
    const registered: any[] = [];
    const invite = createArcadeAiInvite({
      getBattle: battle, aiSeatId: "bot-0", onStatus: () => {},
      modelContext: { registerTool: (tool: any) => registered.push(tool) },
    });
    invite.invite();
    await expect(registered[1].execute({ turn: 2, moves: ["STAY"] })).rejects.toThrow(/current turn/);
    await expect(registered[1].execute({ turn: 3, moves: ["LASER"] })).rejects.toThrow(/enabled/);
  });

  it("times out to BOT takeover", async () => {
    vi.useFakeTimers();
    try {
      const statuses: string[] = [];
      const invite = createArcadeAiInvite({
        getBattle: battle, aiSeatId: "bot-0",
        onStatus: (s) => statuses.push(s),
        modelContext: { registerTool: vi.fn() },
      });
      invite.invite();
      const waiting = invite.waitForProgram(3, 5000);
      await vi.advanceTimersByTimeAsync(5000);
      await expect(waiting).resolves.toBeNull();
      expect(statuses).toContain("takeover");
    } finally {
      vi.useRealTimers();
    }
  });
});
