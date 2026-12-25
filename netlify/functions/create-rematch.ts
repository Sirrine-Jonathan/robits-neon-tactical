import type { Handler } from "@netlify/functions";
import { dispatchForNotifications } from "./utils/webhookDispatch";
import * as schema from "../../db/schema";
import { and, eq, inArray, or } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit } from "./utils/rateLimit";
import { generateGameName } from "./utils/nameGenerator";
import { generatePublicId, resolveGame, ensurePublicId } from "./utils/publicId";
import { generateBoardElements, getArenaStartPositions, getFacingTowardCenter } from "../../src/game/boardGenerator";
import { PLAYER_COLORS } from "../../src/game/constants";
import { Team } from "../../src/types";
import { normalizeSpecialMoves } from "../../src/game/specials";
import { dealHand, normalizeCardHandSize, normalizeEnabledCards, resolveEnabledCards } from "../../src/game/cards";
import { sendPushToUsers } from "./utils/push";
import {
  ensureGameEnvironmentColumn,
  gameEnvironmentOf,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";
import { fetchHiddenUserIds } from "./utils/blocks";

/**
 * Play again: creates a waiting lobby with the same settings as a
 * finished game. Every original human player gets a slot and an
 * invite; each must opt in (rematch-opt-in). The creator is host
 * (PLAYER_1) and auto-opted-in. When the host starts, players who
 * never opted in are removed (start-game.ts); at least 2 opted-in
 * players are required.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const rl = apiRateLimit(event, "create-rematch", 10, userId);
  if (rl.response) return rl.response;
  const db = getDbClient();
  const environment = resolveGameEnvironment(event);
  const locked = await lockedResponseIfLocked(db, userId);
  if (locked) return locked;
  const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
  if (rolloutBlocked) return rolloutBlocked;
  try {
    await ensureGameEnvironmentColumn(db);
    const body = JSON.parse(event.body || "{}");
    // Accept numeric id or unguessable publicId (share-link routes).
    // parseInt(publicId) is NaN, which previously made REMATCH from a
    // share link silently fail to find the game.
    const original = body.gameId == null ? null : await resolveGame(db, String(body.gameId));
    const gameId = original?.gameId;
    if (!original || !isInEnvironment(original, environment)) {
      return json(404, { message: "Game not found." });
    }
    if (original.isSingleplayer) return json(400, { message: "Arcade games cannot play again." });
    if (original.status !== "completed") return json(400, { message: "Play again is available once the game is completed." });

    const originalPlayers = await db.select().from(schema.gamePlayers)
      .where(eq(schema.gamePlayers.gameId, gameId));
    const humans = originalPlayers.filter((p) => p.userId);
    if (!humans.some((p) => p.userId === userId)) {
      return json(403, { message: "Only players from the original game can start a play-again game." });
    }

    // Blocking stops new contact: no play-again lobby with anyone in
    // a block relationship with the creator.
    const hiddenIds = await fetchHiddenUserIds(db, userId);
    if (humans.some((p) => p.userId !== userId && hiddenIds.has(p.userId!))) {
      return json(403, { message: "A play-again game with these operators is not available." });
    }

    // Idempotent: a play-again lobby already open for this game is
    // returned instead of creating duplicates on double-click, and
    // clicking REMATCH again (or as the other player) opts you in.
    const candidates = await db.select().from(schema.games)
      .where(and(
        or(eq(schema.games.status, "waiting"), eq(schema.games.status, "active")),
        eq(schema.games.environment, environment)
      ));
    const existing = candidates.find((g: any) => {
      try { return JSON.parse(g.settings || "{}").rematchOf === gameId; } catch { return false; }
    });
    if (existing) {
      const settings = JSON.parse(existing.settings || "{}");
      const optIns: string[] = settings.rematchOptIns || [];
      if (existing.status === "waiting" && !optIns.includes(userId)) {
        settings.rematchOptIns = [...optIns, userId];
        await db.update(schema.games)
          .set({ settings: JSON.stringify(settings), updatedAt: new Date() })
          .where(eq(schema.games.gameId, existing.gameId));
      }
      return json(200, {
        gameId: existing.gameId,
        publicId: await ensurePublicId(db, existing),
        rematchOf: gameId,
        existing: true,
      });
    }

    const old = JSON.parse(original.settings || "{}");
    const gridSize = old.gridSize || 12;
    const maxPlayers = old.maxPlayers || 4;
    const { walls, coins, hazards } = generateBoardElements(false, gridSize, old.enabledHazards);
    const settings = {
      gridSize, walls, coins, hazards,
      coinsToWin: old.coinsToWin, maxPlayers,
      enabledHazards: old.enabledHazards,
      turnSequencing: "INTERLEAVED",
      turnDeadlineHours: old.turnDeadlineHours,
      specialMoves: normalizeSpecialMoves(old.specialMoves),
      cardHandSize: normalizeCardHandSize(old.cardHandSize),
      enabledCards: resolveEnabledCards(old.enabledCards, old.specialMoves),
      rematchOf: gameId,
      rematchOptIns: [userId],
    };

    let newGameId: number | null = null;
    let newPublicId: string | null = null;
    for (let attempt = 0; attempt < 20 && !newGameId; attempt++) {
      try {
        newPublicId = generatePublicId();
        const inserted = await db.insert(schema.games).values({
          status: "waiting", publicId: newPublicId, currentTurn: 1,
          environment,
          settings: JSON.stringify(settings),
          name: generateGameName() + (attempt > 5 ? ` ${attempt}` : ""),
        }).returning({ gameId: schema.games.gameId });
        newGameId = inserted[0].gameId;
      } catch (e: any) {
        if (!(e.message?.includes("unique constraint") || e.code === "23505")) throw e;
      }
    }
    if (!newGameId) return json(500, { message: "Could not create a play-again game." });

    // Creator first (host), then the rest in original order.
    const ordered = [...humans].sort((a, b) =>
      (a.userId === userId ? -1 : 0) - (b.userId === userId ? -1 : 0));
    const userRows = await db.select().from(schema.users)
      .where(inArray(schema.users.userId, ordered.map((p) => p.userId!)));
    const nameById = new Map(userRows.map((u) => [u.userId, u.username]));
    const starts = getArenaStartPositions(gridSize, Math.max(ordered.length, 2));
    const colors = PLAYER_COLORS.map((c) => c.name);
    await db.insert(schema.gamePlayers).values(ordered.map((p, i) => ({
      gameId: newGameId!,
      userId: p.userId,
      team: `PLAYER_${i + 1}`,
      robotState: JSON.stringify({
        id: "TEMP_ID", team: Team.PLAYER,
        name: nameById.get(p.userId!) || "Operator",
        position: starts[i], facing: getFacingTowardCenter(starts[i], gridSize),
        maxHp: 100, currentHp: 100, coins: 0,
        color: colors[i % colors.length], skipCommandFlag: false,
        cardHand: dealHand(normalizeCardHandSize(old.cardHandSize), Math.random, old.enabledCards),
      }),
    })));

    const hostName = nameById.get(userId) || "An operator";
    const notifications = ordered.filter((p) => p.userId !== userId).map((p) => ({
      userId: p.userId!, type: "rematch_invite", title: "Play again?",
      message: `${hostName} wants to play ${original.name || `Game #${gameId}`} again. Opt in to play.`,
      payload: JSON.stringify({ gameId: newGameId, rematchOf: gameId, environment }),
    }));
    if (notifications.length) { await db.insert(schema.notifications).values(notifications); await dispatchForNotifications(db, notifications); }
    await sendPushToUsers(db, notifications.map((n) => n.userId), "invite", {
      title: "Play again?",
      body: `${hostName} wants to play ${original.name || `Game #${gameId}`} again. Opt in to play.`,
      url: `/game/${newGameId}`,
      tag: `rematch-invite-${newGameId}`,
      environment,
    });

    return json(201, { gameId: newGameId, publicId: newPublicId, rematchOf: gameId }, rl.headers);
  } catch (error: any) {
    console.error("Create play again error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
