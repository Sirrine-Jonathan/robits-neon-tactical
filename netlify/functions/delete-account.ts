import type { Handler } from "@netlify/functions";
import { eq } from "drizzle-orm";
import * as schema from "../../db/schema";
import { verifyNeonToken } from "./utils/auth";
import { assertTokenScope } from "./utils/apiTokens";
import { getDbClient } from "./utils/db";
import { apiRateLimit } from "./utils/rateLimit";
import { confirmationMatches, deleteAccount } from "./utils/accountDeletion";

/**
 * POST /.netlify/functions/delete-account
 * Body: { confirmUsername: string }
 *
 * Self-service account deletion. Session auth only (API tokens are
 * denied): the signed-in user deletes their own account after typing
 * their exact callsign. There is no way to target another account;
 * the user id comes from the verified token, never the body.
 */
const json = (statusCode: number, body: unknown, headers: Record<string, string> = {}) => ({
  statusCode,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", ...headers },
});

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { message: "Method Not Allowed" });
  }

  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return json(401, { message: "Unauthorized. Missing token." });
  }

  let userId: string;
  try {
    const decoded = await verifyNeonToken(authHeader.split(" ")[1]);
    userId = decoded.userId;
    assertTokenScope(decoded as any, "delete-account", event.httpMethod || "POST");
  } catch (error: any) {
    if (error?.statusCode === 403) return json(403, { message: error.message });
    return json(401, { message: "Unauthorized. Invalid token." });
  }

  const rl = apiRateLimit(event, "delete-account", 5, userId);
  if (rl.response) return rl.response;

  let confirmUsername: unknown;
  try {
    confirmUsername = JSON.parse(event.body || "{}")?.confirmUsername;
  } catch {
    return json(400, { message: "Bad Request: invalid JSON." });
  }

  try {
    const db = getDbClient();
    const user = (
      await db.select().from(schema.users).where(eq(schema.users.userId, userId)).limit(1)
    )[0];
    if (!user) {
      return json(404, { message: "Account not found." });
    }
    if (!confirmationMatches(confirmUsername, user.username)) {
      return json(400, {
        message: "Type your exact callsign to confirm account deletion.",
        code: "confirmation_mismatch",
      });
    }

    await deleteAccount(db, {
      userId,
      username: user.username,
      email: user.email,
    });

    return json(200, { deleted: true }, rl.headers);
  } catch (error) {
    console.error("Delete account error:", error);
    return json(500, { message: "Server error. Your account was not deleted." });
  }
};
