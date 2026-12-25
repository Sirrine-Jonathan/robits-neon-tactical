import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, sql } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { apiRateLimit } from "./utils/rateLimit";
import { getArenaStartPositions, getFacingTowardCenter } from "../../src/game/boardGenerator";
import { fetchHiddenUserIds } from "./utils/blocks";
import { RobotState, Team } from "../../src/types";
import { dealHand, normalizeCardHandSize, normalizeEnabledCards, resolveEnabledCards } from "../../src/game/cards";
import { GRID_SIZE, MAX_PLAYERS, PLAYER_COLORS } from "../../constants"; // Import constants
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
  let username: string;

  try {
    const decoded = await verifyNeonToken(token);
    userId = decoded.userId;
    assertTokenScope(decoded as any, "join-game", event.httpMethod || "GET");
    username = decoded.name || decoded.email?.split('@')[0] || `User_${userId.slice(0, 5)}`;
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const rl = apiRateLimit(event, "join-game", 20, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    const environment = resolveGameEnvironment(event);
    const locked = await lockedResponseIfLocked(db, userId);
    if (locked) return locked;
    const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
    if (rolloutBlocked) return rolloutBlocked;
    // Username may have changed since the JWT was issued; the users
    // table is authoritative for robotState.name.
    try {
        const me = (await db.select().from(schema.users)
            .where(eq(schema.users.userId, userId)).limit(1))[0];
        if (me?.username) username = me.username;
    } catch { /* fall back to JWT claim */ }
    const { gameId } = JSON.parse(event.body || "{}");

    if (!gameId) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Game ID is required." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // 2. Check game status and player count
    const game = (
      await db
        .select()
        .from(schema.games)
        .where(eq(schema.games.gameId, gameId))
        .limit(1)
    )[0];
    if (!game || !isInEnvironment(game, environment)) {
      // Cross-environment matches are not joinable and not visible.
      return gameNotInEnvironmentResponse();
    }
    
    let currentGridSize = GRID_SIZE;
    let maxPlayers = MAX_PLAYERS;
    let cardHandSize = 0;
    let enabledCards = normalizeEnabledCards(undefined);
    try {
        const settings = JSON.parse(game.settings || "{}");
        if (settings.gridSize) currentGridSize = settings.gridSize;
        if (settings.maxPlayers) maxPlayers = settings.maxPlayers;
        cardHandSize = normalizeCardHandSize(settings.cardHandSize);
        enabledCards = resolveEnabledCards(settings.enabledCards, settings.specialMoves);
        // Challenge matches reserve the open seat for the link
        // recipient, who joins through accept-challenge.
        if (settings.challengeId) {
          return {
            statusCode: 403,
            body: JSON.stringify({ message: "This is a challenge game. Join through the challenge link." }),
            headers: { "Content-Type": "application/json" },
          };
        }
    } catch(e) {}

    if (game.status !== "waiting") {
      return {
        statusCode: 400,
        body: JSON.stringify({
          message: `Game is not in 'waiting' status. Current status: ${game.status}`,
        }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const playersInGame = await db
      .select()
      .from(schema.gamePlayers)
      .where(eq(schema.gamePlayers.gameId, gameId));
    if (playersInGame.length >= maxPlayers) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Game is full." }),
        headers: { "Content-Type": "application/json" },
      };
    }
    if (playersInGame.some((p) => p.userId === userId)) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "You have already joined this game." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // Blocking hides games both ways, including direct links:
    // a game containing anyone in a block relationship with the
    // joiner cannot be joined. Generic message, no hint who.
    const hiddenIds = await fetchHiddenUserIds(db, userId);
    if (playersInGame.some((p) => p.userId && hiddenIds.has(p.userId))) {
      return {
        statusCode: 403,
        body: JSON.stringify({ message: "This game is not available to join." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // 3. Add user as a player
    const startPositions = getArenaStartPositions(currentGridSize, maxPlayers);
    const playerColors = PLAYER_COLORS.map(c => c.name);
    const playerIndex = playersInGame.length;
    const initialRobotState: RobotState = {
      id: "TEMP_ID", // Will be replaced by serial ID on fetch
      userId,
      role: `PLAYER_${playerIndex + 1}`,
      team: Team.PLAYER,
      name: username, // Use username from token
      position: startPositions[playerIndex],
      facing: getFacingTowardCenter(startPositions[playerIndex], currentGridSize),
      maxHp: 100,
      currentHp: 100,
      coins: 0,
      color: playerColors[playerIndex],
      skipCommandFlag: false,
      cardHand: dealHand(cardHandSize, Math.random, enabledCards),
    };

    await db.insert(schema.gamePlayers).values({
      gameId,
      userId,
      team: `PLAYER_${playerIndex + 1}`,
      robotState: JSON.stringify(initialRobotState),
    });

    console.log(`[JOIN GAME] User ${userId} (${username}) joined Match ${gameId}. Slot: ${playerIndex + 1}`);

    // Joining a play-again lobby counts as opting in, so invited
    // friends are not kicked at start for missing a second click.
    try {
      const settings = JSON.parse(game.settings || "{}");
      if (settings.rematchOf) {
        await db.execute(sql`
          UPDATE games SET settings = jsonb_set(
            settings::jsonb, '{rematchOptIns}',
            (SELECT COALESCE(jsonb_agg(DISTINCT v), '[]'::jsonb)
             FROM jsonb_array_elements_text(
               COALESCE(settings::jsonb->'rematchOptIns', '[]'::jsonb) || to_jsonb(${userId}::text)
             ) AS v)
          )::text WHERE game_id = ${gameId}`);
      }
    } catch { /* opt-in button remains as fallback */ }

    // 4. Note: Game status is no longer automatically set to 'active'.
    // The host must start the game manually.

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: `Successfully joined game ${gameId}.`,
        gameId,
      }),
      headers: { "Content-Type": "application/json", ...rl.headers },
    };
  } catch (error: any) {
    console.error("Join game error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error joining game.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
