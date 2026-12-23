import type { Handler, HandlerResponse } from "@netlify/functions";
import { getDbClient } from "./utils/db";
import { fetchChallenge, challengeView } from "./utils/challengeDb";
import { challengeCardSvg } from "../../src/game/challengeCard";
import {
  isInEnvironment,
  resolveGameEnvironment,
} from "./utils/gameEnvironment";

/**
 * Share-card image for /challenge/<id>/card.svg: a 1200x630 SVG
 * rendered server-side from the stored final-match snapshot (same
 * board state the landing page draws through BoardGrid).
 */
export const handler: Handler = async (event): Promise<HandlerResponse> => {
  const parts = event.path.split("/").filter(Boolean);
  // /challenge/<id>/card.svg or /.netlify/functions/challenge-og?id=
  const id =
    event.queryStringParameters?.id ||
    (parts[parts.length - 1] === "card.svg" ? parts[parts.length - 2] : parts[parts.length - 1]) ||
    "";
  try {
    const db = getDbClient();
    const row = await fetchChallenge(db, id);
    if (!row || !isInEnvironment(row, resolveGameEnvironment(event))) {
      return {
        statusCode: 404,
        headers: { "Content-Type": "text/plain" },
        body: "Challenge not found",
      };
    }
    return {
      statusCode: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=3600",
      },
      body: challengeCardSvg(challengeView(row, null)),
    };
  } catch (error: any) {
    console.error("Challenge OG error:", error);
    return { statusCode: 500, headers: { "Content-Type": "text/plain" }, body: "Internal Server Error" };
  }
};
