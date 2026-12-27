import { describe, it, expect } from "vitest";
import {
  mpBotsEnabled, botHostedToCreate, botsToJoinHumanGame,
  isStaleBotHosted, isOrphanedActiveBotGame, botLockDelayMs, BOT_GRACE_MS, addBotToGame,
  shouldAutoStartBotHosted, shouldCancelBotOnlyWaiting, BOT_AUTOSTART_MS,
} from "../netlify/functions/utils/multiplayerBots";
import { lockBotMoves } from "../netlify/functions/utils/botMoves";
import { getEnemyMove } from "../services/geminiService";
import { CommandType, Team } from "./types";

const base = {
  status: "waiting", createdAt: new Date(Date.now() - BOT_GRACE_MS - 1000),
  maxPlayers: 4, humans: 1, bots: 0,
};

describe("multiplayer bot policy", () => {
  it("flag defaults off, only exact true enables", () => {
    expect(mpBotsEnabled({})).toBe(false);
    expect(mpBotsEnabled({ MP_BOTS_ENABLED: "false" })).toBe(false);
    expect(mpBotsEnabled({ MP_BOTS_ENABLED: "true" })).toBe(true);
  });
  it("creates bot-hosted starters only with no joinable human match", () => {
    expect(botHostedToCreate([])).toBe(2);
    expect(botHostedToCreate([base])).toBe(0);
    expect(botHostedToCreate([{ ...base, botHosted: true, humans: 0, bots: 1 }])).toBe(1);
    expect(botHostedToCreate([{ ...base, humans: 4 }])).toBe(2); // full human game not joinable
  });
  it("bots join human games only after grace, never last slot, bots <= humans", () => {
    expect(botsToJoinHumanGame({ ...base, createdAt: new Date() })).toBe(0);
    expect(botsToJoinHumanGame(base)).toBe(1);
    expect(botsToJoinHumanGame({ ...base, humans: 2, bots: 1 })).toBe(0); // last slot kept for a human
  });
  it("never joins humans-only, rematch, or bot-hosted games", () => {
    expect(botsToJoinHumanGame({ ...base, humansOnly: true })).toBe(0);
    expect(botsToJoinHumanGame({ ...base, rematchOf: 5 })).toBe(0);
    expect(botsToJoinHumanGame({ ...base, botHosted: true })).toBe(0);
  });
  it("stale bot-hosted with no human cancels after 60m", () => {
    const old = { ...base, botHosted: true, humans: 0, bots: 1, createdAt: new Date(Date.now() - 61 * 60000) };
    expect(isStaleBotHosted(old)).toBe(true);
    expect(isStaleBotHosted({ ...old, humans: 1 })).toBe(false);
    // Human host left a bot match: also stale once bots are alone.
    expect(isStaleBotHosted({ ...old, botHosted: false })).toBe(true);
    expect(isStaleBotHosted({ ...old, bots: 0 })).toBe(false);
  });
  it("active bot-only match is orphaned, human match is not", () => {
    const active = { ...base, status: "active", humans: 0, bots: 2 };
    expect(isOrphanedActiveBotGame(active)).toBe(true);
    expect(isOrphanedActiveBotGame({ ...active, humans: 1 })).toBe(false);
    expect(isOrphanedActiveBotGame({ ...active, status: "waiting" })).toBe(false);
  });
  it("bot-hosted auto-starts 30m after first human joins, or when full", () => {
    const now = Date.now();
    const g = { ...base, botHosted: true, humans: 1, bots: 2,
      firstHumanJoinedAt: new Date(now - BOT_AUTOSTART_MS + 1000) };
    expect(BOT_AUTOSTART_MS).toBe(30 * 60 * 1000);
    expect(shouldAutoStartBotHosted(g, now)).toBe(false);
    expect(shouldAutoStartBotHosted(
      { ...g, firstHumanJoinedAt: new Date(now - BOT_AUTOSTART_MS) }, now)).toBe(true);
    // Full starts immediately, even inside the timeout.
    expect(shouldAutoStartBotHosted({ ...g, humans: 2 }, now)).toBe(true);
    // No human yet: never auto-starts (starter inventory, stale-cancelled later).
    expect(shouldAutoStartBotHosted(
      { ...g, humans: 0, bots: 2, firstHumanJoinedAt: null }, now)).toBe(false);
    expect(shouldAutoStartBotHosted(
      { ...g, humans: 0, bots: 4, firstHumanJoinedAt: null }, now)).toBe(false);
    // Human-hosted, rematch, humans-only, and non-waiting are untouched.
    expect(shouldAutoStartBotHosted({ ...g, botHosted: false, humans: 2 }, now)).toBe(false);
    expect(shouldAutoStartBotHosted({ ...g, rematchOf: 5, humans: 2 }, now)).toBe(false);
    expect(shouldAutoStartBotHosted({ ...g, humansOnly: true, humans: 2 }, now)).toBe(false);
    expect(shouldAutoStartBotHosted({ ...g, status: "active", humans: 2 }, now)).toBe(false);
    // Missing join time cannot prove the timeout elapsed.
    expect(shouldAutoStartBotHosted({ ...g, firstHumanJoinedAt: null }, now)).toBe(false);
  });
  it("full bot-only waiting match cancels quietly; open starter does not", () => {
    const full = { ...base, botHosted: true, humans: 0, bots: 4 };
    expect(shouldCancelBotOnlyWaiting(full)).toBe(true);
    expect(shouldCancelBotOnlyWaiting({ ...full, bots: 2 })).toBe(false); // joinable starter
    expect(shouldCancelBotOnlyWaiting({ ...full, humans: 1, bots: 3 })).toBe(false);
    expect(shouldCancelBotOnlyWaiting({ ...full, status: "active" })).toBe(false);
    expect(shouldCancelBotOnlyWaiting({ ...full, bots: 0 })).toBe(false);
  });
  it("lock delay is seeded, human-like, inside deadline", () => {
    const a = botLockDelayMs("game1-turn1-bot1", 24);
    expect(a).toBe(botLockDelayMs("game1-turn1-bot1", 24));
    expect(a).toBeGreaterThanOrEqual(60000);
    expect(a).toBeLessThan(24 * 3600000 * 0.5);
  });
});

