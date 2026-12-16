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
    const userId = decoded.userId as string; // verifyNeonToken returns VerifiedUser where userId is string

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

    // Fetch defects with the reporter's username for the admin list.
    const defects = await db.select({
        id: schema.defectReports.id,
        userId: schema.defectReports.userId,
        username: schema.users.username,
        description: schema.defectReports.description,
        stepsToReproduce: schema.defectReports.stepsToReproduce,
        gameId: schema.defectReports.gameId,
        createdAt: schema.defectReports.createdAt,
        status: schema.defectReports.status,
      })
      .from(schema.defectReports)
      .leftJoin(schema.users, eq(schema.defectReports.userId, schema.users.userId))
      .orderBy(desc(schema.defectReports.createdAt));

    return {
      statusCode: 200,
      body: JSON.stringify(defects),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Get defects error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error." }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
