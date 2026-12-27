import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and, like } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";
import { resolveGame, ensurePublicId } from "./utils/publicId";
import { normalizeSpecialMoves } from "../../src/game/specials";
import { cleanHand, normalizeCardHandSize, normalizeEnabledCards, resolveEnabledCards } from "../../src/game/cards";
import {
  gameNotInEnvironmentResponse,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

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
  if (!gameIdParam) {
    return { statusCode: 400, body: "Invalid Game ID" };
  }

  try {
    const db = getDbClient();
    const game = await resolveGame(db, gameIdParam);
    if (!game || !isInEnvironment(game, resolveGameEnvironment(event))) {
      return gameNotInEnvironmentResponse();
    }
    const gameId = game.gameId;
    let settings: any = {};
    try { settings = JSON.parse(game.settings || "{}"); } catch { settings = {}; }

    const players = await db.select({
        id: schema.gamePlayers.id,
        userId: schema.gamePlayers.userId,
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
            color: state.color || "gray",
            isBot: !p.userId,
            isHost: p.team === "PLAYER_1",
            cardCount: cleanHand(state.cardHand).length
        };
    });

    const invites = await db.select({
        username: schema.users.username,
        userId: schema.notifications.userId,
      })
      .from(schema.notifications)
      .leftJoin(schema.users, eq(schema.notifications.userId, schema.users.userId))
      .where(and(
        eq(schema.notifications.type, "invite"),
        like(schema.notifications.payload, `%"gameId":${gameId}%`)
      ));
    const joinedUserIds = new Set(players.map((p: any) => p.userId).filter(Boolean));
    const outstandingInvites = invites
      .filter((i: any) => i.username && !joinedUserIds.has(i.userId))
      .map((i: any) => i.username);

    return {
      statusCode: 200,
      body: JSON.stringify({
        gameId: game.gameId,
        publicId: await ensurePublicId(db, game),
        name: game.name,
        status: game.status,
        players: playerList,
        outstandingInvites,
        isSingleplayer: game.isSingleplayer,
        specialMoves: normalizeSpecialMoves(settings.specialMoves),
        cardHandSize: normalizeCardHandSize(settings.cardHandSize),
        enabledCards: resolveEnabledCards(settings.enabledCards, settings.specialMoves),
        enabledHazards: settings.enabledHazards ?? null,
        gridSize: settings.gridSize ?? null,
        coinsToWin: settings.coinsToWin ?? null,
        maxPlayers: settings.maxPlayers ?? null,
      }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    return { statusCode: 500, body: error.message };
  }
};