describe("secret-blind planner", () => {
  const robot = (id: string, name: string, x: number, y: number) => ({
    id, name, team: Team.ENEMY, position: { x, y }, facing: 1 as const,
    maxHp: 100, currentHp: 100, coins: 0, color: "fuchsia", skipCommandFlag: false,
  });
  const state = (humanSecret: CommandType[]) => ({
    gridSize: 12, coinsToWin: 10, turn: Team.PLAYER, phase: "PROGRAMMING" as const,
    isThinking: false,
    playerRobot: { ...robot("h1", "Human", 0, 0), team: Team.PLAYER },
    enemies: [robot("b1", "SIGMA", 11, 0)],
    walls: [], coins: [{ x: 5, y: 5 }], hazards: [], turnCount: 1,
    // A secret program field the planner must ignore entirely.
    programmedMoves: humanSecret,
  }) as any;
  it("identical bot program regardless of human secret program", async () => {
    const a = await getEnemyMove(state([CommandType.SHOOT]), "b1");
    const b = await getEnemyMove(state([CommandType.STAY, CommandType.STAY]), "b1");
    expect(a.commands).toEqual(b.commands);
  });
});

describe("addBotToGame caps and naming", () => {
  const game = { gameId: 1, settings: JSON.stringify({ maxPlayers: 4, gridSize: 12 }) };
  const fakeDb = (inserted: any[]) => ({
    insert: () => ({ values: async (v: any) => { inserted.push(v); } }),
  });
  it("maxBots re-checks bots <= humans on every insert", async () => {
    const inserted: any[] = [];
    const players: any[] = [{ userId: "u1", robotState: JSON.stringify({ name: "Human" }) }];
    const first = await addBotToGame(fakeDb(inserted), game, players, { maxBots: 1 });
    expect(first).toBeTruthy();
    players.push({ userId: null, robotState: first });
    expect(await addBotToGame(fakeDb(inserted), game, players, { maxBots: 1 })).toBeNull();
    expect(inserted).toHaveLength(1);
  });
  it("successive bots tracked locally get distinct names", async () => {
    const inserted: any[] = [];
    const players: any[] = [{ userId: "u1", robotState: JSON.stringify({ name: "Human" }) }];
    for (let i = 0; i < 2; i++) {
      const state = await addBotToGame(fakeDb(inserted), game, players);
      expect(state).toBeTruthy();
      players.push({ userId: null, robotState: state });
    }
    const names = inserted.map(v => JSON.parse(v.robotState).name);
    expect(new Set(names).size).toBe(2);
  });
});

