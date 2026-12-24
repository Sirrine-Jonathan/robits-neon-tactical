import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and, sql } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit } from "./utils/rateLimit";
import { sendPushToUsers } from "./utils/push";
import {
  ensureGameEnvironmentColumn,
  gameEnvironmentOf,
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

/**
 * Opt in to a play-again lobby you were invited to. When every human
 * player from the original game has opted in, the new game starts
 * automatically (idempotent: the waiting -> active transition is a
 * single conditional UPDATE, so concurrent final opt-ins start it
 * exactly once). The host can still start earlier with >= 2 opted
 * in via start-game, which removes anyone not in.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const rl = apiRateLimit(event, "rematch-opt-in", 20, userId);
  if (rl.response) return rl.response;
  const db = getDbClient();
  const environment = resolveGameEnvironment(event);
  // Opting in is joining, and the final opt-in auto-starts the game:
  // the kill switch must stop both, like join-game/start-game.
  const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
  if (rolloutBlocked) return rolloutBlocked;
  const locked = await lockedResponseIfLocked(db, userId);
  if (locked) return locked;
  try {
    await ensureGameEnvironmentColumn(db);
    const { gameId } = JSON.parse(event.body || "{}");
    const game = (await db.select().from(schema.games)
      .where(eq(schema.games.gameId, gameId)).limit(1))[0];
    if (!game || !isInEnvironment(game, environment)) {
      return json(404, { message: "Game not found." });
    }
    if (game.status === "active") return json(200, { optedIn: true, started: true, optIns: JSON.parse(game.settings || "{}").rematchOptIns || [] });
    if (game.status !== "waiting") return json(400, { message: "This play-again game is no longer waiting." });
    const settings = JSON.parse(game.settings || "{}");
    if (!settings.rematchOf) return json(400, { message: "Not a play-again lobby." });
    const player = (await db.select().from(schema.gamePlayers).where(and(
      eq(schema.gamePlayers.gameId, gameId),
      eq(schema.gamePlayers.userId, userId)
    )).limit(1))[0];
    if (!player) return json(403, { message: "You were not in the original game." });
    // Atomic append: one UPDATE merges the opt-in into the JSON
    // settings, so concurrent opt-ins cannot overwrite each other
    // (neon-http has no interactive transactions).
    await db.execute(sql`
      UPDATE games SET settings = jsonb_set(
        settings::jsonb, '{rematchOptIns}',
        (SELECT COALESCE(jsonb_agg(DISTINCT v), '[]'::jsonb)
         FROM jsonb_array_elements_text(
           COALESCE(settings::jsonb->'rematchOptIns', '[]'::jsonb) || to_jsonb(${userId}::text)
         ) AS v)
      )::text WHERE game_id = ${gameId}`);
    const updated = (await db.select().from(schema.games)
      .where(eq(schema.games.gameId, gameId)).limit(1))[0];
    const optIns: string[] = JSON.parse(updated.settings || "{}").rematchOptIns || [];

    // Auto-start when everyone is in.
    const players = await db.select().from(schema.gamePlayers)
      .where(eq(schema.gamePlayers.gameId, gameId));
    const humans = players.filter((pl) => pl.userId);
    let started = updated.status === "active";
    if (!started && humans.length >= 2 && humans.every((pl) => optIns.includes(pl.userId!))) {
      const transitioned = await db.update(schema.games)
        .set({ status: "active", lastTurnAt: new Date() })
        .where(and(eq(schema.games.gameId, gameId), eq(schema.games.status, "waiting")))
        .returning({ gameId: schema.games.gameId });
      if (transitioned.length > 0) {
        started = true;
        await db.insert(schema.notifications).values(humans.map((pl) => ({
          userId: pl.userId!,
          type: "game_start",
          title: "Mission Initialized",
          message: `Game #${gameId} has started! Deploy your logic.`,
          payload: JSON.stringify({ gameId, environment: gameEnvironmentOf(game) }),
        })));
        await sendPushToUsers(db, humans.map((pl) => pl.userId), "game_start", {
          title: "Game started",
          body: `${game.name || `Game #${gameId}`} has started. Deploy your logic.`,
          url: `/game/${game.publicId || gameId}`,
          tag: `game-start-${gameId}`,
          environment: gameEnvironmentOf(game),
        });
      } else {
        // Another opt-in won the race and already started it.
        started = true;
      }
    }
    return json(200, { optedIn: true, started, optIns }, rl.headers);
  } catch (error: any) {
    console.error("Play again opt-in error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
