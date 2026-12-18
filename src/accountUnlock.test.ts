import { createHmac } from "crypto";
import { describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_UNLOCK_PRICE_LABEL,
  UNLOCK_COPY,
  inviteLinkForCode,
  normalizeInviteCode,
  resolveEntitlement,
} from "./accountUnlock";
import {
  fetchEntitlement,
  generateInviteCode,
  hashInviteCode,
  issueInviteCodes,
  lockedResponseIfLocked,
  redeemInviteCode,
} from "../netlify/functions/utils/entitlement";
import {
  createUnlockCheckoutSession,
  interpretStripeEvent,
  stripeConfig,
  verifyStripeSignature,
} from "../netlify/functions/utils/stripeUnlock";
import { isAccountLocked } from "./services/accountUnlock";

describe("entitlement resolution", () => {
  it("gate off unlocks everyone (production unchanged)", () => {
    expect(resolveEntitlement({ gateEnabled: false, schemaAvailable: true, accountUnlocked: false }))
      .toEqual({ unlocked: true, reason: "gate-off" });
  });
  it("pre-migration fails open so existing players are not locked out", () => {
    expect(resolveEntitlement({ gateEnabled: true, schemaAvailable: false, accountUnlocked: null }).unlocked)
      .toBe(true);
  });
  it("locked new account, unlocked paid/grandfathered account", () => {
    expect(resolveEntitlement({ gateEnabled: true, schemaAvailable: true, accountUnlocked: false }).unlocked).toBe(false);
    expect(resolveEntitlement({ gateEnabled: true, schemaAvailable: true, accountUnlocked: true }).unlocked).toBe(true);
    expect(resolveEntitlement({ gateEnabled: true, schemaAvailable: true, accountUnlocked: null }).unlocked).toBe(false);
  });
  it("copy is one-time $1.99, arcade free, no subscription", () => {
    expect(ACCOUNT_UNLOCK_PRICE_LABEL).toBe("$1.99");
    expect(UNLOCK_COPY.body).toContain("one-time $1.99");
    expect(UNLOCK_COPY.body).toContain("not a subscription");
    expect(UNLOCK_COPY.body.toLowerCase()).toContain("arcade");
    expect(UNLOCK_COPY.body.toLowerCase()).not.toContain("free account");
  });
  it("client locked check needs gate on and explicit locked flag", () => {
    expect(isAccountLocked({ accountUnlocked: false, unlockGateEnabled: true })).toBe(true);
    expect(isAccountLocked({ accountUnlocked: false, unlockGateEnabled: false })).toBe(false);
    expect(isAccountLocked({ unlockGateEnabled: true })).toBe(false);
    expect(isAccountLocked(null)).toBe(false);
  });
});

describe("invite codes", () => {
  it("generates well-formed unique-looking codes and hashes them", () => {
    const code = generateInviteCode();
    expect(normalizeInviteCode(code)).toBe(code);
    expect(hashInviteCode(code)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteCode(code)).not.toContain(code);
  });
  it("normalizes pasted codes and invite links, rejects junk", () => {
    expect(normalizeInviteCode(" robit-abcd-efgh-jkmn ")).toBe("ROBIT-ABCD-EFGH-JKMN");
    expect(normalizeInviteCode("https://robits.fun/register?invite=ROBIT-ABCD-EFGH-JKMN"))
      .toBe("ROBIT-ABCD-EFGH-JKMN");
    expect(normalizeInviteCode("ABCDEFGHJKMN")).toBe("ROBIT-ABCD-EFGH-JKMN");
    expect(normalizeInviteCode("ROBIT-0000-1111-2222")).toBeNull();
    expect(normalizeInviteCode("shared-code")).toBeNull();
    expect(inviteLinkForCode("ROBIT-ABCD-EFGH-JKMN", "https://robits.fun/"))
      .toBe("https://robits.fun/register?invite=ROBIT-ABCD-EFGH-JKMN");
  });

  const fakeDb = (responses: any[]) => ({
    execute: vi.fn(async () => {
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return { rows: next };
    }),
  });

  it("redeems atomically and reports used codes as unavailable", async () => {
    const env = { ACCOUNT_UNLOCK_ENABLED: "true" } as any;
    // fetchEntitlement (locked) then atomic redeem update hits.
    const okDb = fakeDb([[{ account_unlocked: false, unlock_source: null }], [{ user_id: "u1" }]]);
    // redeemInviteCode reads process.env for the gate; stub it.
    const prev = process.env.ACCOUNT_UNLOCK_ENABLED;
    process.env.ACCOUNT_UNLOCK_ENABLED = "true";
    try {
      await expect(redeemInviteCode(okDb, "u1", "ROBIT-ABCD-EFGH-JKMN"))
        .resolves.toEqual({ ok: true, alreadyUnlocked: false });
      const usedDb = fakeDb([
        [{ account_unlocked: false, unlock_source: null }],
        [],
        [],
      ]);
      await expect(redeemInviteCode(usedDb, "u1", "ROBIT-ABCD-EFGH-JKMN"))
        .resolves.toEqual({ ok: false, reason: "unavailable" });
      await expect(redeemInviteCode(fakeDb([]), "u1", "nope"))
        .resolves.toEqual({ ok: false, reason: "invalid" });
    } finally {
      if (prev === undefined) delete process.env.ACCOUNT_UNLOCK_ENABLED;
      else process.env.ACCOUNT_UNLOCK_ENABLED = prev;
    }
    expect(env.ACCOUNT_UNLOCK_ENABLED).toBe("true");
  });

  it("issues at most the 5-code pool", async () => {
    let issued = 3;
    const db = {
      execute: vi.fn(async (query: any) => {
        const text = JSON.stringify(query);
        if (text.includes("account_invite_codes") && text.includes("select")) {
          return { rows: Array.from({ length: issued }, (_, i) => ({
            code_last4: `AA${i}A`, created_at: new Date(), redeemed_at: null,
          })) };
        }
        issued += 1;
        return { rows: [{ id: "x" }] };
      }),
    };
    const codes = await issueInviteCodes(db as any, "owner");
    expect(codes).toHaveLength(2);
    codes.forEach((c) => expect(normalizeInviteCode(c)).toBe(c));
  });
});

