import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and, ilike, desc, inArray, ne } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { rolloutResponseIfDisabled } from "./utils/rollout";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit } from "./utils/rateLimit";
import { profileImageUrls } from "./utils/s3";
import { fetchPatternStyles, fetchProfileImageColumns, fetchRobotShapes } from "./utils/profileImagesDb";
import { dispatchWebhook } from "./utils/webhookDispatch";
import { sendPushToUsers } from "./utils/push";
import { fetchHiddenUserIds, isBlockedEitherWay } from "./utils/blocks";

/**
 * Friends (one-directional bookmarks) + recent opponents.
 * GET: { friends: [{userId, username}], recentOpponents: [...] }
 * POST { username }: add friend by callsign (case-insensitive)
 * DELETE { friendId }: remove
 */
export const handler: Handler = async (event) => {
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const rl = apiRateLimit(event, event.httpMethod === "GET" ? "friends-read" : "friends-write", event.httpMethod === "GET" ? 30 : 20, userId);
  if (rl.response) return rl.response;
  const db = getDbClient();
  const locked = await lockedResponseIfLocked(db, userId);
  if (locked) return locked;
  if (event.httpMethod === "POST") {
    const rolloutBlocked = rolloutResponseIfDisabled("multiplayer");
    if (rolloutBlocked) return rolloutBlocked;
  }
  try {
    if (event.httpMethod === "POST") {
      const { username } = JSON.parse(event.body || "{}");
      if (!username) return json(400, { message: "Username is required." });
      const escaped = String(username).replace(/[%_\\]/g, "\\$&");
      const friend = (await db.select({ userId: schema.users.userId, username: schema.users.username })
        .from(schema.users)
        .where(ilike(schema.users.username, escaped)).limit(1))[0];
      if (!friend) return json(404, { message: "No operator with that callsign." });
      if (friend.userId === userId) return json(400, { message: "You cannot friend yourself." });
      // Blocking is symmetric and silent: generic refusal, no hint
      // about who blocked whom.
      if (await isBlockedEitherWay(db, userId, friend.userId)) {
        return json(403, { message: "You cannot add this operator as a friend." });
      }
      const inserted = await db.insert(schema.friendships)
        .values({ userId, friendId: friend.userId })
        .onConflictDoNothing()
        .returning({ id: schema.friendships.id });
      if (inserted.length > 0) {
        const adder = (await db.select({ username: schema.users.username })
          .from(schema.users).where(eq(schema.users.userId, userId)).limit(1))[0];
        await db.insert(schema.notifications).values({
          userId: friend.userId,
          type: "friend_add",
          title: "New Friend",
          message: `${adder?.username || "An operator"} added you as a friend.`,
          payload: JSON.stringify({ friendId: userId }),
        }).catch(() => {});
        await sendPushToUsers(db, [friend.userId], "friend_add", {
          title: "New friend on Robits",
          body: `${adder?.username || "An operator"} added you as a friend.`,
          url: adder?.username ? `/profile/${encodeURIComponent(adder.username)}` : "/profile",
          tag: `friend-add-${userId}`,
        });
      }
      await dispatchWebhook(db, friend.userId, "friend_added", { friendId: userId });
      const cols = await fetchProfileImageColumns(db, [friend.userId]);
      const shapes = await fetchRobotShapes(db, [friend.userId]);
      const styles = await fetchPatternStyles(db, [friend.userId]);
      return json(200, { friend: { userId: friend.userId, username: friend.username, robotShape: shapes.get(friend.userId) ?? null, ...(styles.get(friend.userId) ?? {}), ...(await profileImageUrls(cols.byUser.get(friend.userId))) } });
    }
    if (event.httpMethod === "DELETE") {
      const { friendId } = JSON.parse(event.body || "{}");
      if (!friendId) return json(400, { message: "friendId is required." });
      await db.delete(schema.friendships).where(and(
        eq(schema.friendships.userId, userId),
        eq(schema.friendships.friendId, friendId)
      ));
      return json(200, { removed: true });
    }
    if (event.httpMethod !== "GET") return json(405, { message: "Method Not Allowed" });

    // Blocked operators (either direction) never appear as friends
    // or recent opponents.
    const hiddenIds = await fetchHiddenUserIds(db, userId);
    const friendRows = await db.select().from(schema.friendships)
      .where(eq(schema.friendships.userId, userId));
    const friendIds = friendRows.map((f) => f.friendId);
    const friendUsers = (friendIds.length
      ? await db.select({ userId: schema.users.userId, username: schema.users.username })
          .from(schema.users).where(inArray(schema.users.userId, friendIds))
      : []).filter((u) => !hiddenIds.has(u.userId));

    // Recent opponents: distinct humans from your most recent games.
    const myGames = await db.select().from(schema.gamePlayers)
      .where(eq(schema.gamePlayers.userId, userId))
      .orderBy(desc(schema.gamePlayers.joinedAt)).limit(20);
    const gameIds = [...new Set(myGames.map((g) => g.gameId))];
    let recentOpponents: any[] = [];
    let opponentUsers: any[] = [];
    if (gameIds.length) {
      const others = await db.select().from(schema.gamePlayers).where(and(
        inArray(schema.gamePlayers.gameId, gameIds),
        ne(schema.gamePlayers.userId, userId)
      ));
      const seen = new Set<string>();
      const opponentIds: string[] = [];
      for (const row of others) {
        if (row.userId && !hiddenIds.has(row.userId) && !seen.has(row.userId)) { seen.add(row.userId); opponentIds.push(row.userId); }
      }
      opponentUsers = opponentIds.length
        ? await db.select({ userId: schema.users.userId, username: schema.users.username })
            .from(schema.users).where(inArray(schema.users.userId, opponentIds.slice(0, 10)))
        : [];
      recentOpponents = opponentUsers;
    }
    const imageCols = await fetchProfileImageColumns(db, [
      ...friendUsers.map((u) => u.userId),
      ...opponentUsers.map((u) => u.userId),
    ]);
    const allIds = [...friendUsers.map((u) => u.userId), ...opponentUsers.map((u) => u.userId)];
    const shapes = await fetchRobotShapes(db, allIds);
    const styles = await fetchPatternStyles(db, allIds);
    const withImages = async (u: any) => ({
      userId: u.userId, username: u.username,
      robotShape: shapes.get(u.userId) ?? null,
      ...(styles.get(u.userId) ?? {}),
      ...(await profileImageUrls(imageCols.byUser.get(u.userId))),
    });
    return json(200, {
      friends: await Promise.all(friendUsers.map(withImages)),
      recentOpponents: await Promise.all(opponentUsers.map(withImages)),
    }, rl.headers);
  } catch (error: any) {
    console.error("Friends error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
