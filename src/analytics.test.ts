import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ANALYTICS_EVENTS,
  ATTRIBUTION_STORAGE_KEY,
  CONSENT_STORAGE_KEY,
  analyticsConfigured,
  analyticsEnvironmentForHost,
  analyticsEventProperties,
  arcadeCompletion,
  attributionFromUrl,
  bucketCount,
  bucketSeconds,
  deviceContextProps,
  programCompositionProps,
  getAnalyticsConsent,
  hazardOutcomeProps,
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

describe("host/environment properties", () => {
  it("maps hostnames to environments deterministically", () => {
    const cases: Array<[string, string]> = [
      ["robits.fun", "production"],
      ["www.robits.fun", "production"],
      ["ROBITS.FUN", "production"],
      ["dev--robits.netlify.app", "dev"],
      ["deploy-preview-186--robits.netlify.app", "preview"],
      ["feature-analytics--robits.netlify.app", "preview"],
      ["localhost", "local"],
      ["app.localhost", "local"],
      ["127.0.0.1", "local"],
      ["::1", "local"],
      ["robits.netlify.app", "other"],
      ["example.com", "other"],
      ["", "other"],
    ];
    for (const [host, environment] of cases) {
      expect(analyticsEnvironmentForHost(host), host).toBe(environment);
    }
  });

  it("adds host/environment to every event's properties", () => {
    // analyticsEventProperties is the single property builder
    // track() sends for every event in the taxonomy.
    for (const hostname of [
      "robits.fun",
      "dev--robits.netlify.app",
      "deploy-preview-186--robits.netlify.app",
      "localhost",
    ]) {
      expect(analyticsEventProperties({ route: "/" }, hostname)).toMatchObject({
        host: hostname,
        environment: analyticsEnvironmentForHost(hostname),
      });
    }
    // Default: the page's own hostname (jsdom: localhost).
    expect(analyticsEventProperties({ route: "/" })).toMatchObject({
      host: "localhost",
      environment: "local",
    });
  });

  it("call sites cannot spoof or omit host/environment", () => {
    expect(
      analyticsEventProperties(
        { host: "robits.fun", environment: "production" },
        "dev--robits.netlify.app"
      )
    ).toMatchObject({ host: "dev--robits.netlify.app", environment: "dev" });
  });

  it("never sends a URL, path, query, or malformed host", () => {
    const props = analyticsEventProperties(
      { route: "/register" },
      "https://robits.fun/register?email=a@example.com"
    );
    expect(props.host).toBe("unknown");
    expect(props.environment).toBe("other");
    expect(JSON.stringify(props)).not.toContain("example.com");
    expect(JSON.stringify(props)).not.toContain("?");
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
      "session_started", "landing_viewed", "cta_clicked",
      "register_completed", "login_completed",
      "tutorial_step_viewed", "tutorial_completed",
      "arcade_started", "arcade_completed",
      "unlock_viewed", "unlock_checkout_started",
      "unlock_completed", "lobby_viewed", "match_created",
      "match_joined", "match_started", "match_completed",
      "program_submitted", "game_info_opened", "sidebar_section_toggled",
      "intel_opened", "tile_callout_opened", "settings_changed",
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
    // No APP_URL configured: labels still present, honestly unknown.
    expect(sent.properties.host).toBe("unknown");
    expect(sent.properties.environment).toBe("other");
  });

  it("derives host/environment from APP_URL, overriding caller props", async () => {
    let sent: any = null;
    const fetchImpl = vi.fn(async (_url: string, init: any) => {
      sent = JSON.parse(init.body);
      return { ok: true };
    }) as any;
    const ok = await captureServerEvent(
      "unlock_completed", anon,
      { source: "stripe_webhook", host: "spoofed.example", environment: "production" },
      {
        POSTHOG_PROJECT_KEY: "phc_test",
        APP_URL: "https://dev--robits.netlify.app/some/path?x=1",
      } as any,
      fetchImpl
    );
    expect(ok).toBe(true);
    expect(sent.properties.host).toBe("dev--robits.netlify.app");
    expect(sent.properties.environment).toBe("dev");
    expect(JSON.stringify(sent.properties)).not.toContain("some/path");
  });
});

