import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, count, or, and, lt, inArray } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

import { MAX_PLAYERS } from "../../constants";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return {
      statusCode: 405,
      body: JSON.stringify({ message: "Method Not Allowed" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // 1. Authentication
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    console.warn("Authentication failed: Missing or malformed Authorization header.", {
      hasHeader: !!authHeader,
      headerValue: authHeader ? "present" : "missing"
    });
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
  } catch (error: any) {
    console.warn("Authentication failed: Invalid token.", {
      error: error.message,
      tokenPreview: token ? `${token.substring(0, 10)}...` : "none"
    });
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const db = getDbClient();

    // 1.5 Auto-terminate games older than 3 days
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    await db.update(schema.games)
      .set({ status: 'cancelled' })
      .where(and(
        eq(schema.games.status, 'waiting'),
        lt(schema.games.createdAt, threeDaysAgo)
      ));

    // 1.5.5 Mark active games as abandoned if lastTurnAt > 3 days
    await db.update(schema.games)
      .set({ status: 'abandoned', updatedAt: new Date() })
      .where(and(
        eq(schema.games.status, 'active'),
        lt(schema.games.lastTurnAt, threeDaysAgo)
      ));

    // 1.6 Delete cancelled or abandoned games older than 1 day
    const oneDayAgo = new Date();
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);

    const staleGames = await db.select({ gameId: schema.games.gameId })
      .from(schema.games)
      .where(and(
        or(eq(schema.games.status, 'cancelled'), eq(schema.games.status, 'abandoned')),
        lt(schema.games.updatedAt, oneDayAgo)
      ));

    if (staleGames.length > 0) {
      const staleGameIds = staleGames.map(g => g.gameId);
      
      // Delete dependent records first
      await db.delete(schema.gameMoves).where(inArray(schema.gameMoves.gameId, staleGameIds));
      await db.delete(schema.gamePlayers).where(inArray(schema.gamePlayers.gameId, staleGameIds));
      await db.delete(schema.games).where(inArray(schema.games.gameId, staleGameIds));
    }

    // 2. Query for waiting games and player counts
    const gamesWithPlayers = await db
      .select({
        gameId: schema.games.gameId,
        name: schema.games.name,
        status: schema.games.status,
        currentTurn: schema.games.currentTurn,
        createdAt: schema.games.createdAt,
        lastTurnAt: schema.games.lastTurnAt,
        settings: schema.games.settings,
        playersCount: count(schema.gamePlayers.id),
        hostName: schema.users.username,
      })
      .from(schema.games)
      .leftJoin(schema.gamePlayers, eq(schema.games.gameId, schema.gamePlayers.gameId))
      .leftJoin(schema.users, eq(schema.games.ownerId, schema.users.userId))
      .where(and(
        or(eq(schema.games.status, 'waiting'), eq(schema.games.status, 'active')),
        eq(schema.games.isSingleplayer, false)
      ))
      .groupBy(
        schema.games.gameId, 
        schema.games.name, 
        schema.games.status, 
        schema.games.currentTurn, 
        schema.games.createdAt, 
        schema.games.lastTurnAt,
        schema.games.settings,
        schema.users.username
      );

    // 3. Get games where current user is a participant
    const userGames = await db
        .select({ gameId: schema.gamePlayers.gameId })
        .from(schema.gamePlayers)
        .where(eq(schema.gamePlayers.userId, userId));
    
    const userGameIds = new Set(userGames.map(g => g.gameId));

    const availableGames = gamesWithPlayers.filter(game => {
        let maxPlayers = MAX_PLAYERS;
        try {
            const settings = JSON.parse(game.settings || "{}");
            if (settings.maxPlayers) maxPlayers = settings.maxPlayers;
        } catch(e) {}
        
        return game.status === 'waiting' && 
               game.playersCount < maxPlayers && 
               !userGameIds.has(game.gameId);
    });

    const myGames = gamesWithPlayers.filter(game => userGameIds.has(game.gameId));

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: "Games fetched successfully.",
        availableGames,
        myGames
      }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("List games error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error listing games.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
