import type { Handler } from "@netlify/functions";
import { dispatchForNotifications } from "./utils/webhookDispatch";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { apiRateLimit } from "./utils/rateLimit";
import { sendPushToUsers } from "./utils/push";
import {
  ensureGameEnvironmentColumn,
  gameEnvironmentOf,
  gameNotInEnvironmentResponse,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";
import { fetchHiddenUserIds } from "./utils/blocks";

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
  let requesterId: string;
  try {
    const decoded = await verifyNeonToken(token);
    assertTokenScope(decoded as any, "invite-player", event.httpMethod || "GET");
    requesterId = decoded.userId;
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const rl = apiRateLimit(event, "invite-player", 20, requesterId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();
    await ensureGameEnvironmentColumn(db);
    const environment = resolveGameEnvironment(event);
    const locked = await lockedResponseIfLocked(db, requesterId);
    if (locked) return locked;
    const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
    if (rolloutBlocked) return rolloutBlocked;
    const { gameId: rawGameId, targetUserId } = JSON.parse(event.body || "{}");
    const gameId = Number(rawGameId);

    if (!gameId || !targetUserId) {
        return {
          statusCode: 400,
          body: JSON.stringify({ message: "gameId and targetUserId are required." }),
          headers: { "Content-Type": "application/json" },
        };
    }

    // 2. Verify Requester is in the game (and game exists)
    // We check if the user is a player in the game.
    // Also optional: Check if game is in 'waiting' state? Usually you only invite when waiting.
    const requesterParticipation = await db.query.gamePlayers.findFirst({
        where: and(
            eq(schema.gamePlayers.gameId, gameId),
            eq(schema.gamePlayers.userId, requesterId)
        )
    });

    if (!requesterParticipation) {
        return {
          statusCode: 403,
          body: JSON.stringify({ message: "You must be in the game to invite others." }),
          headers: { "Content-Type": "application/json" },
        };
    }

    const game = await db.query.games.findFirst({
        where: eq(schema.games.gameId, gameId),
    });

    if (game && !isInEnvironment(game, environment)) {
        // Invites cannot pull a player into another environment's
        // match; the notification would not resolve there anyway.
        return gameNotInEnvironmentResponse(rl.headers);
    }
    if (!game || game.status !== 'waiting') {
         return {
          statusCode: 400,
          body: JSON.stringify({ message: "Game not found or not in waiting state." }),
          headers: { "Content-Type": "application/json" },
        };
    }

    // 3. Verify Target User exists
    const targetUser = await db.query.users.findFirst({
        where: eq(schema.users.userId, targetUserId),
    });

    if (!targetUser) {
        return {
          statusCode: 404,
          body: JSON.stringify({ message: "Target user not found." }),
          headers: { "Content-Type": "application/json" },
        };
    }

    // 4. Check if target is ALREADY in the game
    const targetParticipation = await db.query.gamePlayers.findFirst({
        where: and(
            eq(schema.gamePlayers.gameId, gameId),
            eq(schema.gamePlayers.userId, targetUserId)
        )
    });

    if (targetParticipation) {
        return {
          statusCode: 409,
          body: JSON.stringify({ message: "User is already in the game." }),
          headers: { "Content-Type": "application/json" },
        };
    }

    // Blocking: the target cannot be invited by, or into a game
    // with, anyone in a block relationship with them.
    const hiddenForTarget = await fetchHiddenUserIds(db, targetUserId);
    const participants = await db.query.gamePlayers.findMany({
        where: eq(schema.gamePlayers.gameId, gameId),
    });
    if (
        hiddenForTarget.has(requesterId) ||
        participants.some((p) => p.userId && hiddenForTarget.has(p.userId))
    ) {
        return {
          statusCode: 403,
          body: JSON.stringify({ message: "This operator cannot be invited." }),
          headers: { "Content-Type": "application/json" },
        };
    }

    // 5. Create Notification
    const requesterName = (await db.query.users.findFirst({
        where: eq(schema.users.userId, requesterId),
        columns: { username: true }
    }))?.username || "Unknown Operator";

    const inviteNotification = {
        userId: targetUserId,
        type: "invite",
        title: "Mission Invite",
        message: `Operator ${requesterName} has invited you to join ${game.name || `Game #${gameId}`}.`,
        payload: JSON.stringify({ gameId, inviterId: requesterId, environment: gameEnvironmentOf(game) }),
    };
    await db.insert(schema.notifications).values(inviteNotification);
    await dispatchForNotifications(db, [inviteNotification]);

    await sendPushToUsers(db, [targetUserId], "invite", {
      title: "Mission invite",
      body: `${requesterName} invited you to join ${game.name || `Game #${gameId}`}.`,
      url: `/game/${game.publicId || gameId}`,
      tag: `invite-${gameId}`,
      environment: gameEnvironmentOf(game),
    });

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: "Invite sent successfully.",
        inviteStatus: "sent",
        gameId,
        targetUserId,
        recipient: { userId: targetUserId, username: targetUser.username },
        invitedUser: { userId: targetUserId, username: targetUser.username },
        game: { gameId, name: game.name, publicId: game.publicId, status: game.status },
        gameUrl: `/game/${game.publicId || gameId}`,
        shareLink: `/game/${game.publicId || gameId}`,
      }),
      headers: { "Content-Type": "application/json", ...rl.headers },
    };

  } catch (error: any) {
    console.error("Invite player error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error inviting player.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
