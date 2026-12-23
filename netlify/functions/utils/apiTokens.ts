import { createHash, randomBytes } from "crypto";
import { sql } from "drizzle-orm";
import { getDbClient } from "./db";

/**
 * Personal API tokens for headless bots. Chosen over full OAuth for
 * now (OAuth is a future option): a signed-in user creates a named,
 * scoped, optionally expiring token in Profile > Settings; the
 * plaintext (robits_pat_...) is shown once and only its SHA-256
 * hash is stored. /api accepts `Authorization: Bearer robits_pat_...`
 * or a Neon JWT, with the same rate limits and error shapes.
 *
 * Scopes: read (list/state/notifications/profile/search/friends list),
 * play (create/join/start/submit/play again/leave), social (friends add,
 * invite). Tokens can never change email/password/username, manage
 * tokens or webhooks, upload images, or block/unblock users,
 * regardless of scopes.
 */
export const TOKEN_PREFIX = "robits_pat_";
export const TOKEN_SCOPES = ["read", "play", "social"] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];

export const isApiToken = (token: string) => token.startsWith(TOKEN_PREFIX);
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function generateToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

export function normalizeScopes(input: unknown): TokenScope[] {
  const list = Array.isArray(input) ? input : [];
  const scopes = TOKEN_SCOPES.filter((s) => list.includes(s));
  return scopes.length ? scopes : ["read", "play"];
}

export interface VerifiedApiToken {
  userId: string;
  scopes: TokenScope[];
  tokenId: string;
}

/** Verify a PAT; updates last_used_at best-effort. Throws on invalid. */
export async function verifyApiToken(token: string): Promise<VerifiedApiToken> {
  const db = getDbClient();
  let rows: any[];
  try {
    const result: any = await db.execute(sql`
      select id, user_id, scopes, expires_at, revoked_at
      from api_tokens where token_hash = ${hashToken(token)} limit 1
    `);
    rows = Array.isArray(result) ? result : result?.rows ?? [];
  } catch (error: any) {
    const code = error?.code ?? error?.cause?.code;
    if (code === "42P01") throw new Error("API tokens are not set up yet (migration 0007).");
    throw error;
  }
  const row = rows[0];
  if (!row || row.revoked_at) throw new Error("Invalid API token.");
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    throw new Error("API token expired.");
  }
  db.execute(sql`update api_tokens set last_used_at = now() where id = ${row.id}`)
    .catch(() => { /* best effort */ });
  return {
    userId: row.user_id,
    scopes: String(row.scopes || "read,play").split(",").filter(Boolean) as TokenScope[],
    tokenId: row.id,
  };
}

/** Scope required for an endpoint name, or "deny" for token auth. */
export function scopeForEndpoint(name: string, method = "GET"): TokenScope | "deny" | null {
  if ([
    "change-email", "change-username", "upload-profile-image",
    "webhooks", "api-tokens", "email-settings", "push-subscriptions",
    "auth-sync", "account-unlock", "delete-account", "blocks",
  ].includes(name)) return "deny";
  if (["list-games", "get-game-state", "get-notifications", "get-profile-stats", "search-users", "get-game-info"].includes(name)) return "read";
  if (name === "friends") return method === "GET" ? "read" : "social";
  if (name === "invite-player") return "social";
  if ([
    "create-game", "join-game", "start-game", "submit-moves", "manage-bots",
    "create-rematch", "rematch-opt-in", "leave-game", "terminate-game",
  ].includes(name)) return "play";
  return null;
}

/** Throws a 403-shaped error when a PAT lacks the endpoint scope. */
export function assertTokenScope(
  decoded: { authKind?: string; scopes?: string[] } | null | undefined,
  endpoint: string,
  method = "GET"
): void {
  if (!decoded || decoded.authKind !== "api-token") return;
  const required = scopeForEndpoint(endpoint, method);
  if (required === "deny") {
    throw Object.assign(
      new Error("API tokens cannot perform this action. Use a signed-in session."),
      { statusCode: 403 }
    );
  }
  if (required && !(decoded.scopes ?? []).includes(required)) {
    throw Object.assign(
      new Error(`API token lacks the "${required}" scope for ${endpoint}.`),
      { statusCode: 403 }
    );
  }
}
