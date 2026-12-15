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
