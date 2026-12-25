import * as schema from "../../../db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { generateBoardElements, getArenaStartPositions, getFacingTowardCenter } from "../../../src/game/boardGenerator";
import { GAME_DEFAULTS } from "../../../src/game/defaults";
import { BOT_PROFILES } from "../../../src/game/bots";
import { generateGameName } from "./nameGenerator";
import { generatePublicId } from "./publicId";
import { dispatchForNotifications } from "./webhookDispatch";
import { sendPushToUsers } from "./push";
import { Team } from "../../../src/types";
import { cleanHand, dealHand, normalizeCardHandSize, normalizeEnabledCards, refillHand, resolveEnabledCards } from "../../../src/game/cards";
import {
  ensureGameEnvironmentColumn,
  gameEnvironmentOf,
  isInEnvironment,
} from "./gameEnvironment";

/** Multiplayer bots are opt-in per environment. Default OFF everywhere. */
export const mpBotsEnabled = (env: Record<string, string | undefined> = process.env) =>
  env.MP_BOTS_ENABLED === "true";

export const BOT_HOSTED_TARGET = 2;
export const BOT_GRACE_MS = 10 * 60 * 1000;
export const BOT_STALE_MS = 60 * 60 * 1000;
/** Bot-hosted match auto-starts this long after the first human joins. */
export const BOT_AUTOSTART_MS = 30 * 60 * 1000;

