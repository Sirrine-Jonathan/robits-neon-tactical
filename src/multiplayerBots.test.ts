import { describe, it, expect } from "vitest";
import {
  mpBotsEnabled, botHostedToCreate, botsToJoinHumanGame,
  isStaleBotHosted, botLockDelayMs, BOT_GRACE_MS,
} from "../netlify/functions/utils/multiplayerBots";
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
