import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";

/** Opt in to a rematch lobby you were invited to. */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const db = getDbClient();
  try {
    const { gameId } = JSON.parse(event.body || "{}");
    const game = (await db.select().from(schema.games)
      .where(eq(schema.games.gameId, gameId)).limit(1))[0];
    if (!game) return json(404, { message: "Game not found." });
    if (game.status !== "waiting") return json(400, { message: "This rematch already started." });
    const settings = JSON.parse(game.settings || "{}");
    if (!settings.rematchOf) return json(400, { message: "Not a rematch lobby." });
    const player = (await db.select().from(schema.gamePlayers).where(and(
      eq(schema.gamePlayers.gameId, gameId),
      eq(schema.gamePlayers.userId, userId)
    )).limit(1))[0];
    if (!player) return json(403, { message: "You were not in the original game." });
    const optIns: string[] = settings.rematchOptIns || [];
    if (!optIns.includes(userId)) {
      settings.rematchOptIns = [...optIns, userId];
      await db.update(schema.games)
        .set({ settings: JSON.stringify(settings) })
        .where(eq(schema.games.gameId, gameId));
    }
    return json(200, { optedIn: true, optIns: settings.rematchOptIns });
  } catch (error: any) {
    console.error("Rematch opt-in error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