export interface WaitingGameInfo {
  status: string;
  createdAt: Date | string;
  maxPlayers: number;
  humans: number;
  bots: number;
  botHosted?: boolean;
  humansOnly?: boolean;
  rematchOf?: unknown;
  challengeId?: unknown;
  firstHumanJoinedAt?: Date | string | null;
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
 * never humans-only / play-again / bot-hosted games.
 */
export function botsToJoinHumanGame(g: WaitingGameInfo, now = Date.now()): number {
  if (g.status !== "waiting" || g.botHosted || g.humansOnly || g.rematchOf || g.challengeId) return 0;
  if (now - new Date(g.createdAt).getTime() < BOT_GRACE_MS) return 0;
  const open = g.maxPlayers - g.humans - g.bots;
  // Keep at least one slot for a human; cap bots at human count.
  return Math.max(0, Math.min(open - 1, g.humans - g.bots));
}

export function isStaleBotHosted(g: WaitingGameInfo, now = Date.now()): boolean {
  // Any waiting game left with bots and no human (bot-hosted starter,
  // or the human host left/deleted) is stale after the window.
  return g.status === "waiting" && g.humans === 0 && g.bots > 0 &&
    now - new Date(g.createdAt).getTime() > BOT_STALE_MS;
}

/**
 * Bot-hosted waiting game auto-starts when full, or BOT_AUTOSTART_MS
 * after the first human joined (later joins do not reset the timer).
 * A match with no human never auto-starts: it is lobby inventory and
 * is stale-cancelled instead. Manual start sooner still works.
 */
export function shouldAutoStartBotHosted(g: WaitingGameInfo, now = Date.now()): boolean {
  if (g.status !== "waiting" || !g.botHosted || g.humansOnly || g.rematchOf) return false;
  if (g.humans === 0 || g.humans + g.bots < 2) return false;
  if (g.humans + g.bots >= g.maxPlayers) return true;
  if (!g.firstHumanJoinedAt) return false;
  return now - new Date(g.firstHumanJoinedAt).getTime() >= BOT_AUTOSTART_MS;
}

/**
 * Waiting match filled entirely with bots is unjoinable and useless;
 * cancel it quietly. An open bot-only starter (slots free) is lobby
 * inventory and keeps the stale window instead, so replenishment
 * does not churn create/cancel.
 */
export function shouldCancelBotOnlyWaiting(g: WaitingGameInfo): boolean {
  return g.status === "waiting" && g.humans === 0 && g.bots > 0 &&
    g.bots >= g.maxPlayers;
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

function botRobotState(profileIndex: number, slot: number, gridSize: number, maxPlayers: number, cardHandSize = 0, enabledCards?: unknown) {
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
      cardHand: dealHand(cardHandSize, Math.random, enabledCards),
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
  const { state } = botRobotState(idx, slot, settings.gridSize || GAME_DEFAULTS.gridSize, maxPlayers, normalizeCardHandSize(settings.cardHandSize), resolveEnabledCards(settings.enabledCards, settings.specialMoves));
  const robotState = JSON.stringify(state);
  await db.insert(schema.gamePlayers).values({
    gameId: game.gameId, userId: null, team: `PLAYER_${slot + 1}`,
    robotState,
  });
  return robotState;
}

export type StartWaitingResult =
  | { started: true; startingPlayers: any[] }
  | { started: false; reason: "already_started" | "not_enough_players" | "rematch_optins" };

/**
 * Shared waiting -> active transition for manual start (start-game)
 * and bot-host auto-start (tick). Claims the transition with a
 * conditional update first, so concurrent manual/auto starts are
 * idempotent: only the winner fills bots, kicks play-again non-opt-ins,
 * and notifies. `actorUserId` (manual starter) is excluded from push.
 */
export async function startWaitingGame(
  db: any, game: any, players: any[], opts: { actorUserId?: string } = {},
): Promise<StartWaitingResult> {
  const settings = parseSettings(game.settings);
  // Play again lobbies: only opted-in players play; at least 2 must be
  // in. Bots stay when at least one human opted in.
  let startingPlayers = players;
  if (settings.rematchOf) {
    const optIns: string[] = settings.rematchOptIns || [];
    startingPlayers = players.filter((p: any) =>
      (p.userId && optIns.includes(p.userId)) || (!p.userId && optIns.length > 0));
    if (startingPlayers.length < 2) return { started: false, reason: "rematch_optins" };
  } else if (players.length < 2 &&
      !(mpBotsEnabled() && (settings.fillWithBots || settings.botHosted))) {
    return { started: false, reason: "not_enough_players" };
  }

  const claimed = await db.update(schema.games)
    .set({ status: "active", lastTurnAt: new Date() })
    .where(and(eq(schema.games.gameId, game.gameId), eq(schema.games.status, "waiting")))
    .returning();
  if (!claimed.length) return { started: false, reason: "already_started" };

  if (settings.rematchOf) {
    const startingIds = new Set(startingPlayers.map((p: any) => p.id));
    for (const p of players.filter((p: any) => !startingIds.has(p.id))) {
      await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.id, p.id));
    }
  } else if (mpBotsEnabled() && (settings.fillWithBots || settings.botHosted)) {
    // Fill remaining slots with clearly-labeled bots when the game
    // was advertised that way (bot-hosted or host chose fill).
    const maxPlayers = settings.maxPlayers || GAME_DEFAULTS.maxPlayers;
    let current = [...players];
    while (current.length < maxPlayers) {
      const inserted = await addBotToGame(db, game, current);
      if (!inserted) break;
      current.push({ userId: null, robotState: inserted });
    }
    startingPlayers = current;
  }
  if (startingPlayers.length < 2) {
    // Claimed but unplayable (e.g. bot fill unavailable): cancel
    // quietly rather than strand an active 1-player match.
    await db.update(schema.games).set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(schema.games.gameId, game.gameId));
    return { started: false, reason: "not_enough_players" };
  }

  // Deal/refill card hands at start for any seat created
  // without one (older seat paths, hand-size changes). Seats dealt
  // at creation keep their queue; nobody sees anyone else's.
  const cardHandSize = normalizeCardHandSize(settings.cardHandSize);
  if (cardHandSize > 0) {
    for (const p of startingPlayers) {
      if (!p.id) continue;
      try {
        const state = JSON.parse(p.robotState);
        if (cleanHand(state.cardHand, resolveEnabledCards(settings.enabledCards, settings.specialMoves)).length < cardHandSize) {
          state.cardHand = refillHand(state.cardHand, cardHandSize, Math.random, resolveEnabledCards(settings.enabledCards, settings.specialMoves));
          p.robotState = JSON.stringify(state);
          await db.update(schema.gamePlayers)
            .set({ robotState: p.robotState })
            .where(eq(schema.gamePlayers.id, p.id));
        }
      } catch { /* malformed seat state: execution refills */ }
    }
  }

  const notificationValues = startingPlayers
    .filter((p: any) => p.userId !== null && p.userId !== undefined)
    .map((p: any) => ({
      userId: p.userId,
      type: "game_start",
      title: "Mission Initialized",
      message: `Game #${game.gameId} has started! Deploy your logic.`,
      payload: JSON.stringify({ gameId: game.gameId, environment: gameEnvironmentOf(game) }),
    }));
  if (notificationValues.length > 0) {
    await db.insert(schema.notifications).values(notificationValues);
    await dispatchForNotifications(db, notificationValues);
  }
  await sendPushToUsers(
    db,
    startingPlayers.filter((p: any) => p.userId && p.userId !== opts.actorUserId).map((p: any) => p.userId),
    "game_start",
    {
      title: "Mission initialized",
      body: `${game.name || `Game #${game.gameId}`} has started. Deploy your logic.`,
      url: `/game/${game.publicId || game.gameId}`,
      tag: `game-start-${game.gameId}`,
      environment: gameEnvironmentOf(game),
    },
  );
  return { started: true, startingPlayers };
}

