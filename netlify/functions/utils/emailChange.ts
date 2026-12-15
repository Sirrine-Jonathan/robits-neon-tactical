import { createHash, randomInt, timingSafeEqual } from "node:crypto";

export const EMAIL_CHANGE_CODE_TTL_MS = 10 * 60 * 1000;
export const EMAIL_CHANGE_MAX_ATTEMPTS = 5;
export const EMAIL_CHANGE_MAX_REQUESTS_PER_HOUR = 3;

export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function generateEmailChangeCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Codes are never stored in plaintext; hash binds code to user + target. */
export function hashEmailChangeCode(userId: string, newEmail: string, code: string): string {
  return createHash("sha256").update(`${userId}:${newEmail}:${code}`).digest("hex");
}

export function emailChangeCodeMatches(
  userId: string,
  newEmail: string,
  code: string,
  expectedHash: string
): boolean {
  const actual = Buffer.from(hashEmailChangeCode(userId, newEmail, code), "hex");
  let expected: Buffer;
  try {
    expected = Buffer.from(expectedHash, "hex");
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Derive Better Auth base URL from the JWKS URL env var. */
export function authBaseFromJwks(jwksUrl: string | undefined): string | null {
  if (!jwksUrl) return null;
  const marker = "/.well-known/jwks.json";
  const idx = jwksUrl.indexOf(marker);
  return idx > 0 ? jwksUrl.slice(0, idx) : null;
}

export interface EmailSenderConfig {
  apiKey: string;
  from: string;
}

export function emailSenderConfig(
  env: NodeJS.ProcessEnv = process.env
): EmailSenderConfig | null {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  return apiKey && from ? { apiKey, from } : null;
}

export async function sendEmailChangeCode(
  config: EmailSenderConfig,
  to: string,
  code: string,
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  const res = await fetchFn("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: config.from,
      to: [to],
      subject: "Confirm your new Robits email address",
      text:
        `Your Robits email-change code is ${code}. ` +
        `It expires in 10 minutes. If you did not request this, ignore this email; ` +
        `your address will not change.`,
    }),
  });
  return res.ok;
}
