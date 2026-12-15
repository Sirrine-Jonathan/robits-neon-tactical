import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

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

    if (notificationId) {
        await db.delete(schema.notifications)
            .where(and(
                eq(schema.notifications.id, notificationId),
                eq(schema.notifications.userId, userId)
            ));
    } else {
        // If no ID provided, dismiss all notifications for the user
        await db.delete(schema.notifications)
            .where(eq(schema.notifications.userId, userId));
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
