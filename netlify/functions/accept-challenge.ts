import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { fetchEntitlement } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit, checkRateLimit, rateLimited } from "./utils/rateLimit";
import {
  fetchChallenge,
  challengeView,
  claimChallenge,
  recordArcadeAccept,
} from "./utils/challengeDb";
import { challengeTargetInfo } from "./utils/challengeTarget";
import { dispatchForNotifications } from "./utils/webhookDispatch";
import { sendPushToUsers } from "./utils/push";
import {
  getArenaStartPositions,
  getFacingTowardCenter,
} from "../../src/game/boardGenerator";
import { PLAYER_COLORS } from "../../src/game/constants";
import {
  challengeRecipientState,
  cloneArcadeBattle,
} from "../../src/game/challenge";
import { Team } from "../../src/types";
import { dealHand, normalizeCardHandSize, normalizeEnabledCards, resolveEnabledCards } from "../../src/game/cards";
import {
  gameEnvironmentOf,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";
import { isBlockedEitherWay } from "./utils/blocks";

/**
 * Accept a challenge. Recipient state is derived with the same
 * pure function the landing page uses, and entitlement is checked
 * server-side for multiplayer: an arcade-only account gets the
 * unlock step, never a seat. Arcade accepts return the cloned
 * setup (same board, hazards, specials, bot personalities) plus
 * the target score; the link stays open for other recipients.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Log in to accept this challenge.", code: "login_required" });
  const rl = apiRateLimit(event, "accept-challenge", 20, userId);
  if (rl.response) return rl.response;
  const burst = checkRateLimit(`challenge-accept:${userId}`, 20, 60_000);
  if (!burst.ok) return rateLimited(20, burst.retryAfterSec);

  try {
    const db = getDbClient();
    const body = JSON.parse(event.body || "{}");
    const row = await fetchChallenge(db, String(body.id || ""));
    if (!row || !isInEnvironment(row, resolveGameEnvironment(event))) {
      return json(404, { message: "That challenge link was not found." });
    }
    const target = await challengeTargetInfo(db, row);
    const view = challengeView(row, userId, target);

    const entitlement = await fetchEntitlement(db, userId);
    const state = challengeRecipientState(view, {
      authenticated: true,
      locked: !entitlement.unlocked,
    });

    if (state === "accepted_by_you") {
      // Arcade re-accept (e.g. a new device) returns the clone again
      // so the recipient can still play; multiplayer goes to the game.
      if (row.kind === "arcade") {
        const me = (await db.select().from(schema.users)
          .where(eq(schema.users.userId, userId)).limit(1))[0];
        return json(200, {
          state,
          challenge: view,
          battle: cloneArcadeBattle(view.snapshot, {
            id: `player-${userId}`,
            name: me?.username || "Operator",
          }),
          targetScore: view.snapshot.targetScore,
          challengerName: view.snapshot.challengerName,
          path: `/arcade?challenge=${row.id}`,
        }, rl.headers);
      }
      return json(200, {
        state,
        challenge: view,
        gamePublicId: target.publicId ?? null,
        path: target.publicId ? `/game/${target.publicId}` : `/challenge/${row.id}`,
      }, rl.headers);
    }
    if (state === "own_challenge") {
      return json(400, { message: "This is your challenge. Share the link with someone else.", state, challenge: view });
    }
    // Blocking hides the challenger's games both ways, challenge
    // links included. Generic unavailability, no hint who blocked.
    if (
      !row.challenger_is_bot &&
      row.challenger_id !== userId &&
      (await isBlockedEitherWay(db, userId, row.challenger_id))
    ) {
      return json(409, {
        message: "That challenge is no longer available.",
        state: "expired",
        challenge: view,
      });
    }
    if (state === "unlock_required") {
      return json(403, {
        message: "Multiplayer challenges need an unlocked account.",
        code: "account_locked",
        unlockUrl: `/unlock?next=${encodeURIComponent(`/challenge/${row.id}`)}`,
        state,
        challenge: view,
      });
    }
    if (state !== "ready_arcade" && state !== "ready_multiplayer") {
      return json(409, {
        message:
          state === "expired"
            ? "This challenge has expired."
            : state === "started"
              ? "That game has already started."
              : "That game is full.",
        state,
        challenge: view,
      });
    }

    const me = (await db.select().from(schema.users)
      .where(eq(schema.users.userId, userId)).limit(1))[0];
    const username = me?.username || "Operator";

    if (row.kind === "arcade") {
      await recordArcadeAccept(db, row.id, userId);
      const battle = cloneArcadeBattle(view.snapshot, {
        id: `player-${userId}`,
        name: username,
      });
      return json(200, {
        state,
        challenge: view,
        battle,
        targetScore: view.snapshot.targetScore,
        challengerName: view.snapshot.challengerName,
        path: `/arcade?challenge=${row.id}`,
      }, rl.headers);
    }

    const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
    if (rolloutBlocked) return rolloutBlocked;
    const game = target.game;
    if (!game) return json(409, { message: "That game is no longer available.", state: "expired", challenge: view });
    const players = target.players ?? [];
    if (players.some((p: any) => p.userId === userId)) {
      return json(200, {
        state: "accepted_by_you",
        challenge: view,
        gamePublicId: target.publicId,
        path: `/game/${target.publicId}`,
      }, rl.headers);
    }
    // Claim first so two recipients racing for the seat cannot both
    // join; the loser gets the full state.
    const claimed = await claimChallenge(db, row.id, userId);
    if (!claimed) {
      const fresh = await fetchChallenge(db, row.id);
      return json(409, {
        message: "That game is full.",
        state: "full",
        challenge: fresh ? challengeView(fresh, userId, target) : view,
      });
    }
    const settings = JSON.parse(game.settings || "{}");
    const gridSize = settings.gridSize || 12;
    const maxPlayers = target.maxPlayers || 4;
    const starts = getArenaStartPositions(gridSize, maxPlayers);
    const slot = players.length;
    await db.insert(schema.gamePlayers).values({
      gameId: game.gameId,
      userId,
      team: `PLAYER_${slot + 1}`,
      robotState: JSON.stringify({
        id: "TEMP_ID", userId, role: `PLAYER_${slot + 1}`, team: Team.PLAYER,
        name: username,
        position: starts[slot] ?? starts[starts.length - 1],
        facing: getFacingTowardCenter(starts[slot] ?? starts[0], gridSize),
        maxHp: 100, currentHp: 100, coins: 0,
        color: PLAYER_COLORS[slot % PLAYER_COLORS.length].name,
        skipCommandFlag: false,
        cardHand: dealHand(normalizeCardHandSize(settings.cardHandSize), Math.random, resolveEnabledCards(settings.enabledCards, settings.specialMoves)),
      }),
    });

    const notification = {
      userId: row.challenger_id,
      type: "challenge_accepted",
      title: "Challenge accepted",
      message: `${username} accepted your Robits challenge. Your game is waiting.`,
      payload: JSON.stringify({ gameId: game.gameId, challengeId: row.id, environment: gameEnvironmentOf(row) }),
    };
    await db.insert(schema.notifications).values(notification);
    await dispatchForNotifications(db, [notification]);
    await sendPushToUsers(db, [row.challenger_id], "invite", {
      title: "Challenge accepted",
      body: `${username} accepted your Robits challenge. Your game is waiting.`,
      url: `/game/${target.publicId}`,
      tag: `challenge-${row.id}`,
      environment: gameEnvironmentOf(row),
    });

    return json(200, {
      state,
      challenge: { ...view, status: "accepted", acceptedByYou: true },
      gamePublicId: target.publicId,
      path: `/game/${target.publicId}`,
    }, rl.headers);
  } catch (error: any) {
    console.error("Accept challenge error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
