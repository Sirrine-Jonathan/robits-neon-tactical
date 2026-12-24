import type { Handler } from "@netlify/functions";
import * as schema from "../../db/schema";
import { eq, sql } from "drizzle-orm";
import { verifyNeonToken } from "./utils/auth";
import { getDbClient } from "./utils/db";
import { apiRateLimit } from "./utils/rateLimit";
import { fetchEntitlement, markNewAccountEntitlement } from "./utils/entitlement";
import {
  fetchLastSeenChangelogVersion,
  markNewAccountChangelogSeen,
} from "./utils/changelog";
import { CURRENT_CHANGELOG_VERSION } from "../../src/changelog";
import { fetchRobotAppearance } from "./utils/profileImagesDb";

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
  const rl = apiRateLimit(event, "auth-sync", 20, userId);
  if (rl.response) return rl.response;

  try {
    const db = getDbClient();

    // 2. Check if user exists
    const existingUser = await db.select().from(schema.users).where(eq(schema.users.userId, userId)).limit(1);

    if (existingUser.length > 0) {
      // Keep the mirrored email in step with Neon Auth after a
      // completed email change. A unique-email conflict means the
      // new address belongs to another row; keep the old mirror
      // rather than failing sign-in.
      let profile = existingUser[0];
      if (email && profile.email !== email) {
        try {
          const updated = await db.update(schema.users)
            .set({ email, updatedAt: new Date() })
            .where(eq(schema.users.userId, userId))
            .returning();
          if (updated[0]) profile = updated[0];
        } catch (e: any) {
          if (e.code !== "23505") throw e;
          console.error("Email mirror update skipped (address in use).");
        }
      }
      const entitlement = await fetchEntitlement(db, userId);
      // What's new state rides along with the profile. A changelog
      // read failure must never block sign-in: report null and the
      // client shows the newest entry once on production.
      let lastSeenChangelogVersion: number | null = null;
      try {
        lastSeenChangelogVersion = await fetchLastSeenChangelogVersion(db, userId);
      } catch (e) {
        console.error("Changelog version read failed:", e);
      }
      // Database is the source of truth for robot appearance:
      // the client overwrites its localStorage cache from this
      // on sign-in / session restore (arcade included).
      const { appearance, available } = await fetchRobotAppearance(db, userId);
      return {
        statusCode: 200,
        body: JSON.stringify({ user: { ...profile, ...appearance, appearanceAvailable: available, accountUnlocked: entitlement.unlocked, unlockGateEnabled: entitlement.gateEnabled, lastSeenChangelogVersion, changelogVersion: CURRENT_CHANGELOG_VERSION } }),
        headers: { "Content-Type": "application/json", ...rl.headers },
      };
    }

    // 3. A still-valid JWT from a deleted account must not resurrect
    // a profile: only create when the Neon Auth user still exists.
    try {
      const authRows: any = await db.execute(
        sql`SELECT 1 AS hit FROM neon_auth."user" WHERE id = ${userId}::uuid LIMIT 1`
      );
      const rows = Array.isArray(authRows) ? authRows : authRows?.rows ?? [];
      if (rows.length === 0) {
        return {
          statusCode: 401,
          body: JSON.stringify({ message: "Account no longer exists." }),
          headers: { "Content-Type": "application/json" },
        };
      }
    } catch (e: any) {
      // Pre-Neon-Auth-schema databases: fall through to creation.
      if ((e?.code ?? e?.cause?.code) !== "42P01") throw e;
    }

    // 4. Create new user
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
                isPremiumUser: false
            }).returning();

            // New accounts start locked when the unlock gate is on
            // (arcade/tutorial free); created while it is off, they are
            // grandfathered. API/WebMCP signups sync through here too.
            await markNewAccountEntitlement(db, userId);
            const entitlement = await fetchEntitlement(db, userId);
            // New accounts start current on the changelog: no
            // announcements for releases that predate the account.
            // Failure only means one modal later; never block signup.
            let lastSeenChangelogVersion: number | null = null;
            try {
                lastSeenChangelogVersion = await markNewAccountChangelogSeen(db, userId);
            } catch (e) {
                console.error("Changelog version stamp failed:", e);
            }
            const { appearance, available } = await fetchRobotAppearance(db, userId);
            return {
                statusCode: 201,
                body: JSON.stringify({ user: { ...newUser[0], ...appearance, appearanceAvailable: available, accountUnlocked: entitlement.unlocked, unlockGateEnabled: entitlement.gateEnabled, lastSeenChangelogVersion, changelogVersion: CURRENT_CHANGELOG_VERSION } }),
                headers: { "Content-Type": "application/json", ...rl.headers },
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
