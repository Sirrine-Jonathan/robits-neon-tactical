import type { Handler } from "@netlify/functions";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import {
  EMAIL_CHANGE_CODE_TTL_MS,
  EMAIL_CHANGE_MAX_ATTEMPTS,
  EMAIL_CHANGE_MAX_REQUESTS_PER_HOUR,
  authBaseFromJwks,
  emailChangeCodeMatches,
  emailSenderConfig,
  generateEmailChangeCode,
  hashEmailChangeCode,
  normalizeEmail,
  sendEmailChangeCode,
} from "./utils/emailChange";

/**
 * Robits' own email-change flow. Neon Managed Auth does not expose
 * Better Auth's user.changeEmail (the client call returns
 * "Change email is disabled"), so this function implements it:
 *
 * POST { action: "request", newEmail, password }
 *   Authenticated; current password re-verified server-side against
 *   Neon Auth sign-in; new address must be unused; a hashed,
 *   expiring, attempt-limited code is emailed to the NEW address.
 * POST { action: "confirm", code }
 *   Verifies the code, then updates neon_auth."user" (email +
 *   "emailVerified" = true, since the new address just proved
 *   ownership) and public.users.email in one batch.
 *
 * Sender: Resend via RESEND_API_KEY + EMAIL_FROM. Without them the
 * request action returns 503 and nothing is stored or changed.
 * Neon emailOtp cannot substitute: it only mails codes it generates
 * for verification of an existing account address, so it cannot
 * deliver our code to an arbitrary new address.
 *
 * Storage: email_change_requests (drizzle/0004_email-change.sql).
 * Pre-migration the function returns 503; no other flow depends on
 * the table.
 */

const GENERIC_CODE_ERROR = "That code did not work. Request a new one and try again.";
const CONFIG_ERROR =
  "Email change is not configured yet. Your address was not changed.";

const isMissingTable = (e: any) =>
  e?.code === "42P01" || /email_change_requests/.test(String(e?.message || ""));

const rowsOf = (result: any): any[] => result?.rows ?? result ?? [];

