import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, and, isNull, inArray } from "drizzle-orm";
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

    // Delete all defect reports by this user (the E2E account).
    const own = await db.delete(schema.defectReports)
      .where(eq(schema.defectReports.userId, userId))
      .returning({ id: schema.defectReports.id });

    // Sweep anonymous E2E leftovers too: older specs submitted the
    // exact test descriptions while logged out, so per-user cleanup
    // could never reach them (52 accumulated in admin). Only test
    // accounts (or the admin) may trigger the anonymous sweep, and
    // only exact test descriptions with no owner are removed.
    let anonymousDeleted = 0;
    const caller = (await db.select({ username: schema.users.username })
      .from(schema.users).where(eq(schema.users.userId, userId)).limit(1))[0];
    const isTestAccount = /^(bug_reporter_|rob_|auth_user_|host_|guest_)/.test(caller?.username ?? "")
      || caller?.username === "Enirrisky";
    if (isTestAccount) {
      const swept = await db.delete(schema.defectReports)
        .where(and(
          isNull(schema.defectReports.userId),
          inArray(schema.defectReports.description, ["E2E Test", "E2E Test Bug Report Description"])
        ))
        .returning({ id: schema.defectReports.id });
      anonymousDeleted = swept.length;
    }

    return {
      statusCode: 200,
      body: JSON.stringify({
        message: "Defect reports deleted successfully.",
        deleted: own.length,
        anonymousDeleted,
      }),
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
