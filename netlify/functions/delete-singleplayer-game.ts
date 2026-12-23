import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";
import {
  ensureGameEnvironmentColumn,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  const authHeader = event.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { statusCode: 401, body: "Unauthorized" };
  }

  const token = authHeader.split(" ")[1];
  let userId: string;

  try {
    const decoded = await verifyNeonToken(token);
    userId = decoded.userId;
  } catch (error) {
    return { statusCode: 401, body: "Invalid token" };
  }

  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    const environment = resolveGameEnvironment(event);

    // Delete only this environment's arcade save(s) for the owner.
    // (The previous implementation targeted a synthetic negative
    // id that never matched a real row, so it deleted nothing.)
    const saves = await db.select({ gameId: schema.games.gameId })
      .from(schema.games)
      .where(and(
        eq(schema.games.ownerId, userId),
        eq(schema.games.isSingleplayer, true),
        eq(schema.games.environment, environment)
      ));
    const saveIds = saves.map((g) => g.gameId);
    if (saveIds.length > 0) {
      await db.delete(schema.turnResults).where(inArray(schema.turnResults.gameId, saveIds));
      await db.delete(schema.gameMoves).where(inArray(schema.gameMoves.gameId, saveIds));
      await db.delete(schema.gamePlayers).where(inArray(schema.gamePlayers.gameId, saveIds));
      await db.delete(schema.games).where(inArray(schema.games.gameId, saveIds));
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Arcade session deleted successfully." }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Delete arcade error:", error);
    return { statusCode: 500, body: error.message };
  }
};
