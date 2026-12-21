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

type StripeIds = { customerId?: string | null; paymentIntentId?: string | null; checkoutSessionId?: string | null };

/**
 * Lazy grant statement (db.execute returns a QueryPromise; nothing runs
 * until awaited or batched). A duplicate grant (webhook redelivery,
 * second payment) must not rewrite the audit trail of an
 * already-unlocked account: the original source, unlocked_at, and
 * Stripe ids are preserved. After a revoke (account_unlocked=false) a
 * fresh grant records the new source and payment ids.
 */
function grantUnlockStatement(db: any, userId: string, source: UnlockSource, stripe: StripeIds = {}) {
  return db.execute(sql`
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
  `);
}

export async function grantUnlock(
  db: any,
  userId: string,
  source: UnlockSource,
  stripe: StripeIds = {}
): Promise<boolean> {
  const rows = rowsOf(await grantUnlockStatement(db, userId, source, stripe));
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
type StripeRevokeMatch = {
  paymentIntentId?: string | null;
  customerId?: string | null;
  checkoutSessionId?: string | null;
};

/** Lazy revoke statement; see revokeStripeUnlock for matching rules. */
function revokeStripeUnlockStatement(db: any, match: StripeRevokeMatch) {
  return db.execute(sql`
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
  `);
}

export async function revokeStripeUnlock(db: any, match: StripeRevokeMatch): Promise<number> {
  if (!match.paymentIntentId && !match.customerId && !match.checkoutSessionId) return 0;
  const rows = rowsOf(await revokeStripeUnlockStatement(db, match));
  return rows.length;
}

/**
 * Lazy idempotency-ledger statement for a Stripe webhook delivery.
 * With `requireUserId`, the ledger row is written only if that user
 * exists, so a grant for an unknown user stays unrecorded and Stripe
 * keeps retrying instead of the payment being acknowledged and lost.
 */
function recordStripeEventStatement(db: any, eventId: string, type: string, requireUserId?: string) {
  return requireUserId
    ? db.execute(sql`
        insert into stripe_unlock_events (event_id, type)
        select ${eventId}, ${type}
        where exists (select 1 from users where user_id = ${requireUserId})
        on conflict (event_id) do nothing
        returning event_id
      `)
    : db.execute(sql`
        insert into stripe_unlock_events (event_id, type)
        values (${eventId}, ${type})
        on conflict (event_id) do nothing
        returning event_id
      `);
}

/** Idempotency ledger for Stripe webhook deliveries. True = first time. */
export async function recordStripeEventOnce(db: any, eventId: string, type: string): Promise<boolean> {
  const rows = rowsOf(await recordStripeEventStatement(db, eventId, type));
  return rows.length > 0;
}

export interface StripeEventApplyResult {
  /** True when this delivery wrote the ledger row (not a redelivery). */
  firstDelivery: boolean;
  /** Grant: user row updated. Revoke: number of unlocks revoked. */
  affected: number;
}

/**
 * Applies a grant/revoke AND writes the webhook idempotency ledger as
 * one unit. The ledger must never land before (or without) the
 * entitlement change: previously a grant/revoke failure after the
 * ledger insert returned 500, Stripe retried, and the retry was
 * swallowed as a duplicate, losing the unlock/revoke forever.
 *
 * neon-http has no interactive transactions, so the two statements go
 * through db.batch() (one server-side transaction: both land or
 * neither, and a retry redoes the whole thing). Grant/revoke are
 * themselves idempotent, so a redelivery that slips past the ledger
 * check is harmless. Without db.batch (unit-test fakes), the action
 * runs first and the ledger second, for the same retry semantics.
 */
async function applyStripeEventOnce(
  db: any,
  actionStatement: () => any,
  ledgerStatement: () => any,
  recordWhenNoActionRows: boolean
): Promise<StripeEventApplyResult> {
  if (typeof db.batch === "function") {
    const [actionRows, ledgerRows] = await db.batch([actionStatement(), ledgerStatement()]);
    return {
      firstDelivery: rowsOf(ledgerRows).length > 0,
      affected: rowsOf(actionRows).length,
    };
  }
  const affected = rowsOf(await actionStatement()).length;
  if (affected === 0 && !recordWhenNoActionRows) {
    return { firstDelivery: false, affected };
  }
  const firstDelivery = rowsOf(await ledgerStatement()).length > 0;
  return { firstDelivery, affected };
}

export async function grantUnlockForStripeEvent(
  db: any,
  event: { id: string; type: string },
  userId: string,
  stripe: StripeIds = {}
): Promise<StripeEventApplyResult> {
  return applyStripeEventOnce(
    db,
    () => grantUnlockStatement(db, userId, "stripe", stripe),
    // Guarded on the user existing: an unknown user leaves no ledger
    // row, so the handler can 503 and Stripe retries.
    () => recordStripeEventStatement(db, event.id, event.type, userId),
    false
  );
}

export async function revokeUnlockForStripeEvent(
  db: any,
  event: { id: string; type: string },
  match: StripeRevokeMatch
): Promise<StripeEventApplyResult> {
  if (!match.paymentIntentId && !match.customerId && !match.checkoutSessionId) {
    // Nothing matchable: record the delivery so Stripe stops retrying
    // an event that can never revoke anything.
    return { firstDelivery: await recordStripeEventOnce(db, event.id, event.type), affected: 0 };
  }
  return applyStripeEventOnce(
    db,
    () => revokeStripeUnlockStatement(db, match),
    () => recordStripeEventStatement(db, event.id, event.type),
    // Zero revoked rows is a legitimate final state (already revoked,
    // invite/grandfathered source, narrow match miss): record it.
    true
  );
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
 *
 * Gate OFF still consumes the code. With the gate off everyone reads
 * as "unlocked", so the old early return left the code unredeemed and
 * reusable by anyone, including a locked account after the gate
 * flips on. A redemption is a redemption: burn the single-use code
 * and record the invite source (a Stripe source is preserved, so a
 * later refund can still revoke the paid unlock). Only with the gate
 * ON does an already-unlocked account skip consuming a code it does
 * not need, leaving it for someone else.
 */
export async function redeemInviteCode(db: any, userId: string, rawCode: unknown): Promise<RedeemResult> {
  const code = normalizeInviteCode(rawCode);
  if (!code) return { ok: false, reason: "invalid" };

  const status = await fetchEntitlement(db, userId);
  if (status.gateEnabled && status.unlocked) {
    // Includes the pre-migration fail-open: no code table exists yet,
    // so there is no issued code to consume.
    return { ok: true, alreadyUnlocked: true };
  }

  let rows: any[];
  try {
    rows = rowsOf(await db.execute(sql`
      with claimed as (
        update account_invite_codes
        set redeemed_by = ${userId}, redeemed_at = now()
        where code_hash = ${hashInviteCode(code)}
          and redeemed_at is null
          and owner_id <> ${userId}
          and exists (select 1 from users where user_id = ${userId})
        returning id
      )
      update users set
        account_unlocked = true,
        unlock_source = case
          when account_unlocked and unlock_source = 'stripe' then unlock_source
          else 'invite' end,
        unlocked_at = coalesce(unlocked_at, now()),
        unlock_revoked_at = null, updated_at = now()
      where user_id = ${userId} and exists (select 1 from claimed)
      returning user_id
    `));
  } catch (error) {
    // Gate off + migration 0009 not run: the invite table does not
    // exist, so no code was ever issued to consume. Everyone is
    // unlocked anyway; do not 500 the redeem.
    if (!status.gateEnabled && isMissingEntitlementSchemaError(error)) {
      return { ok: true, alreadyUnlocked: true };
    }
    throw error;
  }
  if (rows.length > 0) return { ok: true, alreadyUnlocked: false };

  // Race: a concurrent request may have unlocked this account (same
  // code, another code, or a payment) between the pre-check above
  // and the atomic claim. That is success, not "unavailable". Only
  // meaningful with the gate on: gate-off status is always unlocked
  // and would mask a used/unknown/own code as success.
  if (status.gateEnabled) {
    const after = await fetchEntitlement(db, userId);
    if (after.unlocked) return { ok: true, alreadyUnlocked: true };
  }

  // Distinguish "your own code" from used/unknown without leaking which
  // codes exist to anyone but their owner.
  const own = rowsOf(await db.execute(sql`
    select id from account_invite_codes
    where code_hash = ${hashInviteCode(code)} and owner_id = ${userId} limit 1
  `));
  return { ok: false, reason: own.length > 0 ? "own-code" : "unavailable" };
}

export { isMissingEntitlementSchemaError };
