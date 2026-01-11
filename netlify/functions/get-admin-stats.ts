import type { Handler } from "@netlify/functions";
import { eq, count } from "drizzle-orm";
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

    // Fetch user count
    const [userCountResult] = await db.select({ count: count() }).from(schema.users);
    
    return {
      statusCode: 200,
      body: JSON.stringify({
        totalUsers: userCountResult.count
      }),
      headers: { "Content-Type": "application/json" },
    };

  } catch (error: any) {
    console.error("Get admin stats error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error." }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
