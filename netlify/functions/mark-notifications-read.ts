import type { Handler } from "@netlify/functions";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema";
import { eq, inArray, and } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";

if (!process.env.NETLIFY_DATABASE_URL) {
  throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql, { schema });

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
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const { notificationIds } = JSON.parse(event.body || "{}");

    if (notificationIds && Array.isArray(notificationIds) && notificationIds.length > 0) {
        // Mark specific
        await db.update(schema.notifications)
            .set({ isRead: true })
            .where(and(
                eq(schema.notifications.userId, userId),
                inArray(schema.notifications.id, notificationIds)
            ));
    } else {
        // Mark ALL read
        await db.update(schema.notifications)
            .set({ isRead: true })
            .where(and(
                eq(schema.notifications.userId, userId),
                eq(schema.notifications.isRead, false)
            ));
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Notifications marked as read." }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Mark notifications read error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error updating notifications.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
