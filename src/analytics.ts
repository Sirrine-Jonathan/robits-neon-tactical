/**
 * Privacy-first product analytics + feature flags.
 *
 * Nothing is sent unless BOTH gates pass:
 *   1. Env opt-in: VITE_ANALYTICS_PROVIDER=posthog and
 *      VITE_POSTHOG_KEY=<project key> (docs/ANALYTICS_FLAGS.md).
 *   2. Player consent (localStorage robits_analytics_consent).
 *      Unknown/denied consent, Do Not Track, and Global Privacy
 *      Control mean no capture, no flag decide request, and no
 *      anonymous id is created or stored.
 *
 * No SDK, no autocapture, no session replay, no person profiles
 * ($process_person_profile=false), no GeoIP. distinct_id is a
 * random anonymous UUID created only after consent, never a
 * username/email/account id, deleted on opt-out. Properties pass
 * sanitizeAnalyticsProps, which drops identifying keys and
 * free-text values so a careless call site cannot leak PII.
 *
 * Every event also carries host (window.location.hostname only,
 * never a full URL/query) and environment (production/dev/
 * preview/local/other, derived from the hostname in
 * analyticsEnvironment.ts), so PostHog can split production from
 * dev/preview traffic. These override any call-site values.
 *
 * Attribution (UTM / ref / referrer host) follows the same gates:
 * it is read into memory only on the landing page view, never
 * persisted or sent before consent, discarded on denial, and
 * stored (first-touch) only after a grant. See
 * docs/ANALYTICS_FLAGS.md for the consent-denominator limits this
 * model deliberately accepts.
 */

import { analyticsHostEnvironmentProps } from "./analyticsEnvironment";

export {
  analyticsEnvironmentForHost,
  analyticsHostEnvironmentProps,
  normalizeAnalyticsHost,
  type AnalyticsEnvironment,
} from "./analyticsEnvironment";

export const ANALYTICS_EVENTS = [
  "session_started", "landing_viewed", "page_viewed", "cta_clicked",
  "dashboard_viewed",
  "register_started", "register_completed", "register_failed",
  "login_started", "login_completed", "login_failed", "logout_completed",
  "tutorial_started", "tutorial_step_viewed", "tutorial_step_completed",
  "tutorial_completed", "tutorial_skipped",
  "arcade_started", "arcade_completed", "arcade_exited",
  "unlock_viewed", "unlock_checkout_started",
  "unlock_checkout_returned", "unlock_completed",
  "invite_sent", "invite_link_copied", "invite_accepted",
  "invite_redeemed", "invite_redeem_failed",
  "lobby_viewed", "match_create_started", "match_created",
  "match_create_failed", "match_joined", "match_join_failed",
  "match_left", "match_cancelled", "match_started", "match_completed",
  "program_started", "program_submitted", "program_submit_failed",
  "turn_resolved", "playback_started", "playback_skipped",
  "playback_completed", "rematch_offered", "rematch_opted_in",
  "rematch_started",
  "challenge_created", "challenge_link_copied", "challenge_viewed",
  "challenge_accepted", "challenge_match_started",
  "challenge_match_finished", "challenge_reshared",
  "game_info_opened", "sidebar_section_toggled", "intel_opened",
  "tile_callout_opened", "board_zoomed", "board_centered",
  "program_panel_toggled", "settings_changed", "profile_viewed",
  "notification_opened", "notification_clicked",
  "push_enabled", "push_disabled", "push_permission_result",
  "friend_added", "friend_removed", "friend_request_sent",
  "user_blocked", "user_unblocked", "active_games_toggled",
  "api_error", "account_deleted",
  "analytics_consent_granted", "analytics_consent_denied",
  "pwa_install_prompt_result", "pwa_installed_detected",
] as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENTS)[number];
export type AnalyticsConsent = "granted" | "denied" | "unknown";
type Props = Record<string, string | number | boolean | null | undefined>;

import { isPortalLocation } from "./portalMode";

