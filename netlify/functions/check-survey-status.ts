import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and } from "drizzle-orm";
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

  const surveyId = event.queryStringParameters?.surveyId;
  if (!surveyId) {
    return {
      statusCode: 400,
      body: JSON.stringify({ message: "Survey ID is required." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  try {
    const token = authHeader.split(" ")[1];
    const decoded = await verifyNeonToken(token);
    const userId = decoded.userId;

    const db = getDbClient();
    const existing = await db.query.feedback.findFirst({
        where: and(
            eq(schema.feedback.userId, userId),
            eq(schema.feedback.surveyId, surveyId)
        )
    });

    return {
      statusCode: 200,
      body: JSON.stringify({ completed: !!existing }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Check survey status error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error." }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
