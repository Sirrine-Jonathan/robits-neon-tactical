import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";
import { ROBOT_COLORS, ROBOT_SHAPES, ROBOT_SYMBOLS } from "../../constants";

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

  let appearance: { robotColor: string; robotShape: string; robotSymbol: string };
  try {
    const body: unknown = JSON.parse(event.body || "{}");
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid appearance");
    const { robotColor, robotShape, robotSymbol } = body as Record<string, unknown>;
    if (typeof robotColor !== "string" || !ROBOT_COLORS.some((color) => color.name === robotColor) ||
        typeof robotShape !== "string" || !ROBOT_SHAPES.includes(robotShape) ||
        typeof robotSymbol !== "string" || !ROBOT_SYMBOLS.includes(robotSymbol)) {
      throw new Error("Invalid appearance");
    }
    appearance = { robotColor, robotShape, robotSymbol };
  } catch {
    return {
      statusCode: 400,
      body: JSON.stringify({ message: "Invalid robot appearance." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const db = getDbClient();

    const updatedUser = await db
      .update(schema.users)
      .set({
        ...appearance,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.userId, userId))
      .returning({
        robotColor: schema.users.robotColor,
        robotShape: schema.users.robotShape,
        robotSymbol: schema.users.robotSymbol,
      });

    if (updatedUser.length === 0) {
      return {
        statusCode: 404,
        body: JSON.stringify({ message: "User not found." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    return {
      statusCode: 200,
      body: JSON.stringify({ user: {
        robotColor: updatedUser[0].robotColor,
        robotShape: updatedUser[0].robotShape,
        robotSymbol: updatedUser[0].robotSymbol,
      } }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Update profile failed");
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error updating profile.",
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
