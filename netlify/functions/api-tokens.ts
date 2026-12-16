import type { Handler } from "@netlify/functions";
import { sql } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { generateToken, hashToken, normalizeScopes } from "./utils/apiTokens";

/**
 * Personal API token management. Session (Neon JWT) only:
 * requireAuth denies API-token auth for this endpoint, so a token
 * can never create/list/revoke tokens.
 *   GET    list your tokens (metadata only, never hashes/plaintext)
 *   POST   {name, scopes?, expiresInDays?} -> {token shown once, ...}
 *   DELETE {id} revoke
 */
export const handler: Handler = async (event) => {
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });
  const db = getDbClient();
  try {
    if (event.httpMethod === "GET") {
      const result: any = await db.execute(sql`
        select id, name, scopes, expires_at, last_used_at, created_at, revoked_at
        from api_tokens where user_id = ${userId} order by created_at desc
      `);
      const rows = Array.isArray(result) ? result : result?.rows ?? [];
      return json(200, {
        tokens: rows.map((r: any) => ({
          id: r.id, name: r.name,
          scopes: String(r.scopes || "").split(",").filter(Boolean),
          expiresAt: r.expires_at, lastUsedAt: r.last_used_at,
          createdAt: r.created_at, revokedAt: r.revoked_at,
        })),
      });
    }
    if (event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      const name = String(body.name || "").trim().slice(0, 80);
      if (!name) return json(400, { message: "Token name is required." });
      const scopes = normalizeScopes(body.scopes);
      const days = Number(body.expiresInDays);
      const expiresAt = Number.isFinite(days) && days > 0
        ? new Date(Date.now() + Math.min(days, 3650) * 86400_000)
        : null;
      const token = generateToken();
      const result: any = await db.execute(sql`
        insert into api_tokens (user_id, name, token_hash, scopes, expires_at)
        values (${userId}, ${name}, ${hashToken(token)}, ${scopes.join(",")}, ${expiresAt})
        returning id, created_at
      `);
      const row = (Array.isArray(result) ? result : result?.rows ?? [])[0];
      return json(201, {
        id: row?.id, name, scopes, expiresAt,
        token,
        message: "Copy this token now. It is shown once and stored only as a hash.",
      });
    }
    if (event.httpMethod === "DELETE") {
      const body = JSON.parse(event.body || "{}");
      if (!body.id) return json(400, { message: "Token id is required." });
      await db.execute(sql`
        update api_tokens set revoked_at = now()
        where id = ${body.id} and user_id = ${userId} and revoked_at is null
      `);
      return json(200, { revoked: true });
    }
    return json(405, { message: "Method Not Allowed" });
  } catch (error: any) {
    const code = error?.code ?? error?.cause?.code;
    if (code === "42P01") {
      return json(503, { message: "API tokens are not set up yet. Run migration drizzle/0007_api-tokens.sql." });
    }
    console.error("api-tokens error", error);
    return json(500, { message: "Could not manage API tokens." });
  }
};