async function verifyCurrentPassword(
  currentEmail: string,
  password: string,
  origin: string | undefined
): Promise<boolean> {
  const base = authBaseFromJwks(process.env.NEON_AUTH_JWKS_URL);
  if (!base) return false;
  const trusted = ["https://robits.fun", "https://www.robits.fun", "https://dev--robits.netlify.app"];
  try {
    const res = await fetch(`${base}/sign-in/email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: origin && trusted.includes(origin) ? origin : "https://robits.fun",
      },
      body: JSON.stringify({ email: currentEmail, password }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });

  let body: any;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { message: "Invalid request body." });
  }

  const db = getDbClient();
  try {
    if (body.action === "request") {
      const newEmail = normalizeEmail(body.newEmail);
      const password = typeof body.password === "string" ? body.password : "";
      if (!newEmail || !password) {
        return json(400, { message: "Enter a valid new email and your current password." });
      }
      const sender = emailSenderConfig();
      if (!sender) return json(503, { message: CONFIG_ERROR });

      const current = rowsOf(
        await db.execute(
          sql`SELECT email FROM neon_auth."user" WHERE id = ${userId}::uuid LIMIT 1`
        )
      )[0];
      if (!current?.email) return json(404, { message: "Account not found." });
      if (newEmail === String(current.email).toLowerCase()) {
        return json(400, { message: "That is already your email address." });
      }

      const taken = rowsOf(
        await db.execute(sql`
          SELECT 1 AS hit FROM neon_auth."user"
            WHERE lower(email) = ${newEmail} AND id <> ${userId}::uuid
          UNION ALL
          SELECT 1 FROM users
            WHERE lower(email) = ${newEmail} AND user_id <> ${userId}
          LIMIT 1
        `)
      );
      if (taken.length > 0) {
        return json(400, { message: "That address cannot be used. Try another." });
      }

      const recent = rowsOf(
        await db.execute(sql`
          SELECT count(*)::int AS n FROM email_change_requests
          WHERE user_id = ${userId} AND created_at > now() - interval '1 hour'
        `)
      )[0];
      if ((recent?.n ?? 0) >= EMAIL_CHANGE_MAX_REQUESTS_PER_HOUR) {
        return json(429, { message: "Too many requests. Try again later." });
      }

      const origin = event.headers.origin || event.headers.Origin;
      if (!(await verifyCurrentPassword(String(current.email), password, origin))) {
        return json(401, { message: "Current password did not match. Email was not changed." });
      }

      const code = generateEmailChangeCode();
      const expiresAt = new Date(Date.now() + EMAIL_CHANGE_CODE_TTL_MS);
      await db.batch([
        db.execute(sql`
          UPDATE email_change_requests SET consumed_at = now()
          WHERE user_id = ${userId} AND consumed_at IS NULL
        `),
        db.execute(sql`
          INSERT INTO email_change_requests
            (id, user_id, new_email, code_hash, expires_at, attempts)
          VALUES (${randomUUID()}, ${userId}, ${newEmail},
                  ${hashEmailChangeCode(userId, newEmail, code)},
                  ${expiresAt.toISOString()}, 0)
        `),
      ]);

      const sent = await sendEmailChangeCode(sender, newEmail, code);
      if (!sent) {
        await db.execute(sql`
          UPDATE email_change_requests SET consumed_at = now()
          WHERE user_id = ${userId} AND consumed_at IS NULL
        `);
        return json(503, { message: CONFIG_ERROR });
      }
      return json(200, { ok: true, message: `Code sent to ${newEmail}.` });
    }

    if (body.action === "confirm") {
      const code = typeof body.code === "string" ? body.code.trim() : "";
      if (!/^\d{6}$/.test(code)) return json(400, { message: GENERIC_CODE_ERROR });

      const req = rowsOf(
        await db.execute(sql`
          SELECT id, new_email, code_hash, expires_at, attempts
          FROM email_change_requests
          WHERE user_id = ${userId} AND consumed_at IS NULL
          ORDER BY created_at DESC LIMIT 1
        `)
      )[0];
      if (
        !req ||
        new Date(req.expires_at).getTime() < Date.now() ||
        req.attempts >= EMAIL_CHANGE_MAX_ATTEMPTS
      ) {
        return json(400, { message: GENERIC_CODE_ERROR });
      }
      if (!emailChangeCodeMatches(userId, req.new_email, code, req.code_hash)) {
        await db.execute(sql`
          UPDATE email_change_requests SET attempts = attempts + 1 WHERE id = ${req.id}
        `);
        return json(400, { message: GENERIC_CODE_ERROR });
      }

      const taken = rowsOf(
        await db.execute(sql`
          SELECT 1 AS hit FROM neon_auth."user"
            WHERE lower(email) = ${req.new_email} AND id <> ${userId}::uuid
          UNION ALL
          SELECT 1 FROM users
            WHERE lower(email) = ${req.new_email} AND user_id <> ${userId}
          LIMIT 1
        `)
      );
      if (taken.length > 0) {
        return json(400, { message: "That address cannot be used. Try another." });
      }

      await db.batch([
        db.execute(sql`
          UPDATE neon_auth."user"
          SET email = ${req.new_email}, "emailVerified" = true, "updatedAt" = now()
          WHERE id = ${userId}::uuid
        `),
        db.execute(sql`
          UPDATE users SET email = ${req.new_email}, updated_at = now()
          WHERE user_id = ${userId}
        `),
        db.execute(sql`
          UPDATE email_change_requests SET consumed_at = now() WHERE id = ${req.id}
        `),
      ]);
      return json(200, { ok: true, email: req.new_email, emailVerified: true });
    }

    return json(400, { message: "Unknown action." });
  } catch (e: any) {
    if (isMissingTable(e)) return json(503, { message: CONFIG_ERROR });
    console.error("change-email error:", e);
    return json(500, { message: "Server error. Your address was not changed." });
  }
};
