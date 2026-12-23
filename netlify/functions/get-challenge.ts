import type { Handler } from "@netlify/functions";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { apiRateLimit, checkRateLimit, rateLimited } from "./utils/rateLimit";
import { fetchChallenge, challengeView } from "./utils/challengeDb";
import { challengeTargetInfo } from "./utils/challengeTarget";
import {
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

/**
 * Public challenge lookup for the landing page. Auth is optional:
 * a signed-in viewer gets isYours/acceptedByYou so the page can
 * route them; a logged-out viewer still sees the board, score, and
 * terms before being asked to log in. No user ids or emails leave
 * the server, only display names already shown in the match.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "GET") return json(405, { message: "Method Not Allowed" });
  const id = String(
    event.queryStringParameters?.id ||
      event.path.split("/").filter(Boolean).pop() ||
      ""
  );
  const burst = checkRateLimit(`challenge-view:${id}`, 120, 60_000);
  if (!burst.ok) return rateLimited(120, burst.retryAfterSec);
  try {
    const db = getDbClient();
    const viewerId = await requireAuth(event).catch(() => null);
    const rl = apiRateLimit(event, "get-challenge", 60, viewerId);
    if (rl.response) return rl.response;
    const row = await fetchChallenge(db, id);
    if (!row || !isInEnvironment(row, resolveGameEnvironment(event))) {
      // A challenge link only resolves in the environment it was
      // created in; share it from that deploy's URL.
      return json(404, { message: "That challenge link was not found." });
    }
    const target = await challengeTargetInfo(db, row);
    return json(200, { challenge: challengeView(row, viewerId, target) }, rl.headers);
  } catch (error: any) {
    console.error("Get challenge error:", error);
    return json(500, { message: "Internal Server Error" });
  }
};
