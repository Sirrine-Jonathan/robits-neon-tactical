import type { Handler } from "@netlify/functions";
import { eq, desc } from "drizzle-orm";
import * as schema from "../../db/schema";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") {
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
    const userId = decoded.userId as string;

    const db = getDbClient();
    
    // Verify admin status
    const user = await db.select().from(schema.users).where(eq(schema.users.userId, userId)).limit(1);

    if (!user || user.length === 0 || user[0].username !== "Enirrisky") {
      return {
        statusCode: 403,
        body: JSON.stringify({ message: "Forbidden: Admin access only" }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // Fetch all users
    const allUsers = await db.select().from(schema.users).orderBy(desc(schema.users.createdAt));
    
    return {
      statusCode: 200,
      body: JSON.stringify({
        users: allUsers
      }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Get all users error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error." }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
