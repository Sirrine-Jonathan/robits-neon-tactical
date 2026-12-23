import { API_BASE_URL } from "../game/utils";
import { getAuthToken } from "./authService";
import { isUnlockFlagEnabled, normalizeInviteCode } from "../accountUnlock";
import { getAnalyticsDistinctId, track } from "../analytics";

/** Client gate: VITE_ACCOUNT_UNLOCK_ENABLED=true on preview/prod builds. */
export const accountUnlockGateEnabled = (): boolean =>
  isUnlockFlagEnabled(import.meta.env.VITE_ACCOUNT_UNLOCK_ENABLED);

/**
 * A signed-in account is locked only when the gate is on and the server
 * (auth-sync) says it has not been unlocked. Older payloads without the
 * field are treated as unlocked so nothing breaks pre-migration.
 */
export function isAccountLocked(
  user: { accountUnlocked?: boolean; unlockGateEnabled?: boolean } | null | undefined
): boolean {
  if (!user) return false;
  const gate = user.unlockGateEnabled ?? accountUnlockGateEnabled();
  return gate && user.accountUnlocked === false;
}

export interface InviteSummary {
  issued: number;
  codes: { last4: string; createdAt: string; redeemedAt: string | null }[];
}

export interface UnlockStatus {
  gateEnabled: boolean;
  schemaAvailable: boolean;
  unlocked: boolean;
  source: string | null;
  priceLabel: string;
  checkoutConfigured: boolean;
  testMode: boolean;
  isAdmin: boolean;
  rollout?: { stage: number; stageName: string; multiplayer: boolean; paidUnlock: boolean; promotion: boolean };
  invites: InviteSummary | null;
}

async function unlockFetch(method: string, body?: unknown): Promise<any> {
  const token = getAuthToken();
  const response = await fetch(`${API_BASE_URL}/account-unlock`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
  return data;
}

export const fetchUnlockStatus = (): Promise<UnlockStatus> => unlockFetch("GET");
export const startUnlockCheckout = (
  next?: string | null
): Promise<{ url?: string; alreadyUnlocked?: boolean }> =>
  // analyticsDistinctId is null unless PostHog is configured and the
  // player consented; only then does it ride Stripe metadata so the
  // webhook unlock_completed joins this browser's funnel. `next` is
  // the challenge/invite destination; the server validates it before
  // embedding it in the Stripe success/cancel return URLs.
  unlockFetch("POST", {
    action: "checkout",
    analyticsDistinctId: getAnalyticsDistinctId(),
    ...(next ? { next } : {}),
  });
export const redeemInviteCode = (code: string): Promise<{ unlocked: boolean; alreadyUnlocked: boolean }> =>
  unlockFetch("POST", { action: "redeem", code });
/** Admin-only (server-enforced): issue one batch of single-use links. */
export const issueInviteCodes = (count = 5): Promise<{ codes: string[]; invites: InviteSummary }> =>
  unlockFetch("POST", { action: "issue-invites", count });

// --- Pending invite (auto-apply after register/login) -------------
const PENDING_INVITE_KEY = "robits_pending_invite";

/** Captures ?invite=ROBIT-... from an invite link so it survives signup. */
export function capturePendingInvite(search: string): string | null {
  const code = normalizeInviteCode(new URLSearchParams(search).get("invite") || "");
  if (code && typeof localStorage !== "undefined") {
    localStorage.setItem(PENDING_INVITE_KEY, code);
  }
  return code;
}

export function pendingInviteCode(): string | null {
  if (typeof localStorage === "undefined") return null;
  return normalizeInviteCode(localStorage.getItem(PENDING_INVITE_KEY) || "");
}

export function clearPendingInvite(): void {
  if (typeof localStorage !== "undefined") localStorage.removeItem(PENDING_INVITE_KEY);
}

/**
 * After register/login, redeem any captured invite code. Returns true
 * when the account is now unlocked via the code. A used/invalid code is
 * cleared so it does not retry forever; the unlock screen explains.
 */
export async function redeemPendingInvite(): Promise<boolean> {
  const code = pendingInviteCode();
  if (!code) return false;
  try {
    const result = await redeemInviteCode(code);
    clearPendingInvite();
    if (result.unlocked) track("invite_redeemed", { source: "invite_link" });
    return result.unlocked;
  } catch {
    clearPendingInvite();
    return false;
  }
}
