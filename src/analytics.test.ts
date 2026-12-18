import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANALYTICS_EVENTS,
  CONSENT_STORAGE_KEY,
  analyticsConfigured,
  getAnalyticsConsent,
  getAnalyticsDistinctId,
  routeTemplateForPath,
  sanitizeAnalyticsProps,
  setAnalyticsConsent,
  track,
} from "./analytics";
import {
  captureServerEvent,
  validAnalyticsDistinctId,
} from "../netlify/functions/utils/serverAnalytics";

describe("analytics consent gate", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("defaults to unknown and creates no anonymous id", () => {
    expect(getAnalyticsConsent()).toBe("unknown");
    expect(getAnalyticsDistinctId()).toBeNull();
    expect(localStorage.getItem("robits_anon_id")).toBeNull();
  });

  it("denied consent deletes any anonymous id", () => {
    localStorage.setItem("robits_anon_id", "anon-123");
    setAnalyticsConsent(false);
    expect(getAnalyticsConsent()).toBe("denied");
    expect(localStorage.getItem("robits_anon_id")).toBeNull();
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe("denied");
  });

  it("track sends nothing while analytics env is not configured", () => {
    // Test env has no VITE_ANALYTICS_PROVIDER/VITE_POSTHOG_KEY, which
    // is also the production state until Jonathan opts in via Netlify.
    expect(analyticsConfigured()).toBe(false);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    setAnalyticsConsent(true);
    track("landing_viewed", { route: "/" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem("robits_anon_id")).toBeNull();
  });
});

describe("analytics property sanitizer", () => {
  it("keeps coarse product properties", () => {
    expect(sanitizeAnalyticsProps({
      route: "/game/:gameId", mode: "multiplayer", grid_size: 8,
      max_players: 4, test_mode: true, result: "success",
    })).toEqual({
      route: "/game/:gameId", mode: "multiplayer", grid_size: 8,
      max_players: 4, test_mode: true, result: "success",
    });
  });

  it("drops PII keys, emails, and free text", () => {
    expect(sanitizeAnalyticsProps({
      email: "a@example.com", username: "Enirrisky", user_id: "u1",
      gameId: 42, invite_code: "ROBIT-XXXX", targetUser: "someone",
      reason: "something went wrong for a@example.com",
      contact: "a@example.com", turns: 7, empty: null,
      error_code: "network_timeout", code: "ROBIT-XXXX",
    })).toEqual({ turns: 7, error_code: "network_timeout" });
  });
});

describe("route templates", () => {
  it("collapses identifying segments", () => {
    expect(routeTemplateForPath("/")).toBe("/");
    expect(routeTemplateForPath("/lobby")).toBe("/lobby");
    expect(routeTemplateForPath("/game/12345")).toBe("/game/:gameId");
    expect(routeTemplateForPath("/profile/Enirrisky")).toBe("/profile/:username");
    expect(routeTemplateForPath("/bots/Sparky")).toBe("/bots/:name");
    expect(routeTemplateForPath("/admin/users")).toBe("/admin");
  });
});

describe("event taxonomy", () => {
  it("covers the full funnel with unique snake_case names", () => {
    expect(new Set(ANALYTICS_EVENTS).size).toBe(ANALYTICS_EVENTS.length);
    for (const event of ANALYTICS_EVENTS) expect(event).toMatch(/^[a-z_]+$/);
    for (const required of [
      "landing_viewed", "register_completed", "tutorial_completed",
      "arcade_started", "unlock_viewed", "unlock_checkout_started",
      "unlock_completed", "lobby_viewed", "match_created",
      "match_joined", "match_started", "match_completed",
      "friend_added", "invite_redeemed", "account_deleted",
    ]) {
      expect(ANALYTICS_EVENTS).toContain(required);
    }
  });
});

describe("server analytics (webhook unlock_completed)", () => {
  const anon = "123e4567-e89b-12d3-a456-426614174000";

  it("accepts only UUID distinct ids", () => {
    expect(validAnalyticsDistinctId(anon)).toBe(anon);
    expect(validAnalyticsDistinctId("Enirrisky")).toBeNull();
    expect(validAnalyticsDistinctId("a@example.com")).toBeNull();
    expect(validAnalyticsDistinctId(null)).toBeNull();
    expect(validAnalyticsDistinctId(42)).toBeNull();
  });

  it("sends nothing without project key or consented id", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true })) as any;
    expect(await captureServerEvent("unlock_completed", anon, {}, {}, fetchImpl)).toBe(false);
    expect(await captureServerEvent(
      "unlock_completed", null, {}, { POSTHOG_PROJECT_KEY: "phc_test" } as any, fetchImpl
    )).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("captures with no person profile and no GeoIP", async () => {
    let sent: any = null;
    const fetchImpl = vi.fn(async (_url: string, init: any) => {
      sent = JSON.parse(init.body);
      return { ok: true };
    }) as any;
    const ok = await captureServerEvent(
      "unlock_completed", anon, { source: "stripe_webhook" },
      { POSTHOG_PROJECT_KEY: "phc_test" } as any, fetchImpl
    );
    expect(ok).toBe(true);
    expect(sent.event).toBe("unlock_completed");
    expect(sent.distinct_id).toBe(anon);
    expect(sent.properties.$process_person_profile).toBe(false);
    expect(sent.properties.$geoip_disable).toBe(true);
    expect(JSON.stringify(sent)).not.toContain("user");
  });
});
