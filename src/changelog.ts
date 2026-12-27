/**
 * Player-facing changelog ("What's new") - shared by the client,
 * Netlify functions, and tests. CHANGELOG.md mirrors these entries
 * for humans reading the repo; this file is the source the app
 * actually renders and compares against.
 *
 * How a release works:
 * 1. Add a new entry at the TOP of CHANGELOG_ENTRIES with
 *    `version` = previous version + 1 and the release date.
 *    Mirror it in CHANGELOG.md.
 * 2. Ship it in a dev -> main release. Nothing shows on dev or
 *    deploy previews (accounts and the database are shared across
 *    environments, so a dev dismissal must never consume the
 *    production announcement).
 * 3. On production, a signed-in player whose
 *    users.last_seen_changelog_version is below the newest entry
 *    sees the modal once - queued, never interrupting an active
 *    game - and dismissing it marks that version seen. A
 *    signed-out visitor gets the same once-per-version modal,
 *    with the seen version kept in localStorage on that device
 *    (CHANGELOG_SEEN_STORAGE_KEY) instead of the database; see
 *    docs/DEV_PROCESS.md for why localStorage, not a cookie.
 * 4. New accounts are stamped with the current version at
 *    creation (auth-sync), so they never see announcements for
 *    releases that predate their account. Existing accounts from
 *    before this feature have NULL and see only the newest entry,
 *    not the whole history.
 *
 * Dev preview: set VITE_CHANGELOG_PREVIEW=true on the dev/preview
 * Netlify context only (never production), or visit any page with
 * ?changelogPreview=1 (sticky for the tab session;
 * ?changelogPreview=0 clears it). Preview shows the modal even
 * when the current version was already seen, and dismissing a
 * preview never marks anything seen.
 */

export interface ChangelogEntry {
  /** Monotonic integer; bump by 1 per main release announcement. */
  version: number;
  /** Release date, YYYY-MM-DD. */
  date: string;
  title: string;
  changes: string[];
}

/** Newest first. */
export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: 4,
    date: "2026-12-26",
    title: "Floating registers, circle buttons, and new cards",
    changes: [
      "A new board layout: your program registers float at the top, the whole grid fills the screen, and Menu, Players, Program, and Cards are circle buttons at the bottom. Panels open as lower sheets, Players shows your position badge, and tapping a player centers them.",
      "Cards now take a register slot when played, the Cards button shows a New badge for fresh cards, and the host can enable or disable each card type at setup. Coins to win caps at 18.",
      "Constant moves are now Left, Forward, Right, and Stay. Backward, Shoot, Shield, Blast, Mine, and Laser are cards you play from your hand. Magnet Pull collects every coin next to you.",
      "Conveyors now carry riders after each register (landing on another belt waits for the next register, and turning belts never rotate your facing). Belts scroll only while carrying, and riders glide along.",
      "The tutorial is rewritten in short beats, and the final moves always replay before a winner is declared.",
      "Coin gains and losses animate over your robit, Magnet Pull coins fly in, system shocks stay hidden while you program turn 1, and bots weigh hazards and likely opponent moves more carefully.",
      "New Verdant and Verdant Light themes join the theme picker, and you can switch any of the 8 themes from the in-game Menu (saved on this device, applies immediately), lightning rerolls after lock-in, and magnets, shocks, and previous moves are clearer during playback.",
    ],
  },
  {
    version: 3,
    date: "2026-12-23",
    title: "Challenge links and a clearer board",
    changes: [
      "Finished a match you are proud of? Turn it into a challenge link and send it to a friend. They play the same setup and try to beat your score.",
      "The whole board now fits the screen on desktop, with the game title in the sidebar where it belongs.",
      "Warp tiles show a corner indicator, and oil slicks are easier to spot in every theme.",
      "This What's new window: after each update you will see what changed, once. Past changes stay one tap away in the footer.",
    ],
  },
  {
    version: 2,
    date: "2026-12-22",
    title: "Player tags and steadier lobbies",
    changes: [
      "BOT and HOST tags now sit beside player names, so it is always clear who is who in a match.",
      "The match room names the real host, and long callsigns no longer squeeze the tags off screen.",
      "Analytics consent is clearer in Settings, including when your browser asks sites not to track you.",
    ],
  },
  {
    version: 1,
    date: "2026-12-20",
    title: "Multiplayer matches with labeled bots",
    changes: [
      "Multiplayer is live: create or join a match from the lobby.",
      "Labeled bots create and join matches so there is always a game to play, and Add Bot fills empty seats in your own match.",
    ],
  },
];

export const CURRENT_CHANGELOG_VERSION = CHANGELOG_ENTRIES[0].version;

/**
 * Entries a player has not seen yet, newest first. NULL/invalid
 * (account predates the feature) means only the newest entry —
 * first rollout must not dump the whole history on anyone.
 */
export function unseenChangelogEntries(
  lastSeenVersion: number | null | undefined
): ChangelogEntry[] {
  if (
    typeof lastSeenVersion !== "number" ||
    !Number.isFinite(lastSeenVersion) ||
    lastSeenVersion < 0
  ) {
    return [CHANGELOG_ENTRIES[0]];
  }
  return CHANGELOG_ENTRIES.filter((entry) => entry.version > lastSeenVersion);
}

/** Hosts that serve the production (main) deploy. */
const PRODUCTION_HOSTS = new Set([
  "robits.fun",
  "www.robits.fun",
  "robits.netlify.app",
]);

export function isProductionHost(hostname: string | null | undefined): boolean {
  return PRODUCTION_HOSTS.has((hostname ?? "").trim().toLowerCase());
}

/** Game views where the modal must queue instead of interrupting. */
export function isActiveGamePath(pathname: string): boolean {
  return pathname === "/arcade" || pathname.startsWith("/game/");
}

