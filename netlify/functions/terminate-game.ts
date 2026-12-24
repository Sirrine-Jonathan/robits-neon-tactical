import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";
import {
  ensureGameEnvironmentColumn,
  gameNotInEnvironmentResponse,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      body: JSON.stringify({ message: "Method Not Allowed" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // 1. Authentication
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
    await ensureGameEnvironmentColumn(db);
    const environment = resolveGameEnvironment(event);
    const { gameId } = JSON.parse(event.body || "{}");

    if (!gameId) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Game ID is required." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // 2. Fetch game and check if user is host (PLAYER_1)
    const game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
    if (!game || !isInEnvironment(game, environment)) {
        return gameNotInEnvironmentResponse();
    }

    if (game.status !== "waiting") {
        return { statusCode: 400, body: JSON.stringify({ message: "Only games in 'waiting' status can be terminated." }) };
    }

    const players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
    const host = players.find(p => p.team === "PLAYER_1" && p.userId === userId);

    if (!host) {
        return { statusCode: 403, body: JSON.stringify({ message: "Forbidden. Only the host can terminate the game." }) };
    }

    // 3. Update game status to cancelled
    await db.update(schema.games).set({ 
        status: "cancelled",
        updatedAt: new Date()
    }).where(eq(schema.games.gameId, gameId));

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Game terminated successfully.", gameId }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Terminate game error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error terminating game.", error: error.message }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
