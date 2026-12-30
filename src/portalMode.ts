// Portal guest mode: a presentation variant for embedding the
// guest arcade in game portals (CrazyGames, Coolmath, itch.io).
// Entry is /play or ?portal=1 on /arcade. In portal mode there
// is no account, purchase, external-link, consent, or changelog
// chrome: one click lands in a guest match vs labeled bots, and
// analytics are suppressed (the portal provides its own metrics).

export function isPortalMode(pathname: string, search: string): boolean {
  if (pathname === "/play") return true;
  if (pathname !== "/arcade") return false;
  return new URLSearchParams(search).get("portal") === "1";
}

/** Portal check for startup initializers that run outside React
 * Router (auth sync, analytics, GTM, ads, WebMCP, service worker).
 * Portal embeds must not sync an existing login or load tracking
 * or ad code at all; hiding the UI is not enough. */
export function isPortalLocation(
  location: { pathname: string; search: string } | undefined =
    typeof window !== "undefined" ? window.location : undefined
): boolean {
  return !!location && isPortalMode(location.pathname, location.search);
}

// Storage that never throws. Portal iframes may partition or
// block third-party localStorage; guest state then falls back
// to in-memory for the session instead of crashing first play.
const memoryFallback = new Map<string, string>();
let storageBlocked = false;

export const safeStorage = {
  getItem(key: string): string | null {
    if (storageBlocked) return memoryFallback.get(key) ?? null;
    try {
      return localStorage.getItem(key);
    } catch {
      storageBlocked = true;
      return memoryFallback.get(key) ?? null;
    }
  },
  setItem(key: string, value: string): void {
    if (storageBlocked) {
      memoryFallback.set(key, value);
      return;
    }
    try {
      localStorage.setItem(key, value);
    } catch {
      storageBlocked = true;
      memoryFallback.set(key, value);
    }
  },
  removeItem(key: string): void {
    memoryFallback.delete(key);
    if (storageBlocked) return;
    try {
      localStorage.removeItem(key);
    } catch {
      storageBlocked = true;
    }
  },
};