/**
 * Paths where the modal queues rather than interrupting: active
 * games first, plus the flows a player lands in mid-task (auth,
 * unlock checkout return, challenge accept). It shows as soon as
 * they reach the lobby or another ordinary page.
 */
export function isChangelogDeferredPath(pathname: string): boolean {
  return (
    isActiveGamePath(pathname) ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/unlock" ||
    pathname.startsWith("/challenge/")
  );
}

const truthy = (value: unknown): boolean =>
  value === true || value === "true" || value === "1";

/**
 * Preview flag from build-time env (VITE_CHANGELOG_PREVIEW, set on
 * dev/preview contexts only) or the ?changelogPreview=1 query.
 * Returns null when the query says nothing, so the caller can
 * fall back to its sticky session value.
 */
export function changelogPreviewFromSearch(
  search: string | null | undefined
): boolean | null {
  if (!search) return null;
  const value = new URLSearchParams(search).get("changelogPreview");
  if (value === null) return null;
  return truthy(value);
}

export function isChangelogPreviewEnabled(input: {
  envFlag?: unknown;
  search?: string | null;
  sessionFlag?: boolean;
}): boolean {
  const fromSearch = changelogPreviewFromSearch(input.search);
  if (fromSearch !== null) return fromSearch;
  return truthy(input.envFlag) || input.sessionFlag === true;
}

/**
 * localStorage key holding the newest changelog version a
 * signed-out visitor dismissed on this device/browser. Per
 * device by design: it needs no account and no server write,
 * and it is origin-scoped, so a dev/preview origin can never
 * consume the production announcement (the gate also only
 * records on production hosts). Signed-in players keep using
 * users.last_seen_changelog_version, which follows the account
 * across devices. A cookie would add nothing here: the value
 * never needs to reach the server, and sending it on every
 * request would only widen its footprint.
 */
export const CHANGELOG_SEEN_STORAGE_KEY =
  "robits_last_seen_changelog_version";

/**
 * Parse a stored signed-out seen version. Absent or unusable
 * values are null, which unseenChangelogEntries treats as
 * "show only the newest entry" - a first visit (or cleared
 * storage) sees the current announcement once, not history.
 */
export function parseStoredChangelogVersion(
  raw: string | null | undefined
): number | null {
  if (raw === null || raw === undefined || raw.trim() === "") return null;
  const version = Number(raw);
  if (!Number.isInteger(version) || version < 0) return null;
  return version;
}

export type ChangelogGateAction = "show" | "queue" | "hide";

export interface ChangelogGateDecision {
  action: ChangelogGateAction;
  /** Entries to render when action is "show" (or once unqueued). */
  entries: ChangelogEntry[];
  /**
   * True only on production: dismissing records the version in
   * the database. Preview dismissals never mark seen, because
   * accounts are shared and the production announcement must
   * still appear after the main release.
   */
  markSeenOnDismiss: boolean;
  /**
   * True only for a signed-out visitor on production (never in
   * preview): dismissing records the shown version in
   * localStorage under CHANGELOG_SEEN_STORAGE_KEY.
   */
  markLocalSeenOnDismiss: boolean;
  preview: boolean;
}

/**
 * Single decision point for the automatic modal:
 * - signed in, production, unseen version (database): show once,
 *   dismissal marks seen server-side;
 * - signed out, production, unseen version (localStorage on
 *   this device): show once per version, dismissal records the
 *   version in localStorage; no stored version means only the
 *   newest entry, like a pre-feature account;
 * - dev/preview/local without the preview flag: never, the
 *   announcement belongs to the main release;
 * - already seen the current version: never, unless previewing;
 * - preview (?changelogPreview=1): shows even when seen, signed
 *   in or out, and dismissal records nothing anywhere;
 * - queued, never interrupting, on game/auth/unlock/challenge
 *   paths (isChangelogDeferredPath) for signed-in and signed-out
 *   alike, until an ordinary page.
 */
export function changelogGate(input: {
  isAuthenticated: boolean;
  lastSeenVersion: number | null | undefined;
  /** Signed-out seen version from localStorage; ignored signed in. */
  signedOutLastSeenVersion?: number | null | undefined;
  hostname: string | null | undefined;
  pathname: string;
  preview?: boolean;
}): ChangelogGateDecision {
  const preview = input.preview === true;
  const production = isProductionHost(input.hostname);
  const hide: ChangelogGateDecision = {
    action: "hide",
    entries: [],
    markSeenOnDismiss: false,
    markLocalSeenOnDismiss: false,
    preview,
  };
  if (!production && !preview) return hide;

  let entries = unseenChangelogEntries(
    input.isAuthenticated
      ? input.lastSeenVersion
      : input.signedOutLastSeenVersion
  );
  if (entries.length === 0) {
    if (!preview) return hide;
    entries = [CHANGELOG_ENTRIES[0]];
  }

  return {
    action: isChangelogDeferredPath(input.pathname) ? "queue" : "show",
    entries,
    markSeenOnDismiss: production && !preview && input.isAuthenticated,
    markLocalSeenOnDismiss:
      production && !preview && !input.isAuthenticated,
    preview,
  };
}

/**
 * Version the server may record for a dismissal: the version the
 * player actually saw, clamped to what is deployed. A stale tab
 * dismissing after a newer release must not skip the newer
 * announcement, and a forged future version records nothing
 * beyond current. Returns null for unusable input.
 */
export function clampChangelogVersionToMark(
  requested: unknown,
  currentVersion: number = CURRENT_CHANGELOG_VERSION
): number | null {
  const version =
    typeof requested === "number" ? requested : Number(requested);
  if (!Number.isInteger(version) || version < 1) return null;
  return Math.min(version, currentVersion);
}
