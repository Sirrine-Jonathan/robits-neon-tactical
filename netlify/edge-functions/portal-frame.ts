// Portal guest mode (/play) is embedded in game-portal iframes,
// so it must not carry the site-wide X-Frame-Options: DENY or
// frame-ancestors 'none'. Netlify header rules merge instead of
// overriding, so this edge function strips/replaces them for
// /play only; every other route keeps the deny headers.
//
// Framing is restricted to the known portal origins we plan to
// submit to (itch.io, CrazyGames, Coolmath Games, Armor Games)
// plus 'self' for our own embed checks. Add a portal here only
// when its submission is approved; do not widen back to *.
// frame-ancestors is checked against every ancestor, so itch
// needs both the project-page hosts and its HTML-build hosts,
// and CrazyGames needs its iOS app origin (capacitor scheme).
export const PORTAL_FRAME_ANCESTORS = [
  "'self'",
  "https://itch.io",
  "https://*.itch.io",
  "https://html-classic.itch.zone",
  "https://html.itch.zone",
  "https://crazygames.com",
  "https://*.crazygames.com",
  "capacitor://app.crazygames.com",
  "https://coolmathgames.com",
  "https://*.coolmathgames.com",
  "https://armorgames.com",
  "https://*.armorgames.com",
].join(" ");

// Replace only the frame-ancestors directive, preserving every
// other directive in an upstream CSP. Appends the directive when
// the upstream policy has none.
function withPortalFrameAncestors(csp: string): string {
  const directives = csp
    .split(";")
    .map((directive) => directive.trim())
    .filter((directive) => directive !== "" && !/^frame-ancestors(\s|$)/i.test(directive));
  directives.push(`frame-ancestors ${PORTAL_FRAME_ANCESTORS}`);
  return directives.join("; ");
}

export default async (
  _request: Request,
  context: { next: () => Promise<Response> },
): Promise<Response> => {
  const response = await context.next();
  const headers = new Headers(response.headers);
  headers.delete("x-frame-options");
  const reportOnly = headers.get("content-security-policy-report-only");
  if (reportOnly) {
    headers.set("content-security-policy-report-only", withPortalFrameAncestors(reportOnly));
  }
  // Patch an enforced upstream CSP in place so its other
  // directives (default-src, script-src, object-src, ...) stay
  // enforced on /play; only set a frame-ancestors-only policy
  // when upstream sent no enforced CSP at all.
  const enforced = headers.get("content-security-policy");
  headers.set(
    "content-security-policy",
    enforced ? withPortalFrameAncestors(enforced) : `frame-ancestors ${PORTAL_FRAME_ANCESTORS}`,
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

export const config = { path: "/play" };
