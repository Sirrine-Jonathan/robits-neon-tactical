import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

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
    const arcadeGameId = parseInt(userId.replace(/\D/g, '').substring(0, 8)) * -1; // Construct unique-ish ID from UUID digits

    // 1. Wipe everything related to this specific arcade ID
    await db.delete(schema.turnResults).where(eq(schema.turnResults.gameId, arcadeGameId));
    await db.delete(schema.gameMoves).where(eq(schema.gameMoves.gameId, arcadeGameId));
    await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, arcadeGameId));
    await db.delete(schema.games).where(eq(schema.games.gameId, arcadeGameId));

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
