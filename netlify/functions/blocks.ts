import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, ilike } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit } from "./utils/rateLimit";
import { blockUser, listBlockedUsers, unblockUser } from "./utils/blocks";

/**
 * Blocking. Safety action: available to every signed-in account,
 * including locked (unpaid) accounts, and never to API tokens
 * (see scopeForEndpoint). The blocked user is not notified.
 * GET:    { blocked: [{userId, username}] } - who you blocked
 * POST:   { username } or { userId } - block; also removes
 *         friendships in both directions
 * DELETE: { username } or { userId } - unblock
 */
export const handler: Handler = async (event) => {
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const rl = apiRateLimit(
    event,
    event.httpMethod === "GET" ? "blocks-read" : "blocks-write",
    event.httpMethod === "GET" ? 30 : 20,
    userId
  );
  if (rl.response) return rl.response;
  const db = getDbClient();
  try {
    if (event.httpMethod === "GET") {
      return json(200, { blocked: await listBlockedUsers(db, userId) }, rl.headers);
    }
    if (event.httpMethod !== "POST" && event.httpMethod !== "DELETE") {
      return json(405, { message: "Method Not Allowed" });
    }
    const body = JSON.parse(event.body || "{}");
    let target: { userId: string; username: string } | undefined;
    if (body.userId) {
      target = (await db
        .select({ userId: schema.users.userId, username: schema.users.username })
        .from(schema.users)
        .where(eq(schema.users.userId, String(body.userId)))
        .limit(1))[0];
    } else if (body.username) {
      const escaped = String(body.username).replace(/[%_\\]/g, "\\$&");
      target = (await db
        .select({ userId: schema.users.userId, username: schema.users.username })
        .from(schema.users)
        .where(ilike(schema.users.username, escaped))
        .limit(1))[0];
    } else {
      return json(400, { message: "Username or userId is required." });
    }
    if (!target) return json(404, { message: "No operator with that callsign." });
    if (target.userId === userId) {
      return json(400, { message: "You cannot block yourself." });
    }
    if (event.httpMethod === "POST") {
      await blockUser(db, userId, target.userId);
      return json(200, { blocked: true, user: target });
    }
    await unblockUser(db, userId, target.userId);
    return json(200, { blocked: false, user: target });
  } catch (error: any) {
    console.error("Blocks error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
