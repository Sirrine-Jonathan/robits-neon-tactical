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

  try {
    const db = getDbClient();
    const { gameId } = JSON.parse(event.body || "{}");

    if (!gameId) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Game ID is required." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // Upsert presence
    const now = new Date();
    
    // Check if entry exists
    const existing = await db.select().from(schema.presence).where(
        and(eq(schema.presence.userId, userId), eq(schema.presence.gameId, gameId))
    ).limit(1);

    if (existing.length > 0) {
        await db.update(schema.presence)
            .set({ lastSeenAt: now })
            .where(eq(schema.presence.id, existing[0].id));
    } else {
        await db.insert(schema.presence).values({
            userId,
            gameId,
            lastSeenAt: now
        });
    }

    // Cleanup old presence (e.g., older than 5 minutes)
    // This is optional but good for DB health
    // const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000);
    // await db.delete(schema.presence).where(lt(schema.presence.lastSeenAt, fiveMinutesAgo));

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Presence updated." }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Update presence error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error", error: error.message }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