describe("attribution parser (UTM / ref / referrer)", () => {
  it("keeps allowlisted UTM slugs, lowercased, and derives the source", () => {
    expect(attributionFromUrl(
      "?utm_source=Itch.IO&utm_medium=Store-Page&utm_campaign=launch_dec&utm_content=hero&utm_term=robots",
      "", "robits.fun"
    )).toEqual({
      utm_source: "itch.io", utm_medium: "store-page",
      utm_campaign: "launch_dec", utm_content: "hero", utm_term: "robots",
      acquisition_source: "itch.io", attribution_kind: "utm",
    });
  });

  it("never reads click ids or non-slug values", () => {
    const out = attributionFromUrl(
      "?utm_source=a@example.com&utm_campaign=hello%20world&gclid=abc123&fbclid=xyz&utm_id=42&ref=producthunt",
      "", "robits.fun"
    );
    expect(out).toEqual({
      acquisition_source: "producthunt", attribution_kind: "ref",
    });
    expect(JSON.stringify(out)).not.toContain("abc123");
  });

  it("reduces the referrer to its host and drops path/query", () => {
    expect(attributionFromUrl(
      "", "https://www.reddit.com/r/WebGames/comments/abc/?sort=new", "robits.fun"
    )).toEqual({
      referrer_host: "reddit.com",
      acquisition_source: "reddit.com", attribution_kind: "referrer",
    });
  });

  it("treats same-host and invalid referrers as direct", () => {
    expect(attributionFromUrl("", "https://robits.fun/lobby", "robits.fun"))
      .toEqual({ acquisition_source: "direct", attribution_kind: "direct" });
    expect(attributionFromUrl("", "not a url", "robits.fun"))
      .toEqual({ acquisition_source: "direct", attribution_kind: "direct" });
    expect(attributionFromUrl("", "", "robits.fun"))
      .toEqual({ acquisition_source: "direct", attribution_kind: "direct" });
  });

  it("UTM beats ref beats referrer for acquisition_source", () => {
    const out = attributionFromUrl(
      "?ref=producthunt", "https://itch.io/game", "robits.fun"
    );
    expect(out.acquisition_source).toBe("producthunt");
    expect(out.referrer_host).toBe("itch.io");
  });

  it("attribution properties pass the sanitizer", () => {
    const props = attributionFromUrl("?utm_source=itch&utm_campaign=launch", "", "robits.fun");
    expect(sanitizeAnalyticsProps(props)).toEqual(props);
  });
});

describe("attribution consent lifecycle", () => {
  // The test env has no provider configured (env is inlined at
  // build time and cannot be stubbed per-module), so these assert
  // the storage/property contract that track() sends from; the
  // existing consent-gate tests cover that nothing is fetched
  // while unconfigured or unconsented.
  const loadFresh = async () => {
    vi.resetModules();
    return import("./analytics");
  };

  beforeEach(() => {
    localStorage.clear();
    window.history.pushState({}, "", "/?utm_source=itch&utm_medium=store&utm_campaign=launch");
  });
  afterEach(() => {
    window.history.pushState({}, "", "/");
  });

  it("holds attribution in memory pre-consent, persists only after grant", async () => {
    const a = await loadFresh();
    a.captureAttribution();
    expect(localStorage.getItem(ATTRIBUTION_STORAGE_KEY)).toBeNull();
    expect(a.getAttributionProps()).toEqual({});
    expect(a.analyticsEventProperties({ route: "/" })).not.toHaveProperty("utm_source");

    a.setAnalyticsConsent(true, "banner");
    expect(JSON.parse(localStorage.getItem(ATTRIBUTION_STORAGE_KEY)!)).toMatchObject({
      utm_source: "itch", utm_medium: "store", utm_campaign: "launch",
      acquisition_source: "itch", attribution_kind: "utm",
    });
    // Every consented event carries attribution under its own props.
    expect(a.analyticsEventProperties({ won: true, turns: 9 })).toMatchObject({
      won: true, turns: 9, acquisition_source: "itch", utm_source: "itch",
      $process_person_profile: false, $geoip_disable: true,
    });
    expect(a.consentGrantedProps("banner", "/")).toEqual({
      consent_surface: "banner", route: "/",
    });
    expect(a.consentGrantedProps("settings", "/game/12345")).toEqual({
      consent_surface: "settings", route: "/game/:gameId",
    });

    // Opting out deletes attribution + anon id.
    localStorage.setItem("robits_anon_id", "anon-123");
    a.setAnalyticsConsent(false, "settings");
    expect(localStorage.getItem(ATTRIBUTION_STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem("robits_anon_id")).toBeNull();
    expect(a.getAttributionProps()).toEqual({});
  });

  it("denial discards attribution and later page views do not re-capture", async () => {
    const a = await loadFresh();
    a.captureAttribution();
    a.setAnalyticsConsent(false, "banner");
    a.captureAttribution(); // denied: must stay discarded
    expect(localStorage.getItem(ATTRIBUTION_STORAGE_KEY)).toBeNull();
    expect(a.getAttributionProps()).toEqual({});

    // Granting later from settings, off the landing URL, reports
    // direct rather than resurrecting the declined capture.
    window.history.pushState({}, "", "/lobby");
    a.setAnalyticsConsent(true, "settings");
    expect(a.getAttributionProps()).toEqual({
      acquisition_source: "direct", attribution_kind: "direct",
    });
  });

  it("first-touch stored attribution wins over a later campaign link", async () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, "granted");
    localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify({
      utm_source: "reddit", acquisition_source: "reddit", attribution_kind: "utm",
    }));
    const a = await loadFresh();
    a.captureAttribution(); // URL says itch; stored reddit must win
    expect(a.getAttributionProps()).toMatchObject({ acquisition_source: "reddit" });
  });
});

