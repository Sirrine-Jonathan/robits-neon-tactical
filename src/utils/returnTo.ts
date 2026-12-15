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
