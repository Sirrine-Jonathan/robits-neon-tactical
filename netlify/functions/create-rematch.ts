import type { Handler } from "@netlify/functions";
import { dispatchForNotifications } from "./utils/webhookDispatch";
import * as schema from "../../db/schema";
import { eq, inArray } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit } from "./utils/rateLimit";
import { generateGameName } from "./utils/nameGenerator";
import { generatePublicId } from "./utils/publicId";
import { generateBoardElements, getArenaStartPositions, getFacingTowardCenter } from "../../src/game/boardGenerator";
import { PLAYER_COLORS } from "../../src/game/constants";
import { Team } from "../../src/types";
import { normalizeSpecialMoves } from "../../src/game/specials";
import { sendPushToUsers } from "./utils/push";

/**
 * Rematch: creates a waiting lobby with the same settings as a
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
  try {
    const { gameId } = JSON.parse(event.body || "{}");
    const original = (await db.select().from(schema.games)
      .where(eq(schema.games.gameId, gameId)).limit(1))[0];
    if (!original) return json(404, { message: "Game not found." });
    if (original.isSingleplayer) return json(400, { message: "Arcade games cannot rematch." });
    if (original.status !== "completed") return json(400, { message: "Rematch is available once the game is completed." });

    const originalPlayers = await db.select().from(schema.gamePlayers)
      .where(eq(schema.gamePlayers.gameId, gameId));
    const humans = originalPlayers.filter((p) => p.userId);
    if (!humans.some((p) => p.userId === userId)) {
      return json(403, { message: "Only players from the original game can start a rematch." });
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
      rematchOf: gameId,
      rematchOptIns: [userId],
    };

    let newGameId: number | null = null;
    for (let attempt = 0; attempt < 20 && !newGameId; attempt++) {
      try {
        const inserted = await db.insert(schema.games).values({
          status: "waiting", publicId: generatePublicId(), currentTurn: 1,
          settings: JSON.stringify(settings),
          name: generateGameName() + (attempt > 5 ? ` ${attempt}` : ""),
        }).returning({ gameId: schema.games.gameId });
        newGameId = inserted[0].gameId;
      } catch (e: any) {
        if (!(e.message?.includes("unique constraint") || e.code === "23505")) throw e;
      }
    }
    if (!newGameId) return json(500, { message: "Could not create rematch." });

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
      }),
    })));

    const hostName = nameById.get(userId) || "An operator";
    const notifications = ordered.filter((p) => p.userId !== userId).map((p) => ({
      userId: p.userId!, type: "rematch_invite", title: "Rematch?",
      message: `${hostName} wants a rematch of ${original.name || `Game #${gameId}`}. Opt in to play.`,
      payload: JSON.stringify({ gameId: newGameId, rematchOf: gameId }),
    }));
    if (notifications.length) { await db.insert(schema.notifications).values(notifications); await dispatchForNotifications(db, notifications); }
    await sendPushToUsers(db, notifications.map((n) => n.userId), "invite", {
      title: "Rematch?",
      body: `${hostName} wants a rematch of ${original.name || `Game #${gameId}`}. Opt in to play.`,
      url: `/game/${newGameId}`,
      tag: `rematch-invite-${newGameId}`,
    });

    return json(201, { gameId: newGameId, rematchOf: gameId }, rl.headers);
  } catch (error: any) {
    console.error("Create rematch error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
