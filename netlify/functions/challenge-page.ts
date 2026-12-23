import type { Handler, HandlerResponse } from "@netlify/functions";
import { getDbClient } from "./utils/db";
import { fetchChallenge, challengeView } from "./utils/challengeDb";
import { challengeTargetInfo } from "./utils/challengeTarget";
import { injectChallengeMeta } from "../../src/game/challengeCard";
import {
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

/**
 * Serves /challenge/<id> (see netlify.toml redirect): the SPA shell
 * with per-challenge Open Graph / Twitter metadata injected
 * server-side, so link previews show the actual final board, score,
 * and winner. Browsers get the same shell and boot the landing
 * page; crawlers read the meta tags. Unknown ids fall through to
 * the plain shell, where the landing page shows the not-found state.
 */
export const handler: Handler = async (event): Promise<HandlerResponse> => {
  const parts = event.path.split("/").filter(Boolean);
  const id = parts[parts.length - 1] || "";
  const origin = (() => {
    try {
      return new URL(event.rawUrl || "").origin;
    } catch {
      const host = event.headers.host || event.headers.Host || "robits.fun";
      return `https://${host}`;
    }
  })();

  let shell: string | null = null;
  try {
    const response = await fetch(`${origin}/index.html`, {
      headers: { "x-robits-challenge-shell": "1" },
    });
    if (response.ok) shell = await response.text();
  } catch { /* fall through to redirect below */ }
  if (!shell) {
    return {
      statusCode: 302,
      headers: { Location: `/?challenge=${encodeURIComponent(id)}` },
      body: "",
    };
  }

  try {
    const db = getDbClient();
    const row = await fetchChallenge(db, id);
    // Cross-environment links get the plain shell (the landing
    // page then shows not-found), never another deploy's board.
    if (row && isInEnvironment(row, resolveGameEnvironment(event))) {
      const target = await challengeTargetInfo(db, row);
      shell = injectChallengeMeta(shell, challengeView(row, null, target), origin);
    }
  } catch (error) {
    // Meta injection is best-effort; the landing page must still load.
    console.error("Challenge meta injection failed:", error);
  }
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
    body: shell,
  };
};
