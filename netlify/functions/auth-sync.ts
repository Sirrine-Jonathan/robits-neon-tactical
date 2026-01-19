import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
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

  // 1. Verify Token
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { statusCode: 401, body: JSON.stringify({ message: "Missing token" }) };
  }
  const token = authHeader.split(" ")[1];

  let userClaims;
  try {
    userClaims = await verifyNeonToken(token);
  } catch (e: any) {
    console.error("Token verification failed:", e);
    return { statusCode: 401, body: JSON.stringify({ message: "Invalid token", error: e.message || e }) };
  }

  const { sub: userId, email, name } = userClaims;

  try {
    const db = getDbClient();

    // 2. Check if user exists
    const existingUser = await db.select().from(schema.users).where(eq(schema.users.userId, userId)).limit(1);

    if (existingUser.length > 0) {
      // User exists, return profile
      return {
        statusCode: 200,
        body: JSON.stringify({ user: existingUser[0] }),
      };
    }

    // 3. Create new user
    let username = name || email.split("@")[0];
    let attempts = 0;
    
    // Ensure unique username
    while (true) {
        try {
            const finalUsername = attempts === 0 ? username : `${username}${Math.floor(Math.random() * 1000)}`;
            const newUser = await db.insert(schema.users).values({
                userId: userId,
                email: email,
                username: finalUsername,
                isPremiumUser: false,
                robotColor: "cyan",
                robotShape: "default",
                robotSymbol: "default"
            }).returning();

            return {
                statusCode: 201,
                body: JSON.stringify({ user: newUser[0] }),
            };
        } catch (e: any) {
            if (e.code === "23505" && e.detail?.includes("username")) { // Unique constraint violation on username
                attempts++;
                if (attempts > 10) throw new Error("Could not generate unique username");
                continue; 
            }
             // If email exists but userId doesn't, that's a problem (should match sub). 
             // But for now assume sub is unique.
            throw e;
        }
    }

  } catch (error: any) {
    console.error("Auth sync error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Server error", error: error.message }),
    };
  }
};
