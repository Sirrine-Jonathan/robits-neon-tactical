import { createHash, randomBytes } from "crypto";
import { sql } from "drizzle-orm";
import {
  INVITE_CODE_ALPHABET,
  INVITE_CODE_BATCH_SIZE,
  UNLOCK_COPY,
  normalizeInviteBatchSize,
  isUnlockFlagEnabled,
  normalizeInviteCode,
  resolveEntitlement,
  type Entitlement,
} from "../../../src/accountUnlock";

/**
 * Server-side account entitlement (migration drizzle/0009_account-unlock.sql).
 *
 * Entitlement columns on `users` are read/written with raw SQL, like the
 * profile-image columns, so declaring them in db/schema.ts cannot break
 * every select() from users before the migration runs. When the columns
 * are absent the gate fails open (see resolveEntitlement): enable
 * ACCOUNT_UNLOCK_ENABLED only after the migration, Stripe keys, and the
 * webhook are configured.
 *
 * Unlock sources: 'grandfathered' (account predates the gate), 'stripe'
 * (webhook-confirmed payment), 'invite' (single-use admin-issued code).
 * A refund or dispute sets account_unlocked=false, source='revoked'.
 */

export function accountUnlockGateEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return isUnlockFlagEnabled(env.ACCOUNT_UNLOCK_ENABLED);
}

function isMissingEntitlementSchemaError(error: any): boolean {
  const code = error?.code ?? error?.cause?.code;
  if (code === "42703" || code === "42P01") return true; // undefined column/table
  const message = String(error?.message ?? error?.cause?.message ?? "");
  return (
    /account_unlocked|unlock_source|account_invite_codes|stripe_unlock_events/.test(message) &&
    /does not exist|undefined/i.test(message)
  );
}

const rowsOf = (result: any): any[] =>
  Array.isArray(result) ? result : result?.rows ?? [];

export interface EntitlementStatus extends Entitlement {
  gateEnabled: boolean;
  schemaAvailable: boolean;
  source: string | null;
}

