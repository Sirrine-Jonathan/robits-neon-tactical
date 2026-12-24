import type { Handler } from "@netlify/functions";
import { and, eq } from "drizzle-orm";
import * as schema from "../../db/schema";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { resolveGame } from "./utils/publicId";
import {
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

/**
 * Presence heartbeat: the game room calls this while visible so
 * turn-ready pushes can skip players already looking at the game.
 * Rework of Douglas's PR #65 on current dev.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const db = getDbClient();
  try {
    const body = JSON.parse(event.body || "{}");
    if (body.gameId == null) return json(400, { message: "gameId is required." });
    const game = await resolveGame(db, String(body.gameId));
    if (!game || !isInEnvironment(game, resolveGameEnvironment(event))) {
      return json(404, { message: "Game not found." });
    }
    const participant = (await db.select({ id: schema.gamePlayers.id })
      .from(schema.gamePlayers)
      .where(and(eq(schema.gamePlayers.userId, userId), eq(schema.gamePlayers.gameId, game.gameId)))
      .limit(1))[0];
    if (!participant) return json(403, { message: "Game participation required." });
    const now = new Date();
    await db.insert(schema.gamePresence)
      .values({ userId, gameId: game.gameId, lastSeenAt: now })
      .onConflictDoUpdate({
        target: [schema.gamePresence.userId, schema.gamePresence.gameId],
        set: { lastSeenAt: now },
      });
    return json(200, { ok: true });
  } catch (error: any) {
    // Pre-migration: presence is best-effort, never break gameplay.
    if (String(error?.message || "").includes("game_presence")) return json(200, { ok: false, pendingMigration: true });
    console.error("Update presence error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