const env = (import.meta as any).env ?? {};
const providerName: string = env.VITE_ANALYTICS_PROVIDER ?? "none";
const posthogKey: string | undefined = env.VITE_POSTHOG_KEY;
const posthogHost: string = env.VITE_POSTHOG_HOST ?? "https://us.i.posthog.com";

export const CONSENT_STORAGE_KEY = "robits_analytics_consent";
const ANON_ID_KEY = "robits_anon_id";
let sessionStartedSent = false;
export const CONSENT_CHANGE_EVENT = "robits:analytics-consent";

export const analyticsConfigured = (): boolean =>
  providerName === "posthog" && !!posthogKey;

/** Do Not Track or Global Privacy Control: a hard no. */
export function privacySignalOptOut(): boolean {
  try {
    const nav = navigator as any;
    return nav.doNotTrack === "1" || nav.globalPrivacyControl === true;
  } catch {
    return false;
  }
}

export function getAnalyticsConsent(): AnalyticsConsent {
  if (privacySignalOptOut()) return "denied";
  try {
    const stored = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (stored === "granted" || stored === "denied") return stored;
  } catch {}
  return "unknown";
}

/**
 * First-touch acquisition attribution, privacy-safe by allowlist.
 *
 * Only utm_source/medium/campaign/content/term and a ref slug are
 * read from the landing URL, and only when the value is a short
 * lowercase slug (no free text, emails, or click ids such as
 * gclid/fbclid/utm_id, which are never read). The referrer is
 * reduced to its host ("itch.io"); path and query are dropped and
 * same-host referrers count as internal navigation, not a source.
 *
 * Lifecycle: captureAttribution() runs on the first page view and
 * holds the result in memory only. Nothing is persisted or sent
 * while consent is unknown. On grant it is stored in localStorage
 * (robits_attribution, first-touch wins across sessions) and
 * attached to every event; on denial/opt-out both the in-memory
 * and stored copies are deleted with the anonymous id.
 */
export const ATTRIBUTION_STORAGE_KEY = "robits_attribution";
const UTM_KEYS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
] as const;
const SLUG_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const HOST_RE = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;

export type AttributionProps = Record<string, string>;

function slugValue(raw: string | null): string | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  return SLUG_RE.test(value) ? value : null;
}

function referrerHost(referrer: string, currentHost?: string): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host.length > 64 || !HOST_RE.test(host)) return null;
    const own = (currentHost ?? "").toLowerCase().replace(/^www\./, "");
    return host === own ? null : host;
  } catch {
    return null;
  }
}

/** Pure parser so the allowlist is unit-testable without a browser. */
export function attributionFromUrl(
  search: string,
  referrer: string,
  currentHost?: string
): AttributionProps {
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const out: AttributionProps = {};
  for (const key of UTM_KEYS) {
    const value = slugValue(params.get(key));
    if (value) out[key] = value;
  }
  const ref = slugValue(params.get("ref"));
  const host = referrerHost(referrer, currentHost);
  if (host) out.referrer_host = host;
  // One coarse channel label for funnel breakdowns, best signal first.
  if (out.utm_source) {
    out.acquisition_source = out.utm_source;
    out.attribution_kind = "utm";
  } else if (ref) {
    out.acquisition_source = ref;
    out.attribution_kind = "ref";
  } else if (host) {
    out.acquisition_source = host;
    out.attribution_kind = "referrer";
  } else {
    out.acquisition_source = "direct";
    out.attribution_kind = "direct";
  }
  return out;
}

let sessionAttribution: AttributionProps | null = null;

function storedAttribution(): AttributionProps | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(ATTRIBUTION_STORAGE_KEY) ?? "null");
    if (!parsed || typeof parsed !== "object") return null;
    // Re-run the allowlist on read so a tampered/legacy value
    // cannot smuggle arbitrary properties into events.
    const clean: AttributionProps = {};
    for (const key of [...UTM_KEYS, "referrer_host", "acquisition_source", "attribution_kind"]) {
      const value = slugValue(typeof parsed[key] === "string" ? parsed[key] : null);
      if (value) clean[key] = value;
    }
    return clean.acquisition_source ? clean : null;
  } catch {
    return null;
  }
}

