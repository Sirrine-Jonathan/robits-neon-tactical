/**
 * Where to send someone after login/register. Invite links land on
 * /game/<id> while logged out; ProtectedRoute stashes that location
 * in router state, and ?next= works for plain links. Only same-site
 * paths are honored, so a crafted link cannot bounce a freshly
 * logged-in user off-site.
 */
export function safeReturnPath(state: unknown, search = ""): string {
  const from = (state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const candidate =
    from?.pathname && typeof from.pathname === "string"
      ? `${from.pathname}${from.search || ""}`
      : new URLSearchParams(search).get("next") || "";
  if (
    candidate.startsWith("/") &&
    !candidate.startsWith("//") &&
    !candidate.startsWith("/login") &&
    !candidate.startsWith("/register")
  ) {
    return candidate;
  }
  return "/lobby";
}

const UNLOCK_RETURN_SOURCES = new Set([
  "results",
  "profile",
  "bot_seed",
  "instagram",
  "itch",
  "agent",
  "reshare",
  "direct",
]);

/**
 * Stricter validator for the destination that survives Stripe
 * Checkout. Unlike the general login return above, only the two
 * destinations a locked account is sent to unlock for are honored:
 * a challenge link (/challenge/<id>, optionally carrying a known
 * analytics source) and a match invite link (/game/<id>). Anything
 * else, including other same-site paths, absolute/protocol-relative
 * URLs, encoded separators, extra query parameters, and fragments,
 * returns null so checkout falls back to the plain unlock page.
 * The server applies this same check before embedding `next` in the
 * Stripe success/cancel URLs, so a crafted value can never turn the
 * payment return into an open redirect.
 */
export function safeUnlockReturnPath(candidate: unknown): string | null {
  if (typeof candidate !== "string" || !candidate || candidate.length > 200) return null;
  if (/[\s\\#]/.test(candidate) || candidate.includes("%")) return null;
  const match = /^\/(challenge|game)\/([A-Za-z0-9_-]{1,64})(?:\?source=([a-z_]+))?$/.exec(candidate);
  if (!match) return null;
  const [, kind, id, source] = match;
  if (source && (kind !== "challenge" || !UNLOCK_RETURN_SOURCES.has(source))) return null;
  return source ? `/${kind}/${id}?source=${source}` : `/${kind}/${id}`;
}
