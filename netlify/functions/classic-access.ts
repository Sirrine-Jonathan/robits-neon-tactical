import type { Handler } from "@netlify/functions";
import { eq } from "drizzle-orm";
import * as schema from "../../db/schema";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";
import { isClassicAllowed } from "../../src/game/classic/access";

// Secret Classic mode access check. The server is authoritative:
// the client only shows Classic after this returns allowed, and the
// response never reveals the allowlist or who else is on it.
export const handler: Handler = async (event) => {
  const json = (statusCode: number, body: unknown) => ({
    statusCode,
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
  });
  if (event.httpMethod !== "GET") return json(405, { allowed: false });
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader?.startsWith("Bearer ")) return json(401, { allowed: false });
  let userId: string;
  let username: string;
  try {
    const decoded = await verifyNeonToken(authHeader.split(" ")[1]);
    userId = decoded.userId;
    username = decoded.name || "";
  } catch {
    return json(401, { allowed: false });
  }
  try {
    const db = getDbClient();
    const me = (
      await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.userId, userId))
        .limit(1)
    )[0];
    if (me?.username) username = me.username;
  } catch {
    // Fall back to the token name claim.
  }
  return json(200, {
    allowed: isClassicAllowed(username, process.env.CLASSIC_ALLOWLIST),
  });
};
