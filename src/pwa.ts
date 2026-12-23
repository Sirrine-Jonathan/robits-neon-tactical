/**
 * PWA install state for the homepage install card.
 *
 * Three different questions, three different platform signals:
 *
 * 1. "Am I running as the installed app right now?" — the
 *    `display-mode` media query (standalone / minimal-ui /
 *    fullscreen / window-controls-overlay), plus iOS Safari's
 *    legacy `navigator.standalone`. When true the install card
 *    hides: the player is already in the PWA.
 * 2. "Can I offer the browser's install prompt?" — Chromium's
 *    `beforeinstallprompt`, captured as early as possible (an
 *    inline script in index.html stashes it before the bundle
 *    loads; initPwaInstallCapture adopts it and keeps listening).
 *    The event is single-use: after prompt() it is discarded.
 * 3. "Is the app already installed on this device?" — Chromium's
 *    `navigator.getInstalledRelatedApps()`, backed by the
 *    self-referencing `related_applications` entry in each
 *    environment manifest. Safari/Firefox cannot answer this from
 *    a browser tab, so detection stays "unsupported" there and the
 *    card keeps offering install steps instead of claiming the
 *    app is absent.
 *
 * There is deliberately no dismissal state: the homepage card is
 * the permanent install entry point whenever the player is not
 * already running the installed app.
 */

export type PwaDisplayMode =
  | "browser"
  | "standalone"
  | "minimal-ui"
  | "fullscreen"
  | "window-controls-overlay"
  | "unknown";

export type PwaPlatform = "ios" | "android" | "desktop" | "other";

export type PwaDetection = "unknown" | "installed" | "not-installed" | "unsupported";

export type PwaPromptOutcome = "accepted" | "dismissed" | "unavailable";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface RelatedApplication {
  id?: string;
  platform: string;
  url?: string;
  version?: string;
}

export interface PwaInstallSnapshot {
  displayMode: PwaDisplayMode;
  runningAsPwa: boolean;
  promptAvailable: boolean;
  detection: PwaDetection;
  installedDetected: boolean;
  /** True after appinstalled fires in this tab. */
  justInstalled: boolean;
  lastPromptOutcome: PwaPromptOutcome | null;
}

const INSTALLED_DISPLAY_MODES: PwaDisplayMode[] = [
  "standalone",
  "minimal-ui",
  "fullscreen",
  "window-controls-overlay",
];

interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<RelatedApplication[]>;
}

interface WindowLike {
  matchMedia?: (query: string) => {
    matches: boolean;
    addEventListener?: (type: "change", listener: () => void) => void;
    removeEventListener?: (type: "change", listener: () => void) => void;
  };
  navigator: NavigatorLike;
  addEventListener: (type: string, listener: (event: any) => void) => void;
  removeEventListener: (type: string, listener: (event: any) => void) => void;
  localStorage?: Pick<Storage, "removeItem">;
  __robitsPwaInstallEvents?: {
    prompt: BeforeInstallPromptEvent | null;
    installed: boolean;
  };
}

export function detectPwaPlatform(nav: NavigatorLike): PwaPlatform {
  const ua = nav.userAgent ?? "";
  // iPadOS Safari reports a Macintosh UA; touch points separate it
  // from a real Mac.
  const isIpadOs = nav.platform === "MacIntel" && (nav.maxTouchPoints ?? 0) > 1;
  if (/iphone|ipad|ipod/i.test(ua) || isIpadOs) return "ios";
  if (/android/i.test(ua)) return "android";
  if (/windows|macintosh|mac os x|linux|cros/i.test(ua)) return "desktop";
  return "other";
}

export function getPwaDisplayMode(win: WindowLike): PwaDisplayMode {
  // iOS home-screen apps historically report display-mode: browser,
  // so the legacy flag wins when present.
  if (win.navigator.standalone === true) return "standalone";
  if (typeof win.matchMedia !== "function") return "unknown";
  for (const mode of [...INSTALLED_DISPLAY_MODES, "browser" as const]) {
    try {
      if (win.matchMedia(`(display-mode: ${mode})`).matches) return mode;
    } catch {
      return "unknown";
    }
  }
  return "unknown";
}

export function isRunningAsPwa(win: WindowLike): boolean {
  return INSTALLED_DISPLAY_MODES.includes(getPwaDisplayMode(win));
}

/** A related_applications hit for our own web app, not a store app. */
export function hasInstalledWebApp(apps: RelatedApplication[] | null | undefined): boolean {
  return !!apps?.some((app) => app.platform === "webapp");
}

const initialSnapshot = (): PwaInstallSnapshot => ({
  displayMode: "unknown",
  runningAsPwa: false,
  promptAvailable: false,
  detection: "unknown",
  installedDetected: false,
  justInstalled: false,
  lastPromptOutcome: null,
});

let snapshot: PwaInstallSnapshot = initialSnapshot();
let deferredPrompt: BeforeInstallPromptEvent | null = null;
let initializedFor: WindowLike | null = null;
let lastDetectionCheckAt = 0;
const listeners = new Set<() => void>();

