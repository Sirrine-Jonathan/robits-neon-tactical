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

  // Only allow this in test environments or if explicitly enabled
  // For now, we rely on the fact that this is a "hidden" endpoint, 
  // but ideally we'd check process.env.NODE_ENV === 'test' or similar.
  // Since we are running E2E on the "live" dev server, we'll just require auth.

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
    
    // Delete all defect reports by this user
    await db.delete(schema.defectReports).where(eq(schema.defectReports.userId, userId));

    return {
      statusCode: 200,
      body: JSON.stringify({ message: "Defect reports deleted successfully." }),
      headers: { "Content-Type": "application/json" },
    };
  } catch (error: any) {
    console.error("Delete defect error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Internal Server Error." }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