function waitingInfo(game: any, players: any[]): WaitingGameInfo {
  const s = parseSettings(game.settings);
  const humanJoins = players.filter((p: any) => p.userId && p.joinedAt)
    .map((p: any) => new Date(p.joinedAt).getTime());
  return {
    status: game.status, createdAt: game.createdAt,
    maxPlayers: s.maxPlayers || GAME_DEFAULTS.maxPlayers,
    humans: players.filter((p: any) => p.userId).length,
    bots: players.filter((p: any) => !p.userId).length,
    botHosted: !!s.botHosted, humansOnly: !!s.humansOnly, rematchOf: s.rematchOf, challengeId: s.challengeId,
    firstHumanJoinedAt: humanJoins.length ? new Date(Math.min(...humanJoins)) : null,
  };
}

/**
 * Targeted tick for one waiting game, called from the game room
 * (get-game-state) so a human sitting in a bot-hosted room sees it
 * auto-start (full, or 30m after first human joined) and a full
 * bot-only game is quietly cancelled. Best-effort for callers.
 * Returns true when the game row changed (started or cancelled).
 */
export async function tickBotHostedGame(
  db: any, gameId: number, environment: string, now = Date.now()
): Promise<boolean> {
  if (!mpBotsEnabled()) return false;
  await ensureGameEnvironmentColumn(db);
  const game = (await db.select().from(schema.games)
    .where(eq(schema.games.gameId, gameId)).limit(1))[0];
  // Bots only tend matches from their own environment: a dev tick
  // must never start/cancel a production lobby (or vice versa).
  if (!game || !isInEnvironment(game, environment) ||
      game.status !== "waiting" || game.isSingleplayer) return false;
  const players = await db.select().from(schema.gamePlayers)
    .where(eq(schema.gamePlayers.gameId, gameId));
  const info = waitingInfo(game, players);
  if (shouldCancelBotOnlyWaiting(info) || isStaleBotHosted(info, now)) {
    await db.update(schema.games).set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(schema.games.gameId, gameId), eq(schema.games.status, "waiting")));
    return true;
  }
  if (shouldAutoStartBotHosted(info, now)) {
    const result = await startWaitingGame(db, game, players);
    return result.started;
  }
  return false;
}