describe("server entitlement guard", () => {
  const gateOn = { ACCOUNT_UNLOCK_ENABLED: "true" } as any;
  it("403s locked accounts with account_locked, passes unlocked", async () => {
    const lockedDb = { execute: vi.fn(async () => ({ rows: [{ account_unlocked: false, unlock_source: null }] })) };
    const res = await lockedResponseIfLocked(lockedDb as any, "u1", gateOn);
    expect(res?.statusCode).toBe(403);
    expect(JSON.parse(res!.body).code).toBe("account_locked");

    const openDb = { execute: vi.fn(async () => ({ rows: [{ account_unlocked: true, unlock_source: "grandfathered" }] })) };
    await expect(lockedResponseIfLocked(openDb as any, "u1", gateOn)).resolves.toBeNull();
  });
  it("gate off never queries and never locks", async () => {
    const db = { execute: vi.fn(async () => { throw new Error("should not query"); }) };
    await expect(lockedResponseIfLocked(db as any, "u1", {} as any)).resolves.toBeNull();
    expect(db.execute).not.toHaveBeenCalled();
  });
  it("missing migration columns fail open", async () => {
    const err: any = new Error('column "account_unlocked" does not exist');
    err.code = "42703";
    const db = { execute: vi.fn(async () => { throw err; }) };
    const status = await fetchEntitlement(db as any, "u1", gateOn);
    expect(status.unlocked).toBe(true);
    expect(status.schemaAvailable).toBe(false);
  });
});

describe("stripe webhook + checkout", () => {
  const secret = "whsec_testsecret";
  const sign = (body: string, t: number) =>
    `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

  it("verifies signatures and rejects tampering/staleness", () => {
    const body = JSON.stringify({ id: "evt_1" });
    const now = 1_800_000_000;
    expect(verifyStripeSignature(body, sign(body, now), secret, now)).toBe(true);
    expect(verifyStripeSignature(body + " ", sign(body, now), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, sign(body, now - 3600), secret, now)).toBe(false);
    expect(verifyStripeSignature(body, undefined, secret, now)).toBe(false);
  });

  it("grants only on paid checkout completion with a user id", () => {
    expect(interpretStripeEvent({
      type: "checkout.session.completed",
      data: { object: { id: "cs_1", payment_status: "paid", client_reference_id: "u1", customer: "cus_1", payment_intent: "pi_1" } },
    })).toEqual({ kind: "grant", userId: "u1", customerId: "cus_1", paymentIntentId: "pi_1", checkoutSessionId: "cs_1" });
    expect(interpretStripeEvent({
      type: "checkout.session.completed",
      data: { object: { id: "cs_1", payment_status: "unpaid", client_reference_id: "u1" } },
    }).kind).toBe("ignore");
  });

  it("revokes on refund and dispute", () => {
    expect(interpretStripeEvent({
      type: "charge.refunded",
      data: { object: { payment_intent: "pi_1", customer: "cus_1" } },
    })).toEqual({ kind: "revoke", paymentIntentId: "pi_1", customerId: "cus_1" });
    expect(interpretStripeEvent({
      type: "charge.dispute.created",
      data: { object: { payment_intent: "pi_1" } },
    })).toEqual({ kind: "revoke", paymentIntentId: "pi_1", customerId: null });
    expect(interpretStripeEvent({ type: "ping", data: { object: {} } }).kind).toBe("ignore");
  });

  it("test price fallback only in test mode; live requires env price", () => {
    expect(stripeConfig({ STRIPE_SECRET_KEY: "sk_test_x" } as any).priceId).toBeTruthy();
    expect(stripeConfig({ STRIPE_SECRET_KEY: "sk_live_x" } as any).priceId).toBeNull();
    expect(stripeConfig({ STRIPE_SECRET_KEY: "sk_live_x", STRIPE_UNLOCK_PRICE_ID: "price_live" } as any).priceId)
      .toBe("price_live");
  });

  it("creates a one-time payment Checkout session tied to the user", async () => {
    const fetchImpl = vi.fn(async (_url: string, init: any) => {
      const form = new URLSearchParams(init.body);
      expect(form.get("mode")).toBe("payment");
      expect(form.get("line_items[0][price]")).toBe("price_test");
      expect(form.get("client_reference_id")).toBe("u1");
      expect(form.get("metadata[user_id]")).toBe("u1");
      expect(form.get("success_url")).toBe("https://preview.example/unlock?checkout=success");
      return { ok: true, json: async () => ({ id: "cs_1", url: "https://checkout.stripe.test/cs_1" }) };
    });
    const session = await createUnlockCheckoutSession({
      config: { secretKey: "sk_test_x", webhookSecret: null, priceId: "price_test", testMode: true },
      userId: "u1",
      email: "a@example.com",
      origin: "https://preview.example",
      fetchImpl: fetchImpl as any,
    });
    expect(session.url).toContain("checkout.stripe.test");
  });
});
