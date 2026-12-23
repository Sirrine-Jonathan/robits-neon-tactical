import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";
import {
  filterNotificationsForEnvironment,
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
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const db = getDbClient();
    const { notificationId } = JSON.parse(event.body || "{}");

    // Dismissal is scoped like listing: dismissing in dev must
    // not delete production invites (and vice versa).
    const environment = resolveGameEnvironment(event);
    const mine = await db.select().from(schema.notifications)
        .where(eq(schema.notifications.userId, userId));
    const visible = await filterNotificationsForEnvironment(db, mine, environment);
    const ids = notificationId
        ? visible.filter((n: any) => n.id === notificationId).map((n: any) => n.id)
        : visible.map((n: any) => n.id);
    if (ids.length > 0) {
        await db.delete(schema.notifications)
            .where(and(
                inArray(schema.notifications.id, ids),
                eq(schema.notifications.userId, userId)
            ));
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Notification dismissed." }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Dismiss notification error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error dismissing notification.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
