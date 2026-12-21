import type { Handler } from "@netlify/functions";
import { dispatchForNotifications } from "./utils/webhookDispatch";
import * as schema from "../../db/schema.js";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { apiRateLimit } from "./utils/rateLimit";
import { sendPushToUsers } from "./utils/push";
import { mpBotsEnabled, addBotToGame } from "./utils/multiplayerBots";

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
    assertTokenScope(decoded as any, "start-game", event.httpMethod || "GET");
  } catch (error: any) {
    // Token scope violations are 403, not a bad-token 401.
    if (error?.statusCode === 403) {
      return {
        statusCode: 403,
        body: JSON.stringify({ message: error.message }),
        headers: { "Content-Type": "application/json" },
      };
    }
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const rl = apiRateLimit(event, "start-game", 10, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();
    // Kill switch / stage drop stops existing lobbies starting, not
    // just create/join. (start-game is multiplayer-only; arcade games
    // are created active and never pass through here.)
    const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
    if (rolloutBlocked) return rolloutBlocked;
    const locked = await lockedResponseIfLocked(db, userId);
    if (locked) return locked;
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
    if (!game) {
        return { statusCode: 404, body: JSON.stringify({ message: "Game not found." }) };
    }

    if (game.status !== "waiting") {
        return { statusCode: 400, body: JSON.stringify({ message: "Game is already started or finished." }) };
    }

    let players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
    const gameSettings = JSON.parse(game.settings || "{}");
    const host = players.find(p => p.team === "PLAYER_1" && p.userId === userId);
    // Bot-hosted matches: any human participant may start.
    const humanParticipant = players.find(p => p.userId === userId);

    if (!host && !(gameSettings.botHosted && humanParticipant)) {
        return { statusCode: 403, body: JSON.stringify({ message: "Forbidden. Only the host can start the game." }) };
    }

    // Fill remaining slots with clearly-labeled bots when the match
    // was advertised that way (bot-hosted or host chose fill).
    if (mpBotsEnabled() && (gameSettings.fillWithBots || gameSettings.botHosted) && !gameSettings.rematchOf) {
        const maxPlayers = gameSettings.maxPlayers || 4;
        while (players.length < maxPlayers && await addBotToGame(db, game, players)) {
            players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
        }
    }

    // Rematch lobbies: only opted-in players play. Starting removes
    // everyone who never opted in; at least 2 must be in. Bots stay
    // when at least one human opted in.
    let startingPlayers = players;
    if (gameSettings.rematchOf) {
        const optIns: string[] = gameSettings.rematchOptIns || [];
        startingPlayers = players.filter(p => (p.userId && optIns.includes(p.userId)) || (!p.userId && optIns.length > 0));
        if (startingPlayers.length < 2) {
            return { statusCode: 400, body: JSON.stringify({ message: "At least 2 operators must opt in to the rematch before starting." }) };
        }
        const startingIds = new Set(startingPlayers.map(p => p.id));
        const kicked = players.filter(p => !startingIds.has(p.id));
        for (const p of kicked) {
            await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.id, p.id));
        }
    } else if (players.length < 2) {
        return { statusCode: 400, body: JSON.stringify({ message: "At least 2 players are required to start." }) };
    }

    // 3. Update game status to active and set lastTurnAt
    await db.update(schema.games).set({ 
        status: "active",
        lastTurnAt: new Date()
    }).where(eq(schema.games.gameId, gameId));

    // 4. Notify all players
    const notificationValues = startingPlayers
      .filter(p => p.userId !== null)
      .map(p => ({
          userId: p.userId!,
          type: "game_start",
          title: "Mission Initialized",
          message: `Game #${gameId} has started! Deploy your logic.`,
          payload: JSON.stringify({ gameId }),
      }));

    if (notificationValues.length > 0) {
        await db.insert(schema.notifications).values(notificationValues);
        await dispatchForNotifications(db, notificationValues);
    }
    await sendPushToUsers(
        db,
        startingPlayers.filter(p => p.userId && p.userId !== userId).map(p => p.userId),
        "game_start",
        {
            title: "Mission initialized",
            body: `${game.name || `Game #${gameId}`} has started. Deploy your logic.`,
            url: `/game/${game.publicId || gameId}`,
            tag: `game-start-${gameId}`,
        }
    );

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Game started successfully.", gameId }),
      headers: { "Content-Type": "application/json", ...rl.headers },
    };
  } catch (error: any) {
    console.error("Start game error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error starting game.", error: error.message }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
