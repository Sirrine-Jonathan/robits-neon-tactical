import type { Handler } from "@netlify/functions";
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

  let userId: string | null = null;
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    try {
      const token = authHeader.split(" ")[1];
      const decoded = await verifyNeonToken(token);
      userId = decoded.userId;
    } catch (e) {
      console.warn("Invalid token in defect report, proceeding as anonymous.");
    }
  }

  try {
    const { description, stepsToReproduce, gameId } = JSON.parse(event.body || "{}");

    if (!description) {
      return {
        statusCode: 400,
        body: JSON.stringify({ message: "Description is required." }),
        headers: { "Content-Type": "application/json" },
      };
    }

    const db = getDbClient();
    await db.insert(schema.defectReports).values({
      userId,
      description,
      stepsToReproduce,
      gameId: gameId ? parseInt(gameId) : null,
    });

    return {
      statusCode: 201,
      body: JSON.stringify({ message: "Defect report submitted successfully." }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Submit defect error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error." }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
