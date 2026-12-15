import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return { statusCode: 405, body: "Method Not Allowed" };
  }

  // Auth optional? No, typically authenticated users view it.
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { statusCode: 401, body: "Unauthorized" };
  }

  const token = authHeader.split(" ")[1];
  try {
    await verifyNeonToken(token);
  } catch (error) {
    return { statusCode: 401, body: "Invalid token" };
  }

  const pathParts = event.path.split('/');
  const gameIdParam = pathParts[pathParts.length - 1]; 
  const gameId = parseInt(gameIdParam);

  if (isNaN(gameId)) {
    return { statusCode: 400, body: "Invalid Game ID" };
  }

  try {
    const db = getDbClient();
    const game = (await db.select().from(schema.games).where(eq(schema.games.gameId, gameId)).limit(1))[0];
    if (!game) {
      return { statusCode: 404, body: JSON.stringify({ message: "Game not found" }) };
    }

    const players = await db.select({
        id: schema.gamePlayers.id,
        username: schema.users.username,
        team: schema.gamePlayers.team,
        robotState: schema.gamePlayers.robotState
    })
    .from(schema.gamePlayers)
    .leftJoin(schema.users, eq(schema.gamePlayers.userId, schema.users.userId))
    .where(eq(schema.gamePlayers.gameId, gameId));

    const playerList = players.map(p => {
        const state = JSON.parse(p.robotState || "{}"); // robotState is a string
        const fallbackName = p.team.startsWith("BOT") ? p.team : `Robot ${p.id}`;
        return {
            username: p.username || state.name || fallbackName,
            color: state.color || "gray"
        };
    });

    return {
      statusCode: 200,
      body: JSON.stringify({
        gameId: game.gameId,
        name: game.name,
        status: game.status,
        players: playerList,
        isSingleplayer: game.isSingleplayer
      }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    return { statusCode: 500, body: error.message };
  }
};
