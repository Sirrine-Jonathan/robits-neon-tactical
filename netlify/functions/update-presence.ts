import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ message: "Method Not Allowed" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Missing token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const token = authHeader.split(" ")[1];
  let userId: string;

  try {
    const decoded = await verifyNeonToken(token);
    userId = decoded.userId;
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  let gameId: number;
  try {
    const body = JSON.parse(event.body || "{}");
    gameId = body?.gameId;
    if (!Number.isSafeInteger(gameId) || gameId <= 0) throw new Error("Invalid game ID");
  } catch {
    return { statusCode: 400, body: JSON.stringify({ message: "A positive integer game ID is required." }), headers: { "Content-Type": "application/json" } };
  }

  try {
    const db = getDbClient();
    const participants = await db.select({ id: schema.gamePlayers.id }).from(schema.gamePlayers).where(
      and(eq(schema.gamePlayers.userId, userId), eq(schema.gamePlayers.gameId, gameId))
    ).limit(1);
    if (!participants.length) {
      return { statusCode: 403, body: JSON.stringify({ message: "Game participation required." }), headers: { "Content-Type": "application/json" } };
    }
    const now = new Date();
    await db.insert(schema.presence).values({ userId, gameId, lastSeenAt: now })
      .onConflictDoUpdate({
        target: [schema.presence.userId, schema.presence.gameId],
        set: { lastSeenAt: now },
      });

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Presence updated." }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Update presence error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error" }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
