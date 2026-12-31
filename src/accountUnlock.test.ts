import { createHmac } from "crypto";
import { describe, expect, it, vi } from "vitest";
import {
  ACCOUNT_UNLOCK_PRICE_LABEL,
  INVITE_ONLY_UNLOCK_COPY,
  UNLOCK_COPY,
  shouldShowPaidUnlockCopy,
  inviteLinkForCode,
  normalizeInviteBatchSize,
  normalizeInviteCode,
  resolveEntitlement,
} from "./accountUnlock";
import {
  fetchEntitlement,
  generateInviteCode,
  grantUnlock,
  grantUnlockForStripeEvent,
  hashInviteCode,
  issueInviteCodes,
  lockedResponseIfLocked,
  redeemInviteCode,
  revokeStripeUnlock,
  revokeUnlockForStripeEvent,
} from "../netlify/functions/utils/entitlement";
import {
  createUnlockCheckoutSession,
  interpretStripeEvent,
  isRobitsHost,
  resolveUnlockOrigin,
  stripeConfig,
  unlockReturnUrl,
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
  it("copy is one-time $2.99, arcade free, no subscription", () => {
    expect(ACCOUNT_UNLOCK_PRICE_LABEL).toBe("$2.99");
    expect(UNLOCK_COPY.body).toContain("one-time $2.99");
    expect(UNLOCK_COPY.body).toContain("not a subscription");
    expect(UNLOCK_COPY.body.toLowerCase()).toContain("arcade");
    expect(UNLOCK_COPY.body.toLowerCase()).not.toContain("free account");
  });
  it("price copy only when gate AND paid-unlock stage are open", () => {
    expect(shouldShowPaidUnlockCopy({ gateEnabled: true, paidUnlockOpen: true })).toBe(true);
    // Stage 1 production shape: gate may be on, Stripe/unlock off.
    expect(shouldShowPaidUnlockCopy({ gateEnabled: true, paidUnlockOpen: false })).toBe(false);
    expect(shouldShowPaidUnlockCopy({ gateEnabled: false, paidUnlockOpen: true })).toBe(false);
    expect(shouldShowPaidUnlockCopy({ gateEnabled: false, paidUnlockOpen: false })).toBe(false);
    expect(INVITE_ONLY_UNLOCK_COPY.headline + INVITE_ONLY_UNLOCK_COPY.body).not.toContain("$");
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
      // Race: locked at pre-check, claim loses to a concurrent
      // unlock, re-check sees unlocked -> alreadyUnlocked, not
      // "unavailable".
      const raceDb = fakeDb([
        [{ account_unlocked: false, unlock_source: null }],
        [],
        [{ account_unlocked: true, unlock_source: "invite" }],
      ]);
      await expect(redeemInviteCode(raceDb, "u1", "ROBIT-ABCD-EFGH-JKMN"))
        .resolves.toEqual({ ok: true, alreadyUnlocked: true });
    } finally {
      if (prev === undefined) delete process.env.ACCOUNT_UNLOCK_ENABLED;
      else process.env.ACCOUNT_UNLOCK_ENABLED = prev;
    }
    expect(env.ACCOUNT_UNLOCK_ENABLED).toBe("true");
  });

  it("gate on: does not consume a code when already unlocked", async () => {
    const prev = process.env.ACCOUNT_UNLOCK_ENABLED;
    process.env.ACCOUNT_UNLOCK_ENABLED = "true";
    // Only the entitlement lookup runs; no claim statement.
    const db = fakeDb([[{ account_unlocked: true, unlock_source: "grandfathered" }]]);
    try {
      await expect(redeemInviteCode(db as any, "u1", "ROBIT-ABCD-EFGH-JKMN"))
        .resolves.toEqual({ ok: true, alreadyUnlocked: true });
      expect(db.execute).toHaveBeenCalledTimes(1);
    } finally {
      if (prev === undefined) delete process.env.ACCOUNT_UNLOCK_ENABLED;
      else process.env.ACCOUNT_UNLOCK_ENABLED = prev;
    }
  });

  it("gate off: redeem still consumes the single-use code", async () => {
    const prev = process.env.ACCOUNT_UNLOCK_ENABLED;
    delete process.env.ACCOUNT_UNLOCK_ENABLED;
    try {
      // Gate-off entitlement reads unlocked without querying, so the
      // first (only) statement is the atomic claim. It must run:
      // previously the code stayed unredeemed and reusable by anyone,
      // including a locked account after the gate flips on.
      const queries: string[] = [];
      const claimDb = {
        execute: vi.fn(async (query: any) => {
          queries.push(JSON.stringify(query));
          return { rows: [{ user_id: "u1" }] };
        }),
      };
      await expect(redeemInviteCode(claimDb as any, "u1", "ROBIT-ABCD-EFGH-JKMN"))
        .resolves.toEqual({ ok: true, alreadyUnlocked: false });
      expect(claimDb.execute).toHaveBeenCalledTimes(1);
      // A paid unlock keeps its Stripe source so a refund can revoke it.
      expect(queries[0]).toContain("unlock_source = 'stripe'");
      expect(queries[0]).toContain("redeemed_at is null");

      // A second redemption of the same code is unavailable, not
      // masked as success by the gate-off pseudo-unlock.
      const usedDb = fakeDb([[], []]);
      await expect(redeemInviteCode(usedDb as any, "u1", "ROBIT-ABCD-EFGH-JKMN"))
        .resolves.toEqual({ ok: false, reason: "unavailable" });
      // Own code is still own-code with the gate off.
      const ownDb = fakeDb([[], [{ id: "c1" }]]);
      await expect(redeemInviteCode(ownDb as any, "u1", "ROBIT-ABCD-EFGH-JKMN"))
        .resolves.toEqual({ ok: false, reason: "own-code" });
    } finally {
      if (prev === undefined) delete process.env.ACCOUNT_UNLOCK_ENABLED;
      else process.env.ACCOUNT_UNLOCK_ENABLED = prev;
    }
  });

  it("issues admin batches with no lifetime pool cap", async () => {
    let issued = 0;
    const db = {
      execute: vi.fn(async () => { issued += 1; return { rows: [{ id: "x" }] }; }),
    };
    const first = await issueInviteCodes(db as any, "admin", 5);
    const second = await issueInviteCodes(db as any, "admin", 3);
    expect(first).toHaveLength(5);
    expect(second).toHaveLength(3);
    expect(issued).toBe(8);
    [...first, ...second].forEach((c) => expect(normalizeInviteCode(c)).toBe(c));
    // Count is clamped to the max batch size.
    const big = await issueInviteCodes(db as any, "admin", 999);
    expect(big).toHaveLength(50);
    // One shared normalization for issuer and API requested/partial.
    expect(normalizeInviteBatchSize(999)).toBe(50);
    expect(normalizeInviteBatchSize(0)).toBe(5);
    expect(normalizeInviteBatchSize("7.9")).toBe(7);
    expect(normalizeInviteBatchSize(undefined)).toBe(5);
    expect(normalizeInviteBatchSize(-3)).toBe(1);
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
    expect(verifyStripeSignature(body, "t=banana,v1=abc", secret, now)).toBe(false);
    expect(verifyStripeSignature(body, "v1=abc", secret, now)).toBe(false);
    // Timestamp 0 is rejected by staleness, not by a falsy guard:
    // at now=0 a correctly signed t=0 header verifies.
    expect(verifyStripeSignature(body, sign(body, 0), secret, 0)).toBe(true);
  });

  it("grants only on paid checkout completion with a user id", () => {
    expect(interpretStripeEvent({
      type: "checkout.session.completed",
      data: { object: { id: "cs_1", payment_status: "paid", client_reference_id: "u1", customer: "cus_1", payment_intent: "pi_1" } },
    })).toEqual({ kind: "grant", userId: "u1", customerId: "cus_1", paymentIntentId: "pi_1", checkoutSessionId: "cs_1", analyticsDistinctId: null });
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
    expect(interpretStripeEvent({
      type: "charge.dispute.created",
      data: { object: { payment_intent: null, charge: { payment_intent: "pi_2", customer: "cus_2" } } },
    })).toEqual({ kind: "revoke", paymentIntentId: "pi_2", customerId: "cus_2" });
    expect(interpretStripeEvent({ type: "ping", data: { object: {} } }).kind).toBe("ignore");
  });

  it("test price fallback only in test mode; live requires env price", () => {
    expect(stripeConfig({ STRIPE_SECRET_KEY: "sk_test_x" } as any).priceId).toBeTruthy();
    expect(stripeConfig({ STRIPE_SECRET_KEY: "rk_test_x" } as any).testMode).toBe(true);
    expect(stripeConfig({ STRIPE_SECRET_KEY: "sk_live_x" } as any).priceId).toBeNull();
    expect(stripeConfig({ STRIPE_SECRET_KEY: "sk_live_x", STRIPE_UNLOCK_PRICE_ID: "price_live" } as any).priceId)
      .toBe("price_live");
    expect(stripeConfig({} as any).automaticTax).toBe(false);
    expect(stripeConfig({ STRIPE_AUTOMATIC_TAX_ENABLED: "true" } as any).automaticTax).toBe(true);
    expect(stripeConfig({ STRIPE_AUTOMATIC_TAX_ENABLED: "1" } as any).automaticTax).toBe(false);
  });

  it("creates a one-time payment Checkout session tied to the user", async () => {
    const prevAppUrl = process.env.APP_URL;
    process.env.APP_URL = "https://preview.example/some/path";
    const idempotencyKeys: string[] = [];
    const fetchImpl = vi.fn(async (_url: string, init: any) => {
      const form = new URLSearchParams(init.body);
      expect(form.get("mode")).toBe("payment");
      expect(form.get("line_items[0][price]")).toBe("price_test");
      expect(form.get("client_reference_id")).toBe("u1");
      expect(form.get("metadata[user_id]")).toBe("u1");
      expect(form.get("success_url")).toBe("https://preview.example/unlock?checkout=success");
      expect(form.get("cancel_url")).toBe("https://preview.example/unlock?checkout=cancelled");
      expect(form.get("automatic_tax[enabled]")).toBeNull();
      idempotencyKeys.push(init.headers["Idempotency-Key"]);
      return { ok: true, json: async () => ({ id: "cs_1", url: "https://checkout.stripe.test/cs_1", amount_subtotal: 299, currency: "usd" }) };
    });
    try {
      expect(resolveUnlockOrigin()).toBe("https://preview.example");
      expect(resolveUnlockOrigin({ APP_URL: "http://evil.example" } as any)).toBe("https://robits.fun");
      const opts = {
        config: { secretKey: "sk_test_x", webhookSecret: null, priceId: "price_test", testMode: true },
        userId: "u1",
        email: "a@example.com",
        origin: "https://evil.example",
        fetchImpl: fetchImpl as any,
      };
      const session = await createUnlockCheckoutSession(opts);
      await createUnlockCheckoutSession(opts);
      expect(session.url).toContain("checkout.stripe.test");
      expect(idempotencyKeys).toHaveLength(2);
      expect(idempotencyKeys[0]).not.toBe(idempotencyKeys[1]);
      idempotencyKeys.forEach((key) => expect(key).toMatch(/^robits-unlock-u1-price_test-\d{4}-\d{2}-\d{2}-/));
    } finally {
      if (prevAppUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = prevAppUrl;
    }
  });

  it("carries a validated challenge/invite next through Stripe return URLs, drops unsafe values", async () => {
    expect(unlockReturnUrl("https://robits.fun", "success", "/challenge/AbC123"))
      .toBe("https://robits.fun/unlock?checkout=success&next=%2Fchallenge%2FAbC123");
    expect(unlockReturnUrl("https://robits.fun", "cancelled", "/game/258"))
      .toBe("https://robits.fun/unlock?checkout=cancelled&next=%2Fgame%2F258");
    expect(unlockReturnUrl("https://robits.fun", "success", "https://evil.example"))
      .toBe("https://robits.fun/unlock?checkout=success");
    expect(unlockReturnUrl("https://robits.fun", "success", "/lobby"))
      .toBe("https://robits.fun/unlock?checkout=success");

    let form: URLSearchParams | null = null;
    const fetchImpl = vi.fn(async (_url: string, init: any) => {
      form = new URLSearchParams(init.body);
      return { ok: true, json: async () => ({ id: "cs_next", url: "https://checkout.stripe.test/cs_next", amount_subtotal: 299, currency: "usd" }) };
    });
    await createUnlockCheckoutSession({
      config: { secretKey: "sk_test_x", webhookSecret: null, priceId: "price_test", testMode: true },
      userId: "u1",
      origin: "https://dev--robits.netlify.app",
      returnPath: "/challenge/AbC123?source=results",
      fetchImpl: fetchImpl as any,
    });
    expect(form!.get("success_url"))
      .toBe("https://dev--robits.netlify.app/unlock?checkout=success&next=%2Fchallenge%2FAbC123%3Fsource%3Dresults");
    expect(form!.get("cancel_url"))
      .toBe("https://dev--robits.netlify.app/unlock?checkout=cancelled&next=%2Fchallenge%2FAbC123%3Fsource%3Dresults");
  });

  it("sends automatic_tax only when explicitly enabled in config", async () => {
    let form: URLSearchParams | null = null;
    const fetchImpl = vi.fn(async (_url: string, init: any) => {
      form = new URLSearchParams(init.body);
      return { ok: true, json: async () => ({ id: "cs_tax", url: "https://checkout.stripe.test/cs_tax", amount_subtotal: 299, amount_total: 320, currency: "usd" }) };
    });
    await createUnlockCheckoutSession({
      config: { secretKey: "sk_live_x", webhookSecret: null, priceId: "price_live", testMode: false, automaticTax: true },
      userId: "u1",
      origin: "https://robits.fun",
      fetchImpl: fetchImpl as any,
    });
    expect(form!.get("automatic_tax[enabled]")).toBe("true");
  });

  it("revoke predicate matches payment intent exactly, customer only as fenced fallback", async () => {
    const queries: string[] = [];
    const db = { execute: vi.fn(async (query: any) => { queries.push(JSON.stringify(query)); return { rows: [{ user_id: "u1" }] }; }) };
    await expect(revokeStripeUnlock(db as any, { paymentIntentId: "pi_1", customerId: "cus_1" })).resolves.toBe(1);
    expect(queries[0]).toContain("stripe_payment_intent_id =");
    expect(queries[0]).toContain("stripe_checkout_session_id =");
    expect(queries[0]).toContain("stripe_customer_id =");
    // Customer fallback can never revoke an account with a recorded
    // payment intent (a later purchase), and needs no PI/session.
    expect(queries[0]).toContain("stripe_payment_intent_id is null");
    await expect(revokeStripeUnlock(db as any, {})).resolves.toBe(0);
    expect(queries).toHaveLength(1);
  });

  it("duplicate grant preserves original unlocked_at, source, and Stripe ids", async () => {
    const queries: string[] = [];
    const db = { execute: vi.fn(async (query: any) => { queries.push(JSON.stringify(query)); return { rows: [{ user_id: "u1" }] }; }) };
    await expect(grantUnlock(db as any, "u1", "stripe", {
      customerId: "cus_1", paymentIntentId: "pi_1", checkoutSessionId: "cs_1",
    })).resolves.toBe(true);
    expect(queries[0]).toContain("coalesce(unlocked_at, now())");
    expect(queries[0]).toContain("case when account_unlocked then unlock_source");
    expect(queries[0]).toContain("case when account_unlocked then stripe_payment_intent_id");
    expect(queries[0]).not.toContain("unlocked_at = now()");
  });
  it("webhook ledger lands with the grant/revoke, never before it", async () => {
    // Batch path (production neon-http): grant + ledger in ONE batch,
    // ledger guarded on the user existing so an unknown user leaves
    // no ledger row and Stripe retries.
    const batched: string[] = [];
    const batchDb = {
      execute: vi.fn((query: any) => ({ statement: JSON.stringify(query) })),
      batch: vi.fn(async (statements: any[]) => {
        batched.push(...statements.map((st) => st.statement));
        return [{ rows: [{ user_id: "u1" }] }, { rows: [{ event_id: "evt_1" }] }];
      }),
    };
    await expect(grantUnlockForStripeEvent(batchDb as any, { id: "evt_1", type: "checkout.session.completed" }, "u1", {
      customerId: "cus_1", paymentIntentId: "pi_1", checkoutSessionId: "cs_1",
    })).resolves.toEqual({ firstDelivery: true, affected: 1 });
    expect(batchDb.batch).toHaveBeenCalledTimes(1);
    expect(batched).toHaveLength(2);
    expect(batched[0]).toContain("update users set");
    expect(batched[1]).toContain("insert into stripe_unlock_events");
    expect(batched[1]).toContain("where exists (select 1 from users");

    // Redelivery: grant re-applies idempotently, ledger conflict
    // reports duplicate instead of swallowing a never-applied grant.
    const dupDb = {
      execute: vi.fn((query: any) => ({ statement: JSON.stringify(query) })),
      batch: vi.fn(async () => [{ rows: [{ user_id: "u1" }] }, { rows: [] }]),
    };
    await expect(grantUnlockForStripeEvent(dupDb as any, { id: "evt_1", type: "checkout.session.completed" }, "u1"))
      .resolves.toEqual({ firstDelivery: false, affected: 1 });

    // Batch failure (DB error) rejects as one unit: no ledger row can
    // have landed alone, so the Stripe retry redoes grant + ledger.
    const failDb = {
      execute: vi.fn((query: any) => ({ statement: JSON.stringify(query) })),
      batch: vi.fn(async () => { throw new Error("neon unavailable"); }),
    };
    await expect(revokeUnlockForStripeEvent(failDb as any, { id: "evt_2", type: "charge.refunded" }, { paymentIntentId: "pi_1" }))
      .rejects.toThrow("neon unavailable");
    expect(failDb.batch).toHaveBeenCalledTimes(1);

    // Sequential fallback (no db.batch): action first, ledger second.
    // A grant failure must never reach the ledger statement.
    const order: string[] = [];
    const seqDb = {
      execute: vi.fn(async (query: any) => {
        const text = JSON.stringify(query);
        order.push(text.includes("stripe_unlock_events") ? "ledger" : "grant");
        if (!text.includes("stripe_unlock_events")) throw new Error("grant failed");
        return { rows: [{ event_id: "evt_3" }] };
      }),
    };
    await expect(grantUnlockForStripeEvent(seqDb as any, { id: "evt_3", type: "checkout.session.completed" }, "u1"))
      .rejects.toThrow("grant failed");
    expect(order).toEqual(["grant"]);

    // Unknown user: no ledger write, affected 0, handler 503s for retry.
    const unknownDb = {
      execute: vi.fn(async (query: any) => {
        const text = JSON.stringify(query);
        order.push(text.includes("stripe_unlock_events") ? "ledger" : "grant");
        return { rows: [] };
      }),
    };
    order.length = 0;
    await expect(grantUnlockForStripeEvent(unknownDb as any, { id: "evt_4", type: "checkout.session.completed" }, "ghost"))
      .resolves.toEqual({ firstDelivery: false, affected: 0 });
    expect(order).toEqual(["grant"]);

    // Revoke with zero matched rows is final and still records.
    const revokeDb = {
      execute: vi.fn((query: any) => ({ statement: JSON.stringify(query) })),
      batch: vi.fn(async () => [{ rows: [] }, { rows: [{ event_id: "evt_5" }] }]),
    };
    await expect(revokeUnlockForStripeEvent(revokeDb as any, { id: "evt_5", type: "charge.refunded" }, { paymentIntentId: "pi_x" }))
      .resolves.toEqual({ firstDelivery: true, affected: 0 });
  });

  it("refuses checkout when the env price id does not match the advertised $2.99", async () => {
    // A stale old-price id left in a deploy context after the
    // price raise must fail closed, never charge the old amount
    // under $2.99 copy (or the reverse after a future change).
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        id: "cs_stale",
        url: "https://checkout.stripe.test/cs_stale",
        amount_subtotal: 199,
        currency: "usd",
      }),
    }));
    await expect(createUnlockCheckoutSession({
      config: { secretKey: "sk_test_x", webhookSecret: null, priceId: "price_stale", testMode: true },
      userId: "u1",
      origin: "https://dev--robits.netlify.app",
      fetchImpl: fetchImpl as any,
    })).rejects.toThrow(/not configured/i);
  });

  it("checkout return origin follows the Robits deploy host, ignoring stale APP_URL", () => {
    const stale = { APP_URL: "https://deploy-preview-1--robits.netlify.app" } as any;
    // Preview/branch/production hosts win over a stale APP_URL.
    expect(resolveUnlockOrigin(stale, "deploy-preview-186--robits.netlify.app"))
      .toBe("https://deploy-preview-186--robits.netlify.app");
    expect(resolveUnlockOrigin(stale, "dev--robits.netlify.app")).toBe("https://dev--robits.netlify.app");
    expect(resolveUnlockOrigin(stale, "robits.fun")).toBe("https://robits.fun");
    expect(resolveUnlockOrigin(stale, "www.robits.fun")).toBe("https://www.robits.fun");
    // Non-Robits hosts can never steer the redirect.
    expect(resolveUnlockOrigin(stale, "evil.example")).toBe("https://deploy-preview-1--robits.netlify.app");
    expect(resolveUnlockOrigin({} as any, "robits.fun.evil.example")).toBe("https://robits.fun");
    expect(resolveUnlockOrigin({} as any, "evil--robits.netlify.app.evil.example")).toBe("https://robits.fun");
    expect(resolveUnlockOrigin({} as any, "notrobits.netlify.app")).toBe("https://robits.fun");
    expect(isRobitsHost("deploy-preview-9--robits.netlify.app")).toBe(true);
    expect(isRobitsHost("localhost:8888")).toBe(false);
    expect(isRobitsHost(undefined)).toBe(false);
    // No host: APP_URL override, then Netlify URL, then production.
    expect(resolveUnlockOrigin({ APP_URL: "https://preview.example/path" } as any)).toBe("https://preview.example");
    expect(resolveUnlockOrigin({ URL: "https://robits.fun" } as any)).toBe("https://robits.fun");
    expect(resolveUnlockOrigin({ URL: "https://evil.example" } as any)).toBe("https://robits.fun");
    expect(resolveUnlockOrigin({} as any)).toBe("https://robits.fun");
  });

  it("checkout session keeps a preview return origin despite stale APP_URL", async () => {
    const prevAppUrl = process.env.APP_URL;
    process.env.APP_URL = "https://deploy-preview-1--robits.netlify.app";
    try {
      let successUrl = "";
      const fetchImpl = vi.fn(async (_url: string, init: any) => {
        successUrl = new URLSearchParams(init.body).get("success_url") || "";
        return { ok: true, json: async () => ({ id: "cs_2", url: "https://checkout.stripe.test/cs_2", amount_subtotal: 299, currency: "usd" }) };
      });
      await createUnlockCheckoutSession({
        config: { secretKey: "sk_test_x", webhookSecret: null, priceId: "price_test", testMode: true },
        userId: "u1",
        origin: "https://deploy-preview-186--robits.netlify.app",
        fetchImpl: fetchImpl as any,
      });
      expect(successUrl).toBe("https://deploy-preview-186--robits.netlify.app/unlock?checkout=success");
    } finally {
      if (prevAppUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = prevAppUrl;
    }
  });

});
