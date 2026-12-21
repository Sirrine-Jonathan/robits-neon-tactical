import * as schema from "../../../db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { generateBoardElements, getArenaStartPositions, getFacingTowardCenter } from "../../../src/game/boardGenerator";
import { GAME_DEFAULTS } from "../../../src/game/defaults";
import { BOT_PROFILES } from "../../../src/game/bots";
import { generateGameName } from "./nameGenerator";
import { generatePublicId } from "./publicId";
import { Team } from "../../../src/types";

/** Multiplayer bots are opt-in per environment. Default OFF everywhere. */
export const mpBotsEnabled = (env: Record<string, string | undefined> = process.env) =>
  env.MP_BOTS_ENABLED === "true";

export const BOT_HOSTED_TARGET = 2;
export const BOT_GRACE_MS = 10 * 60 * 1000;
export const BOT_STALE_MS = 60 * 60 * 1000;

export interface WaitingGameInfo {
  status: string;
  createdAt: Date | string;
  maxPlayers: number;
  humans: number;
  bots: number;
  botHosted?: boolean;
  humansOnly?: boolean;
  rematchOf?: unknown;
}

/** Create bot-hosted matches only when no joinable human match exists. */
export function botHostedToCreate(games: WaitingGameInfo[]): number {
  const joinableHuman = games.some(g =>
    g.status === "waiting" && !g.botHosted && g.humans > 0 &&
    g.humans + g.bots < g.maxPlayers);
  if (joinableHuman) return 0;
  const existing = games.filter(g => g.status === "waiting" && g.botHosted && g.humans + g.bots < g.maxPlayers).length;
  return Math.max(0, BOT_HOSTED_TARGET - existing);
}

/**
 * How many bots may join a human-hosted waiting game right now.
 * Grace period first, never take the last slot, bots <= humans,
 * never humans-only / rematch / bot-hosted games.
 */
export function botsToJoinHumanGame(g: WaitingGameInfo, now = Date.now()): number {
  if (g.status !== "waiting" || g.botHosted || g.humansOnly || g.rematchOf) return 0;
  if (now - new Date(g.createdAt).getTime() < BOT_GRACE_MS) return 0;
  const open = g.maxPlayers - g.humans - g.bots;
  // Keep at least one slot for a human; cap bots at human count.
  return Math.max(0, Math.min(open - 1, g.humans - g.bots));
}

export function isStaleBotHosted(g: WaitingGameInfo, now = Date.now()): boolean {
  // Any waiting match left with bots and no human (bot-hosted starter,
  // or the human host left/deleted) is stale after the window.
  return g.status === "waiting" && g.humans === 0 && g.bots > 0 &&
    now - new Date(g.createdAt).getTime() > BOT_STALE_MS;
}

/** Active match with bots but no human left can never progress usefully. */
export function isOrphanedActiveBotGame(g: WaitingGameInfo): boolean {
  return g.status === "active" && g.humans === 0 && g.bots > 0;
}

/** Deterministic human-like lock delay, scaled to the turn deadline. */
export function botLockDelayMs(seed: string, turnDeadlineHours = 24): number {
  let h = 2166136261;
  for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  const frac = ((h >>> 0) % 1000) / 1000; // 0..1
  const windowMs = Math.min(turnDeadlineHours, 24) * 3600_000;
  // Lock between 2% and 40% into the window, at least 1 minute.
  return Math.max(60_000, Math.round(windowMs * (0.02 + frac * 0.38)));
}

export function parseSettings(settings: string | null | undefined): any {
  try { return JSON.parse(settings || "{}"); } catch { return {}; }
}

function botRobotState(profileIndex: number, slot: number, gridSize: number, maxPlayers: number) {
  const profile = BOT_PROFILES[profileIndex % BOT_PROFILES.length];
  const pos = getArenaStartPositions(gridSize, maxPlayers)[slot];
  return {
    profile,
    state: {
      id: `bot-${profile.name.toLowerCase()}`,
      team: Team.PLAYER,
      role: `PLAYER_${slot + 1}`,
      name: profile.name,
      position: pos,
      facing: getFacingTowardCenter(pos, gridSize),
      maxHp: 100, currentHp: 100, coins: 0,
      color: profile.color,
      skipCommandFlag: false,
      isBot: true,
      botPersonality: profile.personality,
      robotShape: profile.robotShape,
      patternPreset: profile.patternPreset,
      patternBg: profile.patternBg,
      patternFg: profile.patternFg,
      patternScale: profile.patternScale,
    },
  };
}

/**
 * Insert a bot player into a waiting game at the next free slot.
 * Returns the inserted robotState JSON (so callers tracking players
 * locally keep name/slot accounting exact), or null when no bot was
 * added. `maxBots` caps total bots (auto-join keeps bots <= humans);
 * host add/fill passes no cap.
 */
export async function addBotToGame(
  db: any, game: any, players: any[], opts: { maxBots?: number } = {},
): Promise<string | null> {
  const settings = parseSettings(game.settings);
  const maxPlayers = settings.maxPlayers || GAME_DEFAULTS.maxPlayers;
  if (players.length >= maxPlayers) return null;
  if (opts.maxBots !== undefined &&
      players.filter(p => !p.userId).length >= opts.maxBots) return null;
  const usedNames = new Set(players.map(p => { try { return JSON.parse(p.robotState).name; } catch { return ""; } }));
  const idx = BOT_PROFILES.findIndex(b => !usedNames.has(b.name));
  if (idx === -1) return null;
  const slot = players.length;
  const { state } = botRobotState(idx, slot, settings.gridSize || GAME_DEFAULTS.gridSize, maxPlayers);
  const robotState = JSON.stringify(state);
  await db.insert(schema.gamePlayers).values({
    gameId: game.gameId, userId: null, team: `PLAYER_${slot + 1}`,
    robotState,
  });
  return robotState;
}