/**
 * Read attribution from the landing URL/referrer, once per page
 * load. In-memory only until consent is granted; a no-op for
 * DNT/GPC browsers, which have already said no.
 */
export function captureAttribution(): void {
  // Denied (including DNT/GPC) means do not even hold it in memory:
  // a denial discards the capture and later page views must not
  // quietly re-capture it.
  if (sessionAttribution || getAnalyticsConsent() === "denied") return;
  try {
    sessionAttribution = attributionFromUrl(
      window.location.search,
      document.referrer,
      window.location.hostname
    );
  } catch {}
  if (getAnalyticsConsent() === "granted") persistAttribution();
}

function persistAttribution(): void {
  // Storage is a post-consent act only (DNT/GPC overrides a stored
  // grant in getAnalyticsConsent, so this also covers that case).
  if (getAnalyticsConsent() !== "granted") return;
  // First-touch wins: an existing stored attribution is the
  // channel that originally brought this browser, keep it.
  const existing = storedAttribution();
  if (existing) {
    sessionAttribution = existing;
    return;
  }
  if (!sessionAttribution) captureAttribution();
  if (!sessionAttribution) return;
  try {
    localStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(sessionAttribution));
  } catch {}
}

/**
 * Attribution properties for consented events; empty otherwise, so
 * a pre-consent in-memory capture can never leak through a stray
 * track() call (track() is consent-gated too, defense in depth).
 */
export function getAttributionProps(): AttributionProps {
  if (getAnalyticsConsent() !== "granted") return {};
  return storedAttribution() ?? sessionAttribution ?? {};
}

export type ConsentSurface = "banner" | "settings";

/** Denominator props for the granted side; see setAnalyticsConsent. */
export function consentGrantedProps(
  surface: ConsentSurface,
  pathname: string
): Props {
  return { consent_surface: surface, route: routeTemplateForPath(pathname) };
}

export function setAnalyticsConsent(
  granted: boolean,
  surface: ConsentSurface = "banner"
): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, granted ? "granted" : "denied");
    if (!granted) {
      localStorage.removeItem(ANON_ID_KEY);
      localStorage.removeItem(ATTRIBUTION_STORAGE_KEY);
      try { sessionStorage.removeItem("robits_analytics_session_started"); } catch {}
      sessionStartedSent = false;
      sessionAttribution = null;
    }
  } catch {}
  if (granted) persistAttribution();
  try {
    window.dispatchEvent(new Event(CONSENT_CHANGE_EVENT));
  } catch {}
  // Record a grant only; a denial must not generate the traffic it
  // refuses, so there is deliberately no client-side denied count
  // (analytics_consent_denied stays taxonomy-only). The granted
  // event is the measurable side of the consent denominator: it
  // carries the surface, the route template where consent was
  // given, and (via track) the acquisition attribution, so grant
  // volume can be broken down by channel even though the decline
  // total is unknowable by design. See docs/ANALYTICS_FLAGS.md.
  if (granted) {
    let pathname = "/";
    try {
      pathname = window.location.pathname;
    } catch {}
    trackSessionStarted({ route: routeTemplateForPath(pathname), consent_surface: surface });
    track("analytics_consent_granted", consentGrantedProps(surface, pathname));
  }
}

const BLOCKED_KEY =
  /(e-?mail|user_?name|password|token|secret|invite_?code|\bcode\b|target|^name$|_name$|^id$|_id$|game_?id|session|address|phone)/i;

/**
 * Only coarse, non-identifying properties survive: short strings
 * with no whitespace and no "@" (no free text, no emails), finite
 * numbers, booleans. Route templates ("/game/:gameId") pass; raw
 * ids and names are dropped by key.
 */
export function sanitizeAnalyticsProps(
  props?: Props
): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (!props) return out;
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined) continue;
    if (BLOCKED_KEY.test(key)) continue;
    if (typeof value === "number") {
      if (Number.isFinite(value)) out[key] = value;
    } else if (typeof value === "boolean") {
      out[key] = value;
    } else if (typeof value === "string") {
      if (value.length > 64 || /\s/.test(value) || value.includes("@")) continue;
      out[key] = value;
    }
  }
  return out;
}

