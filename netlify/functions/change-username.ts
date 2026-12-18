import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, ilike, ne, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { validateUsername, nextUsernameChangeAt } from "./utils/username";
import { apiRateLimit } from "./utils/rateLimit";

const json = (statusCode: number, body: any, extraHeaders: Record<string, string> = {}) => ({
  statusCode,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", ...extraHeaders },
});

/**
 * POST { username } — change your callsign, at most once every 10 days.
 * First change is allowed immediately (username_changed_at is null).
 * Uniqueness is case-insensitive, matching invite search (ilike).
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });

  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader?.startsWith("Bearer ")) return json(401, { message: "Unauthorized. Missing token." });

  let userId: string;
  try {
    const decoded: any = await verifyNeonToken(authHeader.split(" ")[1]);
    assertTokenScope(decoded, "change-username", event.httpMethod || "GET");
    userId = decoded.userId;
  } catch {
    return json(401, { message: "Unauthorized. Invalid token." });
  }

  const rl = apiRateLimit(event, "change-username", 10, userId);
  if (rl.response) return rl.response;

  let requested: unknown;
  try {
    requested = JSON.parse(event.body || "{}").username;
  } catch {
    return json(400, { message: "Invalid request body." });
  }
  const validation = validateUsername(requested);
  if (!validation.ok) return json(400, { message: validation.message });
  const username = validation.username;

  try {
    const db = getDbClient();
    const locked = await lockedResponseIfLocked(db, userId);
    if (locked) return locked;
    const me = (await db.select().from(schema.users).where(eq(schema.users.userId, userId)).limit(1))[0];
    if (!me) return json(404, { message: "User not found." });

    if (me.username.toLowerCase() === username.toLowerCase()) {
      return json(400, { message: "That is already your username." });
    }

    const nextChangeAt = nextUsernameChangeAt(me.usernameChangedAt);
    if (nextChangeAt) {
      return json(429, {
        message: `You can change your username again on ${nextChangeAt.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}.`,
        nextChangeAt: nextChangeAt.toISOString(),
      });
    }

    // Case-insensitive uniqueness (escape LIKE wildcards in the input).
    const escaped = username.replace(/[%_\\]/g, "\\$&");
    const taken = await db.select({ userId: schema.users.userId })
      .from(schema.users)
      .where(and(ilike(schema.users.username, escaped), ne(schema.users.userId, userId)))
      .limit(1);
    if (taken.length > 0) return json(409, { message: "That username is already taken." });

    const now = new Date();
    await db.update(schema.users)
      .set({ username, usernameChangedAt: now, updatedAt: now })
      .where(eq(schema.users.userId, userId));

    // Robot names in existing games are denormalized into
    // game_players.robot_state JSON; update them so in-game identity
    // follows the new callsign. Historical notification message text
    // keeps the old name (it is a record of what was sent).
    const myPlayers = await db.select().from(schema.gamePlayers)
      .where(eq(schema.gamePlayers.userId, userId));
    for (const player of myPlayers) {
      try {
        const robot = JSON.parse(player.robotState);
        if (robot.name !== username) {
          robot.name = username;
          await db.update(schema.gamePlayers)
            .set({ robotState: JSON.stringify(robot) })
            .where(eq(schema.gamePlayers.id, player.id));
        }
      } catch { /* leave unparseable rows alone */ }
    }

    return json(200, {
      message: "Username updated.",
      username,
      nextChangeAt: new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000).toISOString(),
    }, rl.headers);
  } catch (error: any) {
    // Unique-index race: someone grabbed the name between check and update.
    if (error?.code === "23505") return json(409, { message: "That username is already taken." });
    console.error("Change username error:", error);
    return json(500, { message: "Internal Server Error changing username." });
  }
};
