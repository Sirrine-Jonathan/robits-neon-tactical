import type { Handler } from "@netlify/functions";
import { eq } from "drizzle-orm";
import * as schema from "../../db/schema";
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
      body: JSON.stringify({ message: "Unauthorized" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const token = authHeader.split(" ")[1];
    const decoded = await verifyNeonToken(token);
    const adminUserId = decoded.userId as string;

    const db = getDbClient();
    
    // Verify admin status
    const admin = await db.select().from(schema.users).where(eq(schema.users.userId, adminUserId)).limit(1);

    if (!admin || admin.length === 0 || admin[0].username !== "Enirrisky") {
      return {
        statusCode: 403,
        body: JSON.stringify({ message: "Forbidden: Admin access only" }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const { targetUserId } = JSON.parse(event.body || "{}");
    if (!targetUserId) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Bad Request: targetUserId is required" }),
        headers: { "Content-Type": "application/json" },
      };
    }

    if (targetUserId === adminUserId) {
        return {
          statusCode: 400,
          body: JSON.stringify({ message: "Bad Request: Cannot delete yourself" }),
          headers: { "Content-Type": "application/json" },
        };
    }

    console.log(`Admin ${adminUserId} is deleting user ${targetUserId}`);

    // Cleanup dependencies
    await db.delete(schema.notifications).where(eq(schema.notifications.userId, targetUserId));
    await db.delete(schema.games).where(eq(schema.games.ownerId, targetUserId));
    await db.delete(schema.gamePlayers).where(eq(schema.gamePlayers.userId, targetUserId));
    await db.delete(schema.defectReports).where(eq(schema.defectReports.userId, targetUserId));
    await db.delete(schema.feedback).where(eq(schema.feedback.userId, targetUserId));

    // Finally delete user
    await db.delete(schema.users).where(eq(schema.users.userId, targetUserId));

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "User deleted successfully" }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Admin delete user error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error." }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