/** Collapse identifying path segments so page views carry no ids. */
export function routeTemplateForPath(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "/";
  const [head, ...rest] = parts;
  if (head === "game" && rest.length) return "/game/:gameId";
  if (head === "profile" && rest.length) return "/profile/:username";
  if (head === "bots" && rest.length) return "/bots/:name";
  if (head === "challenge" && rest.length) return "/challenge/:challengeId";
  if (head === "admin") return "/admin";
  return `/${head}`;
}

function anonymousDistinctId(): string | null {
  if (!analyticsConfigured() || getAnalyticsConsent() !== "granted") return null;
  try {
    let anon = localStorage.getItem(ANON_ID_KEY);
    if (!anon) {
      anon = crypto.randomUUID();
      localStorage.setItem(ANON_ID_KEY, anon);
    }
    return anon;
  } catch {
    return null;
  }
}

/**
 * Anonymous distinct_id for joining the Stripe webhook's
 * unlock_completed to this browser's funnel. Null unless analytics
 * is configured and consent granted; only then does checkout pass
 * it through Stripe session metadata.
 */
export const getAnalyticsDistinctId = (): string | null => anonymousDistinctId();

/**
 * Properties for one event: first-touch attribution underneath the
 * call site's own props (explicit props win), both sanitized.
 * host/environment are added last so every event carries the real
 * hostname and its derived environment, whatever the call site
 * passed. Exported pure-ish for unit tests, since the test env
 * cannot configure a provider (env is inlined at build time);
 * hostname is injectable for the same reason.
 */
export function analyticsEventProperties(
  props?: Props,
  hostname?: string
): Record<string, string | number | boolean> {
  let host = hostname;
  if (host === undefined) {
    try {
      host = window.location.hostname;
    } catch {
      host = undefined;
    }
  }
  return {
    ...sanitizeAnalyticsProps(getAttributionProps()),
    ...sanitizeAnalyticsProps(props),
    ...sanitizeAnalyticsProps(deviceContextProps()),
    ...analyticsHostEnvironmentProps(host),
    $lib: "robits-internal",
    $process_person_profile: false,
    $geoip_disable: true,
  };
}

