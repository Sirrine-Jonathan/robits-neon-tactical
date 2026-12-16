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
    
    // Check if user is admin (Enirrisky) with retry
    let user;
    let retries = 3;
    while (retries > 0) {
        try {
            user = await db.select().from(schema.users).where(eq(schema.users.userId, userId)).limit(1);
            break;
        } catch (e: any) {
            console.error(`Attempt ${4 - retries} failed:`, e.message);
            if (retries === 1) throw e;
            if (e.message.includes('ConnectTimeoutError') || e.message.includes('fetch failed') || e.code === 'ECONNRESET') {
                console.log(`DB connection failed, retrying...`);
                retries--;
                await new Promise(resolve => setTimeout(resolve, 1000));
            } else {
                throw e;
            }
        }
    }

    if (!user || user.length === 0 || user[0].username !== "Enirrisky") {
      return {
        statusCode: 403,
        body: JSON.stringify({ message: "Forbidden: Admin access only" }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // Fetch feedback with the author's username for the admin list.
    const rows = await db.select({
        id: schema.feedback.id,
        userId: schema.feedback.userId,
        username: schema.users.username,
        rating: schema.feedback.rating,
        comment: schema.feedback.comment,
        surveyId: schema.feedback.surveyId,
        createdAt: schema.feedback.createdAt,
      })
      .from(schema.feedback)
      .leftJoin(schema.users, eq(schema.feedback.userId, schema.users.userId))
      .orderBy(desc(schema.feedback.createdAt));
    const feedbackItems = rows;

    return {
      statusCode: 200,
      body: JSON.stringify(feedbackItems),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Get feedback error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error." }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
