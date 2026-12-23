import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, desc } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { apiRateLimit } from "./utils/rateLimit";
import {
  filterNotificationsForEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") {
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
    assertTokenScope(decoded as any, "get-notifications", event.httpMethod || "GET");
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const rl = apiRateLimit(event, "get-notifications", 30, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();

    // 2. Fetch notifications for user. Game notifications only
    // show in their own environment (invites/reminders for a dev
    // match must not surface in production, where the game link
    // would not resolve); account-level ones show everywhere.
    // Over-fetch so filtering cannot starve the list.
    const fetched = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.userId, userId))
      .orderBy(desc(schema.notifications.createdAt))
      .limit(100);
    const userNotifications = (
      await filterNotificationsForEnvironment(db, fetched, resolveGameEnvironment(event))
    ).slice(0, 20);

    return {
      statusCode: 200,
      body: JSON.stringify({
        notifications: userNotifications,
      }),
      headers: { "Content-Type": "application/json", ...rl.headers },
    };
  } catch (error: any) {
    console.error("Get notifications error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error fetching notifications.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
