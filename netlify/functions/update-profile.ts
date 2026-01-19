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
    const { robotColor, robotShape, robotSymbol } = JSON.parse(event.body || "{}");

    const db = getDbClient();

    const updatedUser = await db
      .update(schema.users)
      .set({
        robotColor,
        robotShape,
        robotSymbol,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.userId, userId))
      .returning();

    if (updatedUser.length === 0) {
      return {
        statusCode: 404,
        body: JSON.stringify({ message: "User not found." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ user: updatedUser[0] }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Update profile error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error updating profile.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