export function track(event: AnalyticsEvent, props?: Props): void {
  // Portal embeds send no analytics, whatever the call site.
  if (isPortalLocation()) return;
  try {
    const distinctId = anonymousDistinctId();
    if (!distinctId) return;
    fetch(`${posthogHost}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        api_key: posthogKey,
        event,
        distinct_id: distinctId,
        properties: analyticsEventProperties(props),
      }),
    }).catch(() => {});
  } catch {}
}


/** Coarse buckets keep behavior useful without exact timing/size fingerprints. */
export function bucketCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0";
  if (value === 1) return "1";
  if (value <= 3) return "2-3";
  if (value <= 5) return "4-5";
  if (value <= 10) return "6-10";
  if (value <= 20) return "11-20";
  return "21+";
}
export function bucketSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "unknown";
  if (seconds < 10) return "0-9s";
  if (seconds < 30) return "10-29s";
  if (seconds < 60) return "30-59s";
  if (seconds < 180) return "1-2m";
  if (seconds < 600) return "3-9m";
  return "10m+";
}
export function deviceContextProps(
  width?: number,
  coarsePointer?: boolean,
  touchPoints?: number
): Props {
  let w = width;
  let coarse = coarsePointer;
  let touches = touchPoints;
  try {
    if (w === undefined) w = window.innerWidth;
    if (coarse === undefined) coarse = window.matchMedia?.("(pointer: coarse)")?.matches;
    if (touches === undefined) touches = navigator.maxTouchPoints;
  } catch {}
  const device_type = w === undefined ? "unknown" : w < 640 ? "mobile" : w < 1024 ? "tablet" : "desktop";
  const viewport_bucket = w === undefined ? "unknown" : w < 640 ? "small" : w < 1024 ? "medium" : w < 1440 ? "large" : "xlarge";
  return {
    device_type,
    viewport_bucket,
    input_modality: coarse || (touches ?? 0) > 0 ? "touch" : "mouse_keyboard",
    touch_capable: (touches ?? 0) > 0,
  };
}

const COMMAND_PROP: Record<string, string> = {
  MOVE_FORWARD: "forward_count", MOVE_BACKWARD: "backward_count", TURN_LEFT: "turn_left_count",
  TURN_RIGHT: "turn_right_count", STAY: "stay_count",
  SHOOT: "shoot_count", SHIELD: "shield_count", BLAST: "blast_count",
  MINE: "mine_count", LASER: "laser_count",
  CARD_DOUBLE_FORWARD: "card_double_forward_count",
  CARD_U_TURN: "card_u_turn_count",
  CARD_SIDESTEP_LEFT: "card_sidestep_left_count",
  CARD_SIDESTEP_RIGHT: "card_sidestep_right_count",
  CARD_BACKSTEP: "card_backstep_count",
  CARD_FORWARD_3: "card_forward_3_count", CARD_MAGNET_PULL: "card_magnet_pull_count",
  CARD_WARP_ALPHA: "card_warp_alpha_count", CARD_WARP_BETA: "card_warp_beta_count", CARD_WARP_GAMMA: "card_warp_gamma_count",
  CARD_BACKWARD: "card_backward_count", CARD_SHOOT: "card_shoot_count",
  CARD_SHIELD: "card_shield_count", CARD_BLAST: "card_blast_count", CARD_MINE: "card_mine_count", CARD_LASER: "card_laser_count",
};
const COMMAND_LABEL: Record<string, string> = {
  MOVE_FORWARD: "forward", MOVE_BACKWARD: "backward", TURN_LEFT: "turn_left", TURN_RIGHT: "turn_right",
  STAY: "stay", SHOOT: "shoot", SHIELD: "shield", BLAST: "blast",
  MINE: "mine", LASER: "laser",
  CARD_DOUBLE_FORWARD: "card_double_forward", CARD_U_TURN: "card_u_turn",
  CARD_SIDESTEP_LEFT: "card_sidestep_left",
  CARD_SIDESTEP_RIGHT: "card_sidestep_right", CARD_BACKSTEP: "card_backstep",
  CARD_FORWARD_3: "card_forward_3", CARD_MAGNET_PULL: "card_magnet_pull",
  CARD_WARP_ALPHA: "card_warp_alpha", CARD_WARP_BETA: "card_warp_beta", CARD_WARP_GAMMA: "card_warp_gamma",
  CARD_BACKWARD: "card_backward", CARD_SHOOT: "card_shoot", CARD_SHIELD: "card_shield",
  CARD_BLAST: "card_blast", CARD_MINE: "card_mine", CARD_LASER: "card_laser",
};
/** Aggregate a locked program; exact sequence/board state never sent. */
export function programCompositionProps(
  commands: Array<{ type?: string } | string> | null | undefined,
  extra?: Props
): Props {
  const types = (commands ?? []).map((c) => typeof c === "string" ? c : c?.type ?? "");
  const props: Props = {
    command_count: types.length,
    forward_count: 0, backward_count: 0, turn_left_count: 0, turn_right_count: 0,
    stay_count: 0, shoot_count: 0, shield_count: 0, blast_count: 0,
    mine_count: 0, laser_count: 0, other_command_count: 0,
    card_double_forward_count: 0, card_u_turn_count: 0,
    card_sidestep_left_count: 0, card_sidestep_right_count: 0,
    card_backstep_count: 0, card_forward_3_count: 0, card_magnet_pull_count: 0,
    card_warp_alpha_count: 0, card_warp_beta_count: 0, card_warp_gamma_count: 0,
    card_backward_count: 0, card_shoot_count: 0, card_shield_count: 0,
    card_blast_count: 0, card_mine_count: 0, card_laser_count: 0,
  };
  for (const type of types) {
    const key = COMMAND_PROP[type];
    if (key) props[key] = Number(props[key]) + 1;
    else props.other_command_count = Number(props.other_command_count) + 1;
  }
  props.special_count = ["shoot_count","shield_count","blast_count","mine_count","laser_count"]
    .reduce((sum, key) => sum + Number(props[key]), 0);
  props.used_stay = Number(props.stay_count) > 0;
  props.used_special = Number(props.special_count) > 0;
  props.card_count = [
    "card_double_forward_count", "card_u_turn_count",
    "card_sidestep_left_count", "card_sidestep_right_count",
    "card_backstep_count", "card_forward_3_count", "card_magnet_pull_count",
    "card_warp_alpha_count", "card_warp_beta_count", "card_warp_gamma_count",
  ].reduce((sum, key) => sum + Number(props[key]), 0);
  props.used_card = Number(props.card_count) > 0;
  props.first_command = COMMAND_LABEL[types[0]] ?? "none";
  props.last_command = COMMAND_LABEL[types[types.length - 1]] ?? "none";
  return { ...props, ...(extra ?? {}) };
}

/**
 * Aggregate hazard/special outcomes from one turn's snapshots.
 * Counts only: never positions, robot ids, or mine locations, so
 * hidden mines cannot leak through analytics.
 */
export function hazardOutcomeProps(snapshots: any[] | null | undefined): Props {
  const props: Props = {
    bullet_hit_count: 0,
    bullet_push_count: 0,
    bullet_chain_push_count: 0,
    bullet_push_blocked_count: 0,
    mine_placed_count: 0,
    mine_explosion_count: 0,
    lightning_reroll_count: 0,
    lightning_shock_count: 0,
    spawner_spawn_count: 0,
  };
  for (const snap of snapshots ?? []) {
    const effect = snap?.effect;
    if (effect?.kind === "BULLET") {
      props.bullet_hit_count =
        Number(props.bullet_hit_count) + (effect.hitIds?.length ?? 0);
      if ((effect.pushedIds?.length ?? 0) > 0) {
        props.bullet_push_count = Number(props.bullet_push_count) + 1;
        if (effect.pushedIds.length > 1) {
          props.bullet_chain_push_count = Number(props.bullet_chain_push_count) + 1;
        }
      }
      if (effect.pushBlocked) {
        props.bullet_push_blocked_count = Number(props.bullet_push_blocked_count) + 1;
      }
    }
    if (effect?.kind === "MINE") {
      if (effect.mineAction === "placed" || /placed a (hidden )?mine/.test(snap.reason ?? "")) {
        props.mine_placed_count = Number(props.mine_placed_count) + 1;
      }
      if (
        effect.mineAction === "exploded" ||
        effect.mineAction === "blocked" ||
        /triggered a (hidden )?mine|shield blocked a (hidden )?mine/.test(snap.reason ?? "")
      ) {
        props.mine_explosion_count = Number(props.mine_explosion_count) + 1;
      }
    }
    if (effect?.kind === "LIGHTNING" || snap?.commandType === "LIGHTNING") {
      if (/rerolled/.test(snap.reason ?? "")) {
        props.lightning_reroll_count =
          Number(props.lightning_reroll_count) + (effect?.tiles?.length ?? 1);
      } else if (/shock/i.test(snap.reason ?? "")) {
        props.lightning_shock_count = Number(props.lightning_shock_count) + 1;
      }
    }
    if (snap?.commandType === "SPAWN" && snap.reason === "Spawned Coins") {
      props.spawner_spawn_count = Number(props.spawner_spawn_count) + 1;
    }
  }
  return props;
}

const onceKeys = new Set<string>();
/** Dedupe meaningful UI opens per page load; key is local only, never sent. */
export function trackOncePerPageLoad(key: string, event: AnalyticsEvent, props?: Props): void {
  if (onceKeys.has(key)) return;
  onceKeys.add(key);
  track(event, props);
}
export function trackSessionStarted(props?: Props): void {
  if (sessionStartedSent) return;
  try {
    if (sessionStorage.getItem("robits_analytics_session_started") === "1") {
      sessionStartedSent = true; return;
    }
  } catch {}
  // Only mark after consent/configured; track() itself is gated, and
  // marking pre-consent would suppress the post-grant session event.
  if (!analyticsConfigured() || getAnalyticsConsent() !== "granted") return;
  sessionStartedSent = true;
  try { sessionStorage.setItem("robits_analytics_session_started", "1"); } catch {}
  track("session_started", props);
}

/** Landing is its own funnel step; other routes are page_viewed. */
export function trackPageView(pathname: string): void {
  if (isPortalLocation()) return;
  captureAttribution();
  trackSessionStarted({ route: routeTemplateForPath(pathname) });
  const route = routeTemplateForPath(pathname);
  if (route === "/") track("landing_viewed", { route });
  else track("page_viewed", { route });
}

/**
 * Arcade completion detection for arcade_completed. Mirrors the
 * win rule BattleArena renders with (first robot at coinsToWin,
 * player checked first, so a tie counts as a player win) but lives
 * here as a pure function so GameArena can fire the event from a
 * deduped effect and the rule is unit-testable. Structural input
 * keeps analytics free of game-type imports. dedupeKey is a board
 * fingerprint for local dedupe only; it is never sent as a
 * property (it would fail the sanitizer's length rule anyway).
 */
export interface ArcadeCompletionInput {
  coinsToWin?: number;
  turnCount: number;
  playerRobot: { coins: number; position?: { x: number; y: number } };
  enemies: { coins: number; position?: { x: number; y: number } }[];
  coins?: { x: number; y: number }[];
}

export interface ArcadeCompletion {
  won: boolean;
  turns: number;
  bot_count: number;
  player_coins: number;
  winner_coins: number;
  dedupeKey: string;
}

export function arcadeCompletion(
  battle: ArcadeCompletionInput | null | undefined
): ArcadeCompletion | null {
  if (!battle?.playerRobot || !Array.isArray(battle.enemies)) return null;
  // 10 mirrors COINS_TO_WIN (src/game/constants.ts) for legacy
  // saved states that predate the field, as in BattleArena.
  const coinsToWin = battle.coinsToWin || 10;
  const robots = [battle.playerRobot, ...battle.enemies];
  const winner = robots.find((r) => r.coins >= coinsToWin);
  if (!winner) return null;
  const won = winner === battle.playerRobot;
  const fingerprint = [
    won ? "won" : "lost",
    battle.turnCount,
    robots.map((r) => `${r.coins}@${r.position?.x ?? "?"},${r.position?.y ?? "?"}`).join(";"),
    (battle.coins ?? []).map((c) => `${c.x},${c.y}`).join(";"),
  ].join("|");
  return {
    won,
    turns: battle.turnCount,
    bot_count: battle.enemies.length,
    player_coins: battle.playerRobot.coins,
    winner_coins: winner.coins,
    dedupeKey: fingerprint,
  };
}

// Local flag overrides for dev/testing: VITE_FLAGS="flag_a,flag_b"
// or localStorage robits_flags JSON {"flag_a": true}. These never
// leave the browser, so they work without consent.
function localFlags(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const f of String(env.VITE_FLAGS ?? "").split(",")) {
    if (f.trim()) out[f.trim()] = true;
  }
  try {
    Object.assign(out, JSON.parse(localStorage.getItem("robits_flags") ?? "{}"));
  } catch {}
  return out;
}

let cachedFlags: Record<string, boolean> | null = null;

export function isFlagEnabled(flag: string): boolean {
  if (isPortalLocation()) return false;
  try {
    const local = localFlags();
    if (flag in local) return !!local[flag];
    const distinctId = anonymousDistinctId();
    if (!distinctId) return false;
    if (cachedFlags && flag in cachedFlags) return !!cachedFlags[flag];
    if (!cachedFlags) {
      cachedFlags = {};
      fetch(`${posthogHost}/decide/?v=3`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: posthogKey, distinct_id: distinctId }),
      })
        .then((r) => r.json())
        .then((d) => { cachedFlags = d.featureFlags ?? {}; })
        .catch(() => {});
    }
    return false;
  } catch {
    return false;
  }
}

export const analyticsStatus = () => ({
  provider: providerName,
  configured: analyticsConfigured(),
  consent: getAnalyticsConsent(),
  privacySignalOptOut: privacySignalOptOut(),
  localFlags: localFlags(),
});