async function createBotHostedGame(db: any, maxPlayers: number, seed: number, environment: string) {
  const gridSize = GAME_DEFAULTS.gridSize;
  const { walls, coins, hazards } = generateBoardElements(false, gridSize, [...GAME_DEFAULTS.enabledHazards]);
  const settings = {
    gridSize, walls, coins, hazards, isTest: false,
    coinsToWin: GAME_DEFAULTS.coinsToWin, maxPlayers,
    enabledHazards: [...GAME_DEFAULTS.enabledHazards],
    turnSequencing: "INTERLEAVED",
    turnDeadlineHours: GAME_DEFAULTS.turnDeadlineHours,
    specialMoves: [...GAME_DEFAULTS.specialMoves],
    cardHandSize: GAME_DEFAULTS.cardHandSize,
    enabledCards: [...GAME_DEFAULTS.enabledCards],
    botHosted: true, fillWithBots: true,
  };
  let game: any;
  for (let attempts = 0; attempts < 20 && !game; attempts++) {
    try {
      const rows = await db.insert(schema.games).values({
        status: "waiting", publicId: generatePublicId(), currentTurn: 1,
        environment,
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
    const { state } = botRobotState(seed + i, i, gridSize, maxPlayers, GAME_DEFAULTS.cardHandSize);
    await db.insert(schema.gamePlayers).values({
      gameId: game.gameId, userId: null, team: `PLAYER_${i + 1}`,
      robotState: JSON.stringify(state),
    });
    players.push({ robotState: JSON.stringify(state) });
  }
}

/**
 * Opportunistic tick, called on lobby reads when the flag is on.
 * Quietly cancels stale/full bot-only games, auto-starts due
 * bot-hosted games, seats bots in grace-expired human games, and
 * maintains bot-hosted starters. Best-effort: callers must not
 * fail the lobby if this throws.
 */
export async function ensureMultiplayerBots(
  db: any, environment: string, now = Date.now()
): Promise<void> {
  if (!mpBotsEnabled()) return;
  await ensureGameEnvironmentColumn(db);
  // Lobby inventory is per-environment: bot starters, grace joins,
  // stale cancels, and orphan cleanup only ever touch this
  // environment's matches, and starters are stamped with it.
  const waiting = await db.select().from(schema.games).where(and(
    eq(schema.games.status, "waiting"), eq(schema.games.isSingleplayer, false),
    eq(schema.games.environment, environment)));
  // Cancel active matches orphaned with bots only (e.g. the sole
  // human deleted their account mid-match).
  const active = await db.select().from(schema.games).where(and(
    eq(schema.games.status, "active"), eq(schema.games.isSingleplayer, false),
    eq(schema.games.environment, environment)));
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
  const ids = waiting.map((g: any) => g.gameId);
  const playerRows = ids.length
    ? await db.select().from(schema.gamePlayers).where(inArray(schema.gamePlayers.gameId, ids))
    : [];
  const infos = new Map<number, WaitingGameInfo & { game: any; players: any[] }>();
  for (const game of waiting) {
    const players = playerRows.filter((p: any) => p.gameId === game.gameId);
    infos.set(game.gameId, { game, players, ...waitingInfo(game, players) });
  }
  for (const info of infos.values()) {
    // Quiet cancels, no notifications: stale bot-only, and full
    // bot-only (unjoinable). Open starters keep the stale window.
    if (isStaleBotHosted(info, now) || shouldCancelBotOnlyWaiting(info)) {
      await db.update(schema.games).set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(schema.games.gameId, info.game.gameId), eq(schema.games.status, "waiting")));
      infos.delete(info.game.gameId);
    }
  }
  for (const info of infos.values()) {
    // Bot-host auto-start: full, or 30m after the first human joined.
    if (shouldAutoStartBotHosted(info, now)) {
      const result = await startWaitingGame(db, info.game, info.players);
      if (result.started) infos.delete(info.game.gameId);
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
    await createBotHostedGame(db, sizes[i % sizes.length], Math.floor(now / 3600_000) + i * 3, environment);
  }
}
