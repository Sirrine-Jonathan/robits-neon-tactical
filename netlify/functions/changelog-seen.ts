import type { Handler } from "@netlify/functions";
import { requireAuth, json } from "./utils/requireAuth";
import { getDbClient } from "./utils/db";
import { apiRateLimit } from "./utils/rateLimit";
import { markChangelogSeen } from "./utils/changelog";
import {
  PRODUCTION_ENVIRONMENT,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";
import { CURRENT_CHANGELOG_VERSION } from "../../src/changelog";

/**
 * POST /api/changelog-seen { version }
 *
 * Records that the signed-in player dismissed the What's new
 * modal for `version` (the newest entry they were shown).
 *
 * Production only, by server-side environment: accounts and the
 * database are shared across dev/previews, so a preview dismissal
 * must never consume the production announcement. Non-production
 * calls answer 200 with marked:false and write nothing, which
 * keeps the dev preview flag safe to exercise end to end.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") {
    return json(405, { message: "Method Not Allowed" });
  }

  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });

  const rl = apiRateLimit(event, "changelog-seen", 20, userId);
  if (rl.response) return rl.response;

  let version: unknown;
  try {
    version = JSON.parse(event.body || "{}")?.version;
  } catch {
    return json(400, { message: "Invalid JSON body." });
  }

  if (resolveGameEnvironment(event) !== PRODUCTION_ENVIRONMENT) {
    return json(
      200,
      {
        marked: false,
        reason: "preview",
        changelogVersion: CURRENT_CHANGELOG_VERSION,
      },
      rl.headers
    );
  }

  try {
    const recorded = await markChangelogSeen(getDbClient(), userId, version);
    if (recorded === null) {
      return json(400, { message: "Invalid changelog version." });
    }
    return json(
      200,
      { marked: true, lastSeenChangelogVersion: recorded },
      rl.headers
    );
  } catch (error: any) {
    console.error("Changelog seen error:", error);
    return json(500, { message: "Server error" });
  }
};
