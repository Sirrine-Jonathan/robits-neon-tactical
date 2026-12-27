/**
 * Shared account-unlock rules (client + Netlify functions + tests).
 *
 * Robits arcade and the tutorial stay free for everyone, signed in or
 * not. When the unlock gate is enabled, a newly created account starts
 * locked: multiplayer, friends, and profile customization require the
 * one-time $1.99 unlock (Stripe Checkout) or a single-use invite
 * code issued by the Robits admin. Accounts that existed before the gate are grandfathered.
 *
 * The gate is env-controlled on both sides so production stays exactly
 * as it is today until live Stripe keys, the webhook, the database
 * migration, and terms copy are all in place:
 *   server: ACCOUNT_UNLOCK_ENABLED=true
 *   client: VITE_ACCOUNT_UNLOCK_ENABLED=true
 */

export const ACCOUNT_UNLOCK_PRICE_CENTS = 199;
export const ACCOUNT_UNLOCK_PRICE_LABEL = "$1.99";
/** Only this account may issue free invite codes. */
export const ROBITS_ADMIN_USERNAME = "Enirrisky";
/** Default/maximum codes per admin-issued batch. Admin may issue more batches. */
export const INVITE_CODE_BATCH_SIZE = 5;
export const INVITE_CODE_MAX_BATCH_SIZE = 50;

/**
 * Single normalization for an invite batch size, shared by the
 * issuer and the API handler so the issued count, the reported
 * `requested`, and the partial-batch flag can never drift apart.
 */
export function normalizeInviteBatchSize(count: unknown): number {
  return Math.min(
    INVITE_CODE_MAX_BATCH_SIZE,
    Math.max(1, Math.floor(Number(count)) || INVITE_CODE_BATCH_SIZE)
  );
}

export const UNLOCK_COPY = {
  headline: `Unlock multiplayer for ${ACCOUNT_UNLOCK_PRICE_LABEL}, one time`,
  body:
    "Arcade mode and the tutorial are free. A one-time " +
    `${ACCOUNT_UNLOCK_PRICE_LABEL} unlock (not a subscription) opens ` +
    "multiplayer games, friends and play-again games, and profile " +
    "customization for this account.",
  lockedMessage:
    `This account has not been unlocked yet. Arcade mode and the ` +
    `tutorial are free; multiplayer, friends, and profile ` +
    `customization need the one-time ${ACCOUNT_UNLOCK_PRICE_LABEL} ` +
    `unlock or an admin-issued invite code.`,
} as const;

/** Price-free copy for when the gate is on but paid unlock is not open. */
export const INVITE_ONLY_UNLOCK_COPY = {
  headline: "Multiplayer is invite-only for now",
  body:
    "Arcade mode and the tutorial are free. Multiplayer games, " +
    "friends and play-again games, and profile customization open " +
    "with an admin-issued invite code.",
} as const;

/**
 * The $1.99 price may only be advertised when BOTH the account gate
 * and the paid-unlock rollout stage are open. Gate-on alone (stage 1,
 * Stripe/unlock off in production) must never show a price players
 * cannot pay yet.
 */
export function shouldShowPaidUnlockCopy(input: {
  gateEnabled: boolean;
  paidUnlockOpen: boolean;
}): boolean {
  return input.gateEnabled && input.paidUnlockOpen;
}

/** Env flags arrive as strings; only an explicit true enables the gate. */
export function isUnlockFlagEnabled(value: unknown): boolean {
  return value === true || value === "true" || value === "1";
}

export interface EntitlementInput {
  /** ACCOUNT_UNLOCK_ENABLED / VITE_ACCOUNT_UNLOCK_ENABLED. */
  gateEnabled: boolean;
  /**
   * False when migration 0009 has not run yet, so the entitlement
   * columns do not exist. The gate must only be enabled after the
   * migration; until then everyone stays unlocked rather than locking
   * existing players out of a half-configured deploy.
   */
  schemaAvailable: boolean;
  /** users.account_unlocked, or null when there is no user row. */
  accountUnlocked: boolean | null;
}

export interface Entitlement {
  unlocked: boolean;
  /** Why: gate-off | pre-migration | unlocked | locked | no-account. */
  reason: "gate-off" | "pre-migration" | "unlocked" | "locked" | "no-account";
}

export function resolveEntitlement(input: EntitlementInput): Entitlement {
  if (!input.gateEnabled) return { unlocked: true, reason: "gate-off" };
  if (!input.schemaAvailable) return { unlocked: true, reason: "pre-migration" };
  if (input.accountUnlocked === null) return { unlocked: false, reason: "no-account" };
  return input.accountUnlocked
    ? { unlocked: true, reason: "unlocked" }
    : { unlocked: false, reason: "locked" };
}

/**
 * Invite codes look like ROBIT-XXXX-XXXX-XXXX (Crockford-ish alphabet,
 * no 0/O/1/I/L confusion). Codes are unique and single-use; only their
 * SHA-256 hash is stored server-side.
 */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const INVITE_CODE_RE = /^ROBIT-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/;

/** Accepts pasted codes/links with stray spaces or lowercase. */
export function normalizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim().toUpperCase();
  // Tolerate a pasted invite URL: take the invite= parameter.
  const param = value.match(/[?&]INVITE=([^&\s]+)/);
  if (param) value = decodeURIComponent(param[1]);
  value = value.replace(/\s+/g, "");
  if (!value.startsWith("ROBIT-") && /^[A-HJ-KM-NP-Z2-9]{12}$/.test(value)) {
    value = `ROBIT-${value.slice(0, 4)}-${value.slice(4, 8)}-${value.slice(8, 12)}`;
  }
  return INVITE_CODE_RE.test(value) ? value : null;
}

export function inviteLinkForCode(code: string, origin: string): string {
  return `${origin.replace(/\/$/, "")}/register?invite=${encodeURIComponent(code)}`;
}