async function createBotHostedGame(db: any, maxPlayers: number, seed: number) {
  const gridSize = GAME_DEFAULTS.gridSize;
  const { walls, coins, hazards } = generateBoardElements(false, gridSize, [...GAME_DEFAULTS.enabledHazards]);
  const settings = {
    gridSize, walls, coins, hazards, isTest: false,
    coinsToWin: GAME_DEFAULTS.coinsToWin, maxPlayers,
    enabledHazards: [...GAME_DEFAULTS.enabledHazards],
    turnSequencing: "INTERLEAVED",
    turnDeadlineHours: GAME_DEFAULTS.turnDeadlineHours,
    specialMoves: [...GAME_DEFAULTS.specialMoves],
    botHosted: true, fillWithBots: true,
  };
  let game: any;
  for (let attempts = 0; attempts < 20 && !game; attempts++) {
    try {
      const rows = await db.insert(schema.games).values({
        status: "waiting", publicId: generatePublicId(), currentTurn: 1,
        settings: JSON.stringify(settings),
        name: generateGameName() + (attempts > 5 ? ` ${attempts}` : ""),
      }).returning();
      game = rows[0];
    } catch (e: any) {
      if (!(e.message?.includes("unique constraint") || e.code === "23505")) throw e;
    }
  }
  if (!game) return;
  // Host bot in slot 1; a 4P starter also seats a second bot so a
  // joining human sees a real match forming. Remaining slots stay
  // open for humans (fill happens at start, see start-game).
  const bots = maxPlayers >= 4 ? 2 : 1;
  const players: any[] = [];
  for (let i = 0; i < bots; i++) {
    const { state } = botRobotState(seed + i, i, gridSize, maxPlayers);
    await db.insert(schema.gamePlayers).values({
      gameId: game.gameId, userId: null, team: `PLAYER_${i + 1}`,
      robotState: JSON.stringify(state),
    });
    players.push({ robotState: JSON.stringify(state) });
  }
}

/**
 * Opportunistic tick, called on lobby reads when the flag is on.
 * Cancels stale bot-hosted games, seats bots in grace-expired
 * human games, and maintains bot-hosted starters. Best-effort:
 * callers must not fail the lobby if this throws.
 */
export async function ensureMultiplayerBots(db: any, now = Date.now()): Promise<void> {
  if (!mpBotsEnabled()) return;
  const waiting = await db.select().from(schema.games).where(and(
    eq(schema.games.status, "waiting"), eq(schema.games.isSingleplayer, false)));
  // Cancel active matches orphaned with bots only (e.g. the sole
  // human deleted their account mid-match).
  const active = await db.select().from(schema.games).where(and(
    eq(schema.games.status, "active"), eq(schema.games.isSingleplayer, false)));
  if (active.length) {
    const activePlayers = await db.select().from(schema.gamePlayers)
      .where(inArray(schema.gamePlayers.gameId, active.map((g: any) => g.gameId)));
    for (const game of active) {
      const players = activePlayers.filter((p: any) => p.gameId === game.gameId);
      const info: WaitingGameInfo = {
        status: game.status, createdAt: game.createdAt,
        maxPlayers: parseSettings(game.settings).maxPlayers || GAME_DEFAULTS.maxPlayers,
        humans: players.filter((p: any) => p.userId).length,
        bots: players.filter((p: any) => !p.userId).length,
      };
      if (isOrphanedActiveBotGame(info)) {
        await db.update(schema.games).set({ status: "cancelled", updatedAt: new Date() })
          .where(eq(schema.games.gameId, game.gameId));
      }
    }
  }
  if (!waiting.length && botHostedToCreate([]) === 0) return;
  const ids = waiting.map((g: any) => g.gameId);
  const playerRows = ids.length
    ? await db.select().from(schema.gamePlayers).where(inArray(schema.gamePlayers.gameId, ids))
    : [];
  const infos = new Map<number, WaitingGameInfo & { game: any; players: any[] }>();
  for (const game of waiting) {
    const players = playerRows.filter((p: any) => p.gameId === game.gameId);
    const s = parseSettings(game.settings);
    infos.set(game.gameId, {
      game, players, status: game.status, createdAt: game.createdAt,
      maxPlayers: s.maxPlayers || GAME_DEFAULTS.maxPlayers,
      humans: players.filter((p: any) => p.userId).length,
      bots: players.filter((p: any) => !p.userId).length,
      botHosted: !!s.botHosted, humansOnly: !!s.humansOnly, rematchOf: s.rematchOf,
    });
  }
  for (const info of infos.values()) {
    if (isStaleBotHosted(info, now)) {
      await db.update(schema.games).set({ status: "cancelled", updatedAt: new Date() })
        .where(eq(schema.games.gameId, info.game.gameId));
      infos.delete(info.game.gameId);
    }
  }
  for (const info of infos.values()) {
    let toAdd = botsToJoinHumanGame(info, now);
    const players = [...info.players];
    while (toAdd-- > 0) {
      // Re-check bots <= humans on every insert, and track the real
      // inserted state so the next bot gets a distinct name/slot.
      const inserted = await addBotToGame(db, info.game, players, { maxBots: info.humans });
      if (!inserted) break;
      players.push({ userId: null, robotState: inserted });
    }
  }
  const toCreate = botHostedToCreate([...infos.values()]);
  const sizes = [2, 4];
  for (let i = 0; i < toCreate; i++) {
    await createBotHostedGame(db, sizes[i % sizes.length], Math.floor(now / 3600_000) + i * 3);
  }
}
