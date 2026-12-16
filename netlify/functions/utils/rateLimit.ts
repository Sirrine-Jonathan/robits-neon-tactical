/** Best-effort per-instance rate limiter (Netlify functions are stateless;
 * this blunts bursts, it is not a distributed quota). */
const buckets = new Map<string, number[]>();
export function checkRateLimit(key: string, limit: number, windowMs = 60_000): { ok: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    return { ok: false, remaining: 0, retryAfterSec: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)) };
  }
  hits.push(now);
  buckets.set(key, hits);
  return { ok: true, remaining: limit - hits.length, retryAfterSec: 0 };
}
export function rateLimited(limit: number, retryAfterSec: number) {
  return {
    statusCode: 429,
    body: JSON.stringify({ message: "Rate limit exceeded. Slow down and retry later." }),
    headers: { "Content-Type": "application/json", "Retry-After": String(retryAfterSec),
      "X-RateLimit-Limit": String(limit), "X-RateLimit-Remaining": "0" },
  };
}

/** True when the request arrived via the documented /api/* routes
 * (as opposed to the web app's /.netlify/functions/* calls). */
export function isApiRequest(event: any): boolean {
  const path = String(event?.path || "");
  if (path === "/api" || path.startsWith("/api/")) return true;
  try {
    const pathname = new URL(String(event?.rawUrl || "")).pathname;
    return pathname === "/api" || pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

function clientIp(event: any): string {
  const headers = event?.headers || {};
  const direct =
    headers["x-nf-client-connection-ip"] || headers["X-Nf-Client-Connection-Ip"];
  if (direct) return String(direct);
  const forwarded = headers["x-forwarded-for"] || headers["X-Forwarded-For"];
  if (forwarded) return String(forwarded).split(",")[0].trim();
  return "anonymous";
}

/**
 * Server-enforced per-account (fallback: per-IP) budget for documented
 * /api handlers, applied after auth. Non-/api calls (the web app) are
 * unaffected. Returns a 429 response to send, or headers to merge into
 * the success response.
 */
export function apiRateLimit(
  event: any,
  endpoint: string,
  limitPerMinute: number,
  userId?: string | null
): { response: ReturnType<typeof rateLimited> | null; headers: Record<string, string> } {
  if (!isApiRequest(event)) return { response: null, headers: {} };
  const key = `api:${endpoint}:${userId || clientIp(event)}`;
  const rl = checkRateLimit(key, limitPerMinute);
  if (!rl.ok) {
    return {
      response: rateLimited(limitPerMinute, rl.retryAfterSec),
      headers: {
        "X-RateLimit-Limit": String(limitPerMinute),
        "X-RateLimit-Remaining": "0",
      },
    };
  }
  return {
    response: null,
    headers: {
      "X-RateLimit-Limit": String(limitPerMinute),
      "X-RateLimit-Remaining": String(rl.remaining),
    },
  };
}