function update(patch: Partial<PwaInstallSnapshot>): void {
  const next = { ...snapshot, ...patch };
  if (Object.keys(patch).every((key) => (snapshot as any)[key] === (next as any)[key])) {
    return;
  }
  snapshot = next;
  for (const listener of [...listeners]) listener();
}

export function subscribePwaInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPwaInstallSnapshot(): PwaInstallSnapshot {
  return snapshot;
}

/**
 * Ask the platform whether this environment's PWA is installed.
 * Safe to call repeatedly; unsupported browsers and failures leave
 * detection as "unsupported"/"unknown" rather than guessing.
 */
export async function refreshInstalledDetection(
  win: WindowLike = window as unknown as WindowLike,
  force = false
): Promise<PwaDetection> {
  if (isRunningAsPwa(win)) {
    update({ detection: "installed", installedDetected: true });
    return "installed";
  }
  const getInstalledRelatedApps = win.navigator.getInstalledRelatedApps;
  if (typeof getInstalledRelatedApps !== "function") {
    update({ detection: "unsupported" });
    return "unsupported";
  }
  const now = Date.now();
  if (!force && now - lastDetectionCheckAt < 30_000 && snapshot.detection !== "unknown") {
    return snapshot.detection;
  }
  lastDetectionCheckAt = now;
  try {
    const apps = await getInstalledRelatedApps.call(win.navigator);
    const installed = hasInstalledWebApp(apps);
    // A live install prompt is stronger evidence than a stale
    // related-apps answer (e.g. the app was just uninstalled).
    if (installed && !deferredPrompt) {
      update({ detection: "installed", installedDetected: true });
      return "installed";
    }
    update({ detection: "not-installed", installedDetected: false });
    return "not-installed";
  } catch {
    // Not top-level, not secure, or the browser refused: keep the
    // install offer rather than claiming anything about the device.
    update({ detection: "unsupported" });
    return "unsupported";
  }
}

/**
 * Start capturing install signals. Call once, as early as possible
 * (main.tsx, before first render). Idempotent per window.
 */
export function initPwaInstallCapture(
  win: WindowLike = window as unknown as WindowLike
): void {
  if (initializedFor === win) return;
  initializedFor = win;

  // The old dismissible banner stored a 7-day snooze. The homepage
  // card is permanent, so the snooze is cleared and never read.
  try {
    win.localStorage?.removeItem("pwa_install_dismissed_until");
  } catch {
    // Storage unavailable; nothing to clear.
  }

  const syncDisplayMode = () => {
    const displayMode = getPwaDisplayMode(win);
    update({
      displayMode,
      runningAsPwa: INSTALLED_DISPLAY_MODES.includes(displayMode),
    });
  };
  syncDisplayMode();

  const adoptPrompt = (event: BeforeInstallPromptEvent) => {
    deferredPrompt = event;
    update({
      promptAvailable: true,
      // Chromium only offers the prompt when the app is not
      // installed, so this overrides an earlier detection.
      detection: "not-installed",
      installedDetected: false,
      justInstalled: false,
    });
  };

  // Adopt anything the inline head script captured before the
  // bundle loaded.
  const early = win.__robitsPwaInstallEvents;
  if (early?.prompt) adoptPrompt(early.prompt);
  if (early?.installed) {
    update({ detection: "installed", installedDetected: true, justInstalled: true });
  }

  win.addEventListener("beforeinstallprompt", (event: BeforeInstallPromptEvent) => {
    event.preventDefault();
    adoptPrompt(event);
  });
  win.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    update({
      promptAvailable: false,
      detection: "installed",
      installedDetected: true,
      justInstalled: true,
    });
  });

  if (typeof win.matchMedia === "function") {
    for (const mode of [...INSTALLED_DISPLAY_MODES, "browser" as const]) {
      try {
        win
          .matchMedia(`(display-mode: ${mode})`)
          .addEventListener?.("change", () => {
            syncDisplayMode();
            void refreshInstalledDetection(win, true);
          });
      } catch {
        // matchMedia exists but rejected the query; the initial
        // sync above already recorded what we know.
      }
    }
  }

  // Installing from another tab or the browser menu should flip
  // the card to "Open" when the player comes back.
  win.addEventListener("focus", () => {
    syncDisplayMode();
    void refreshInstalledDetection(win);
  });

  void refreshInstalledDetection(win, true);
}

/**
 * Show the browser install prompt from a user gesture. The captured
 * event is single-use and is discarded whatever the outcome; the
 * card then falls back to manual install steps.
 */
export async function promptPwaInstall(): Promise<PwaPromptOutcome> {
  const event = deferredPrompt;
  if (!event) {
    update({ lastPromptOutcome: "unavailable" });
    return "unavailable";
  }
  deferredPrompt = null;
  update({ promptAvailable: false });
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    update({
      lastPromptOutcome: outcome,
      ...(outcome === "accepted"
        ? { detection: "installed" as const, installedDetected: true }
        : {}),
    });
    return outcome;
  } catch {
    update({ lastPromptOutcome: "unavailable" });
    return "unavailable";
  }
}

/** Test-only reset so each spec starts from a clean store. */
export function __resetPwaInstallStoreForTests(): void {
  snapshot = initialSnapshot();
  deferredPrompt = null;
  initializedFor = null;
  lastDetectionCheckAt = 0;
  listeners.clear();
}