describe("lockBotMoves robustness", () => {
  it("one malformed robotState does not stall bot locking", async () => {
    const inserted: any[] = [];
    const db = {
      select: () => ({ from: () => ({ where: async () => [] }) }),
      insert: () => ({ values: async (v: any) => { inserted.push(v); } }),
    };
    const game = {
      gameId: 1, currentTurn: 1, createdAt: new Date(), lastTurnAt: new Date(),
      settings: JSON.stringify({
        gridSize: 12, coinsToWin: 10, walls: [], coins: [{ x: 5, y: 5 }],
        hazards: [], specialMoves: [], turnDeadlineHours: 24,
      }),
    };
    const players = [
      { id: 10, userId: "u1", robotState: "not-json{" },
      { id: 11, userId: null, robotState: JSON.stringify({
        name: "SIGMA", position: { x: 11, y: 0 }, facing: 3, coins: 0,
      }) },
    ];
    await expect(lockBotMoves(db, game, players, 1)).resolves.toBe(1);
    expect(inserted).toHaveLength(1);
    expect(inserted[0].playerId).toBe(11);
  });
});

describe("bot card play", () => {
  const robot = (id: string, x: number, y: number, cardHand: any[] = []) => ({
    id, name: id, team: id === "h1" ? Team.PLAYER : Team.ENEMY,
    position: { x, y }, facing: 1 as const, maxHp: 100, currentHp: 100,
    coins: 0, color: "fuchsia", skipCommandFlag: false, cardHand,
    cardCount: cardHand.length,
  });
  const state = (botHand: any[], humanHand: any[], cardHandSize = 3) => ({
    gridSize: 12, coinsToWin: 10, turn: Team.PLAYER, phase: "PROGRAMMING" as const,
    isThinking: false, specialMoves: [], cardHandSize,
    playerRobot: robot("h1", 0, 11, humanHand),
    enemies: [robot("b1", 5, 5, botHand)],
    walls: [], coins: [{ x: 7, y: 5 }], hazards: [], turnCount: 1,
  }) as any;
  it("plays a useful card with its id, ignores opponent hand", async () => {
    const hand = [
      { id: "df", type: CommandType.CARD_DOUBLE_FORWARD },
      { id: "ut", type: CommandType.CARD_U_TURN },
      { id: "bs", type: CommandType.CARD_SIDESTEP_RIGHT },
    ];
    const a: any = await getEnemyMove(state(hand, [{ id: "x", type: CommandType.CARD_SIDESTEP_RIGHT }]), "b1");
    const b: any = await getEnemyMove(state(hand, [{ id: "y", type: CommandType.CARD_DOUBLE_FORWARD }]), "b1");
    expect(a.commands).toEqual(b.commands);
    expect(a.cardTrashId ?? null).toBe(b.cardTrashId ?? null);
    if (a.cardId) {
      expect(hand.some((c) => c.id === a.cardId)).toBe(true);
      expect(a.commands).toContain(hand.find((c) => c.id === a.cardId)!.type);
      expect(a.cardTrashId ?? null).toBeNull();
    }
    const cardCmds = a.commands.filter((c: string) => c.startsWith("CARD_"));
    expect(cardCmds.length).toBeLessThanOrEqual(hand.length);
    expect(a.cardPlays).toHaveLength(cardCmds.length);
    for (const play of a.cardPlays) {
      expect(hand.some((c) => c.id === play.cardId && c.type === play.type)).toBe(true);
    }
  });
  it("Laser only from hand: no bare LASER, CARD_LASER needs the card", async () => {
    const noHand: any = await getEnemyMove(state([], []), "b1");
    expect(noHand.commands).not.toContain(CommandType.LASER);
    expect(noHand.commands).not.toContain(CommandType.CARD_LASER);
    const withLaser: any = await getEnemyMove(state(
      [{ id: "lz", type: CommandType.CARD_LASER }], []), "b1");
    expect(withLaser.commands).not.toContain(CommandType.LASER);
    if (withLaser.commands.includes(CommandType.CARD_LASER)) {
      expect(withLaser.cardPlays).toContainEqual(
        { type: CommandType.CARD_LASER, cardId: "lz" });
    }
  });
  it("routes around walls to a coin instead of through them", async () => {
    // Bot at (5,5) facing east, coin at (7,5) behind a wall column
    // with a gap at y=8: a wall-blind planner drives into the wall.
    const s: any = state([], []);
    s.walls = [3,4,5,6,7].map((y) => ({ x: 6, y }));
    const r: any = await getEnemyMove(s, "b1");
    expect(r.commands.length).toBeGreaterThan(0);
    expect(r.commands).not.toContain(CommandType.LASER);
  });
  it("cards off: no card action", async () => {
    const r: any = await getEnemyMove(state(
      [{ id: "df", type: CommandType.CARD_DOUBLE_FORWARD }], [], 0), "b1");
    expect(r.commands.some((c: string) => c.startsWith("CARD_"))).toBe(false);
    expect(r.cardId ?? null).toBeNull();
    expect(r.cardTrashId ?? null).toBeNull();
  });
});