export async function fetchEntitlement(
  db: any,
  userId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<EntitlementStatus> {
  const gateEnabled = accountUnlockGateEnabled(env);
  if (!gateEnabled) {
    return { ...resolveEntitlement({ gateEnabled, schemaAvailable: true, accountUnlocked: true }), gateEnabled, schemaAvailable: true, source: null };
  }
  try {
    const rows = rowsOf(await db.execute(sql`
      select account_unlocked, unlock_source from users where user_id = ${userId} limit 1
    `));
    const row = rows[0];
    const accountUnlocked = row ? row.account_unlocked === true : null;
    return {
      ...resolveEntitlement({ gateEnabled, schemaAvailable: true, accountUnlocked }),
      gateEnabled,
      schemaAvailable: true,
      source: row?.unlock_source ?? null,
    };
  } catch (error) {
    if (isMissingEntitlementSchemaError(error)) {
      console.error("Account unlock gate is on but migration 0009 has not run; failing open.");
      return {
        ...resolveEntitlement({ gateEnabled, schemaAvailable: false, accountUnlocked: null }),
        gateEnabled,
        schemaAvailable: false,
        source: null,
      };
    }
    throw error;
  }
}

/**
 * Guard for multiplayer/friends/customization endpoints. Returns a 403
 * response object when the account is locked, or null to proceed.
 * Arcade/tutorial endpoints never call this.
 */
export async function lockedResponseIfLocked(
  db: any,
  userId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<{ statusCode: number; body: string; headers: Record<string, string> } | null> {
  const status = await fetchEntitlement(db, userId, env);
  if (status.unlocked) return null;
  return {
    statusCode: 403,
    body: JSON.stringify({
      message: UNLOCK_COPY.lockedMessage,
      code: "account_locked",
      unlockUrl: "/unlock",
    }),
    headers: { "Content-Type": "application/json" },
  };
}

/**
 * Called from auth-sync when a brand-new users row is created. Accounts
 * created while the gate is off are grandfathered so flipping the gate
 * on later never locks an existing player; accounts created with the
 * gate on start locked (the column default) until payment or a code.
 * API/WebMCP-created accounts go through the same auth-sync path, so
 * they land in the same locked state. No-op pre-migration.
 */
export async function markNewAccountEntitlement(
  db: any,
  userId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<void> {
  if (accountUnlockGateEnabled(env)) return; // column default: locked
  try {
    await db.execute(sql`
      update users
      set account_unlocked = true, unlock_source = 'grandfathered',
          unlocked_at = coalesce(unlocked_at, now()), updated_at = now()
      where user_id = ${userId}
    `);
  } catch (error) {
    if (!isMissingEntitlementSchemaError(error)) throw error;
  }
}

export type UnlockSource = "stripe" | "invite" | "grandfathered";

export async function grantUnlock(
  db: any,
  userId: string,
  source: UnlockSource,
  stripe: { customerId?: string | null; paymentIntentId?: string | null; checkoutSessionId?: string | null } = {}
): Promise<boolean> {
  // A duplicate grant (webhook redelivery, second payment) must not
  // rewrite the audit trail of an already-unlocked account: the
  // original source, unlocked_at, and Stripe ids are preserved.
  // After a revoke (account_unlocked=false) a fresh grant records
  // the new source and payment ids.
  const rows = rowsOf(await db.execute(sql`
    update users set
      account_unlocked = true,
      unlock_source = case when account_unlocked then unlock_source else ${source} end,
      unlocked_at = coalesce(unlocked_at, now()),
      unlock_revoked_at = null,
      stripe_customer_id = case when account_unlocked then stripe_customer_id
        else coalesce(${stripe.customerId ?? null}, stripe_customer_id) end,
      stripe_payment_intent_id = case when account_unlocked then stripe_payment_intent_id
        else coalesce(${stripe.paymentIntentId ?? null}, stripe_payment_intent_id) end,
      stripe_checkout_session_id = case when account_unlocked then stripe_checkout_session_id
        else coalesce(${stripe.checkoutSessionId ?? null}, stripe_checkout_session_id) end,
      updated_at = now()
    where user_id = ${userId}
    returning user_id
  `));
  return rows.length > 0;
}

/**
 * Refund/dispute: revoke only a Stripe-sourced unlock for that payment.
 *
 * Matching is narrowest-first: payment intent, then checkout session
 * (charge/dispute events do not carry a session id today, so that
 * arm is for callers that have one), then customer id. The customer
 * fallback is a known limitation, deliberately fenced: it fires
 * only when the event has neither payment intent nor session AND
 * the account has no recorded payment intent, so it can never
 * revoke a later purchase whose payment intent is on file and
 * differs. A refund event that cannot match this narrowly leaves
 * the unlock in place for manual review rather than over-revoking.
 */
export async function revokeStripeUnlock(
  db: any,
  match: {
    paymentIntentId?: string | null;
    customerId?: string | null;
    checkoutSessionId?: string | null;
  }
): Promise<number> {
  if (!match.paymentIntentId && !match.customerId && !match.checkoutSessionId) return 0;
  const rows = rowsOf(await db.execute(sql`
    update users set
      account_unlocked = false,
      unlock_source = 'revoked',
      unlock_revoked_at = now(),
      updated_at = now()
    where unlock_source = 'stripe'
      and ((${match.paymentIntentId ?? null}::text is not null
            and stripe_payment_intent_id = ${match.paymentIntentId ?? null})
           or (${match.paymentIntentId ?? null}::text is null
               and ${match.checkoutSessionId ?? null}::text is not null
               and stripe_checkout_session_id = ${match.checkoutSessionId ?? null})
           or (${match.paymentIntentId ?? null}::text is null
               and ${match.checkoutSessionId ?? null}::text is null
               and ${match.customerId ?? null}::text is not null
               and stripe_customer_id = ${match.customerId ?? null}
               and stripe_payment_intent_id is null))
    returning user_id
  `));
  return rows.length;
}

/** Idempotency ledger for Stripe webhook deliveries. True = first time. */
export async function recordStripeEventOnce(db: any, eventId: string, type: string): Promise<boolean> {
  const rows = rowsOf(await db.execute(sql`
    insert into stripe_unlock_events (event_id, type)
    values (${eventId}, ${type})
    on conflict (event_id) do nothing
    returning event_id
  `));
  return rows.length > 0;
}

// --- Admin-issued invite codes -------------------------------------------------

export function hashInviteCode(code: string): string {
  return createHash("sha256").update(code, "utf8").digest("hex");
}

export function generateInviteCode(random: (n: number) => Buffer = randomBytes): string {
  const bytes = random(12);
  const chars = [...bytes].map((b) => INVITE_CODE_ALPHABET[b % INVITE_CODE_ALPHABET.length]);
  return `ROBIT-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8, 12).join("")}`;
}

export interface InviteCodeSummary {
  issued: number;
  codes: { last4: string; createdAt: string; redeemedAt: string | null }[];
}

export async function listInviteCodes(db: any, ownerId: string): Promise<InviteCodeSummary> {
  const rows = rowsOf(await db.execute(sql`
    select code_last4, created_at, redeemed_at
    from account_invite_codes where owner_id = ${ownerId}
    order by created_at asc
  `));
  return {
    issued: rows.length,
    codes: rows.map((r) => ({
      last4: r.code_last4,
      createdAt: new Date(r.created_at).toISOString(),
      redeemedAt: r.redeemed_at ? new Date(r.redeemed_at).toISOString() : null,
    })),
  };
}

/**
 * Issues one admin batch of codes. There is no lifetime pool: the admin
 * may issue more batches. Plaintext codes are returned exactly once
 * (only hashes are stored), so the caller must show/copy links now.
 * Caller (account-unlock.ts) enforces admin-only before calling this.
 */
export async function issueInviteCodes(
  db: any,
  ownerId: string,
  count: unknown = INVITE_CODE_BATCH_SIZE
): Promise<string[]> {
  const batch = normalizeInviteBatchSize(count);
  const issued: string[] = [];
  for (let i = 0; i < batch; i++) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateInviteCode();
      const rows = rowsOf(await db.execute(sql`
        insert into account_invite_codes (owner_id, code_hash, code_last4)
        values (${ownerId}, ${hashInviteCode(code)}, ${code.slice(-4)})
        on conflict (code_hash) do nothing
        returning id
      `));
      if (rows.length > 0) { issued.push(code); break; }
    }
  }
  return issued;
}

export type RedeemResult =
  | { ok: true; alreadyUnlocked: boolean }
  | { ok: false; reason: "invalid" | "unavailable" | "own-code" };

/**
 * Redeems a code in one atomic statement: the code flips to redeemed
 * only if it is still unused and not the redeemer's own, and the
 * account unlocks in the same statement, so a code can never unlock
 * two accounts even under concurrent requests.
 */
export async function redeemInviteCode(db: any, userId: string, rawCode: unknown): Promise<RedeemResult> {
  const code = normalizeInviteCode(rawCode);
  if (!code) return { ok: false, reason: "invalid" };

  const status = await fetchEntitlement(db, userId);
  if (status.unlocked) {
    return { ok: true, alreadyUnlocked: true };
  }

  const rows = rowsOf(await db.execute(sql`
    with claimed as (
      update account_invite_codes
      set redeemed_by = ${userId}, redeemed_at = now()
      where code_hash = ${hashInviteCode(code)}
        and redeemed_at is null
        and owner_id <> ${userId}
      returning id
    )
    update users set
      account_unlocked = true, unlock_source = 'invite',
      unlocked_at = coalesce(unlocked_at, now()),
      unlock_revoked_at = null, updated_at = now()
    where user_id = ${userId} and exists (select 1 from claimed)
    returning user_id
  `));
  if (rows.length > 0) return { ok: true, alreadyUnlocked: false };

  // Race: a concurrent request may have unlocked this account (same
  // code, another code, or a payment) between the pre-check above
  // and the atomic claim. That is success, not "unavailable".
  const after = await fetchEntitlement(db, userId);
  if (after.unlocked) return { ok: true, alreadyUnlocked: true };

  // Distinguish "your own code" from used/unknown without leaking which
  // codes exist to anyone but their owner.
  const own = rowsOf(await db.execute(sql`
    select id from account_invite_codes
    where code_hash = ${hashInviteCode(code)} and owner_id = ${userId} limit 1
  `));
  return { ok: false, reason: own.length > 0 ? "own-code" : "unavailable" };
}

export { isMissingEntitlementSchemaError };
