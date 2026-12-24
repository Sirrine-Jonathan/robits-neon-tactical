import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { ilike } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { apiRateLimit } from "./utils/rateLimit";
import { fetchHiddenUserIds } from "./utils/blocks";

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") {
    return {
      statusCode: 405,
      body: JSON.stringify({ message: "Method Not Allowed" }),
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
    const decoded: any = await verifyNeonToken(token);
    assertTokenScope(decoded, "search-users", event.httpMethod || "GET");
    userId = decoded.userId;
  } catch (error) {
    return {
      statusCode: 401,
      body: JSON.stringify({ message: "Unauthorized. Invalid token." }),
      headers: { "Content-Type": "application/json" },
    };
  }

  const rl = apiRateLimit(event, "search-users", 30, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();
    const locked = await lockedResponseIfLocked(db, userId);
    if (locked) return locked;
    const query = event.queryStringParameters?.q;

    if (!query || query.length < 2) {
      return {
        statusCode: 200,
        body: JSON.stringify({ users: [] }),
        headers: { "Content-Type": "application/json" },
      };
    }

    // Search for users with username matching the query
    // distinct limit to avoid leaking too much info or performance hits
    const foundUsers = await db.query.users.findMany({
      where: ilike(schema.users.username, `%${query}%`),
      columns: {
        userId: true,
        username: true,
      },
      limit: 25,
    });
    // Blocked operators (either direction) are not searchable.
    const hiddenIds = await fetchHiddenUserIds(db, userId);
    const visibleUsers = foundUsers
      .filter((u) => !hiddenIds.has(u.userId))
      .slice(0, 10);

    return {
      statusCode: 200,
      body: JSON.stringify({ users: visibleUsers }),
      headers: { "Content-Type": "application/json", ...rl.headers },
    };

  } catch (error: any) {
    console.error("Search users error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: "Internal Server Error searching users.",
        error: error.message,
      }),
      headers: { "Content-Type": "application/json" },
    };
  }
};