describe("arcade completion detection", () => {
  const battle = (playerCoins: number, enemyCoins: number[], extra: any = {}) => ({
    coinsToWin: 3,
    turnCount: 7,
    playerRobot: { coins: playerCoins, position: { x: 1, y: 1 } },
    enemies: enemyCoins.map((coins, i) => ({ coins, position: { x: 2 + i, y: 2 } })),
    coins: [{ x: 0, y: 0 }],
    ...extra,
  });

  it("returns null while nobody has reached coinsToWin", () => {
    expect(arcadeCompletion(battle(2, [2, 0]))).toBeNull();
    expect(arcadeCompletion(null)).toBeNull();
    expect(arcadeCompletion(undefined)).toBeNull();
  });

  it("reports a player win with coarse properties only", () => {
    expect(arcadeCompletion(battle(3, [1, 2]))).toMatchObject({
      won: true, turns: 7, bot_count: 2, player_coins: 3, winner_coins: 3,
    });
  });

  it("reports a bot win as won=false; a tie counts as a player win", () => {
    expect(arcadeCompletion(battle(1, [3]))).toMatchObject({ won: false });
    expect(arcadeCompletion(battle(3, [3]))).toMatchObject({ won: true });
  });

  it("falls back to 10 coins for legacy states without coinsToWin", () => {
    expect(arcadeCompletion(battle(9, [0], { coinsToWin: undefined }))).toBeNull();
    expect(arcadeCompletion(battle(10, [0], { coinsToWin: undefined })))
      .toMatchObject({ won: true });
  });

  it("dedupe key is stable for one board and differs across boards", () => {
    const a = arcadeCompletion(battle(3, [1]))!;
    const b = arcadeCompletion(battle(3, [1]))!;
    const c = arcadeCompletion(battle(3, [1], { coins: [{ x: 5, y: 5 }] }))!;
    expect(a.dedupeKey).toBe(b.dedupeKey);
    expect(a.dedupeKey).not.toBe(c.dedupeKey);
  });
});


describe("expanded behavior analytics helpers", () => {
  it("aggregates authored program composition including Stay and specials", () => {
    expect(programCompositionProps([
      { type: "MOVE_FORWARD" }, { type: "MOVE_FORWARD" },
      { type: "TURN_LEFT" }, { type: "STAY" },
      { type: "SHOOT" }, { type: "LASER" }, { type: "LASER" },
    ])).toMatchObject({
      command_count: 7, forward_count: 2, turn_left_count: 1,
      turn_right_count: 0, stay_count: 1, shoot_count: 1,
      shield_count: 0, blast_count: 0, mine_count: 0, laser_count: 2,
      special_count: 3, used_stay: true, used_special: true,
      first_command: "forward", last_command: "laser",
    });
    expect(programCompositionProps([])).toMatchObject({
      command_count: 0, used_stay: false, first_command: "none",
    });
  });

  it("buckets counts, time, and device context coarsely", () => {
    expect(bucketCount(0)).toBe("0");
    expect(bucketCount(3)).toBe("2-3");
    expect(bucketCount(25)).toBe("21+");
    expect(bucketSeconds(5)).toBe("0-9s");
    expect(bucketSeconds(90)).toBe("1-2m");
    expect(deviceContextProps(390, true, 5)).toMatchObject({
      device_type: "mobile", viewport_bucket: "small", input_modality: "touch",
    });
    expect(deviceContextProps(1600, false, 0)).toMatchObject({
      device_type: "desktop", viewport_bucket: "xlarge", input_modality: "mouse_keyboard",
    });
    expect(analyticsEventProperties({ device_type: "spoofed" }, "robits.fun"))
      .not.toMatchObject({ device_type: "spoofed" });
  });
});

describe("hazard outcome analytics", () => {
  it("counts outcomes without positions or ids", () => {
    const props = hazardOutcomeProps([
      { reason: "Lightning rerolled to column 1, row 1", commandType: "LIGHTNING", effect: { kind: "LIGHTNING", tiles: [{ x: 0, y: 0 }, { x: 1, y: 1 }] } },
      { reason: "A bullet hit B", effect: { kind: "BULLET", hitIds: ["b"], pushedIds: [] } },
      { reason: "A bullet pushed a bullet chain east", effect: { kind: "BULLET", hitIds: [], pushedIds: ["v", "w"] } },
      { reason: "Bullet push east blocked by a wall", effect: { kind: "BULLET", hitIds: [], pushedIds: [], pushBlocked: true } },
      { reason: "A placed a hidden mine", effect: { kind: "MINE", mineAction: "placed", tiles: [] } },
      { reason: "B triggered a hidden mine at column 6, row 6", effect: { kind: "MINE", mineAction: "exploded" } },
      { reason: "Spawned Coins", commandType: "SPAWN" },
    ]);
    expect(props).toMatchObject({
      bullet_hit_count: 1,
      bullet_push_count: 1,
      bullet_chain_push_count: 1,
      bullet_push_blocked_count: 1,
      mine_placed_count: 1,
      mine_explosion_count: 1,
      lightning_reroll_count: 2,
      spawner_spawn_count: 1,
    });
    const clean = sanitizeAnalyticsProps(props);
    expect(JSON.stringify(clean)).not.toMatch(/column|row|"b"|"v"|"w"/);
  });
});
