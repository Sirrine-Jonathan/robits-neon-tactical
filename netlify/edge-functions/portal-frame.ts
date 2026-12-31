// Portal guest mode (/play) is embedded in game-portal iframes,
// so it must not carry the site-wide X-Frame-Options: DENY or
// frame-ancestors 'none'. Netlify header rules merge instead of
// overriding, so this edge function strips/replaces them for
// /play only; every other route keeps the deny headers.
export default async (
  _request: Request,
  context: { next: () => Promise<Response> }
): Promise<Response> => {
  const response = await context.next();
  const headers = new Headers(response.headers);
  headers.delete("x-frame-options");
  const csp = headers.get("content-security-policy-report-only");
  if (csp) {
    headers.set(
      "content-security-policy-report-only",
      csp.replace("frame-ancestors 'none'", "frame-ancestors *")
    );
  }
  headers.set("content-security-policy", "frame-ancestors *");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

export const config = { path: "/play" };
