import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { apiRateLimit } from "./utils/rateLimit";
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
    assertTokenScope(decoded as any, "leave-game", event.httpMethod || "GET");
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const rl = apiRateLimit(event, "leave-game", 20, userId);
  if (rl.response) return rl.response;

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

    const game = (
      await db
        .select()
        .from(schema.games)
        .where(eq(schema.games.gameId, gameId))
        .limit(1)
    )[0];
    if (!game || !isInEnvironment(game, environment)) {
      return gameNotInEnvironmentResponse(rl.headers);
    }
    if (game.status !== "waiting") {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: `Cannot leave a game that is not in 'waiting' status.`,
        }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const player = (await db.select().from(schema.gamePlayers).where(and(
        eq(schema.gamePlayers.gameId, gameId),
        eq(schema.gamePlayers.userId, userId)
    )).limit(1))[0];

    if (!player) {
        return {
            statusCode: 400,
            body: JSON.stringify({ message: "You are not in this game." }),
            headers: { "Content-Type": "application/json" },
        };
    }

    if (player.team === 'PLAYER_1') {
        return {
            statusCode: 400,
            body: JSON.stringify({ message: "Host cannot leave the game. Please terminate the game instead." }),
            headers: { "Content-Type": "application/json" },
        };
    }

    await db.delete(schema.gamePlayers).where(and(
        eq(schema.gamePlayers.gameId, gameId),
        eq(schema.gamePlayers.userId, userId)
    ));

    // Last human leaving a bot-hosted waiting match: cancel it
    // quietly (no notifications) instead of leaving bots alone in
    // the lobby until the stale window.
    let settings: any = {};
    try { settings = JSON.parse(game.settings || "{}"); } catch { settings = {}; }
    if (settings.botHosted) {
        const remaining = await db.select().from(schema.gamePlayers)
            .where(eq(schema.gamePlayers.gameId, gameId));
        if (remaining.length > 0 && remaining.every((p: any) => !p.userId)) {
            await db.update(schema.games)
                .set({ status: "cancelled", updatedAt: new Date() })
                .where(and(eq(schema.games.gameId, gameId), eq(schema.games.status, "waiting")));
        }
    }

    console.log(`[LEAVE GAME] User ${userId} left Match ${gameId}.`);

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: `Successfully left game ${gameId}.`,
        gameId,
      }),
      headers: { "Content-Type": "application/json", ...rl.headers },
    };
  } catch (error: any) {
    console.error("Leave game error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error leaving game.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
