import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema.js";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { apiRateLimit } from "./utils/rateLimit";
import { startWaitingGame } from "./utils/multiplayerBots";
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
    await ensureGameEnvironmentColumn(db);
    const environment = resolveGameEnvironment(event);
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
    if (!game || !isInEnvironment(game, environment)) {
        return gameNotInEnvironmentResponse(rl.headers);
    }

    if (game.status !== "waiting") {
        return { statusCode: 400, body: JSON.stringify({ message: "Game is already started or finished." }) };
    }

    const players = await db.select().from(schema.gamePlayers).where(eq(schema.gamePlayers.gameId, gameId));
    const gameSettings = JSON.parse(game.settings || "{}");
    const host = players.find(p => p.team === "PLAYER_1" && p.userId === userId);
    // Bot-hosted matches: any human participant may start.
    const humanParticipant = players.find(p => p.userId === userId);

    if (!host && !(gameSettings.botHosted && humanParticipant)) {
        return { statusCode: 403, body: JSON.stringify({ message: "Forbidden. Only the host can start the game." }) };
    }

    // Shared transition (also used by bot-host auto-start): bot
    // fill, play-again opt-in pruning, conditional waiting -> active
    // claim, notifications/push. Only the claim winner notifies.
    const result = await startWaitingGame(db, game, players, { actorUserId: userId });
    if (!result.started) {
        const message = result.reason === "rematch_optins"
            ? "At least 2 operators must opt in to the play-again game before starting."
            : result.reason === "already_started"
            ? "Game is already started or finished."
            : "At least 2 players are required to start.";
        return { statusCode: 400, body: JSON.stringify({ message }) };
    }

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
