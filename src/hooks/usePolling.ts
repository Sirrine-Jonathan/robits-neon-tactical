import { useEffect, useRef } from "react";

/**
 * Polling cadences for realtime-ish UI updates.
 * Kept in one place so we don't hammer the Netlify functions:
 * lobby/notifications are cheap list endpoints, the match room is
 * where players are actively waiting on each other.
 */
export const POLL_INTERVALS = {
  lobby: 5000,
  notifications: 5000,
  matchRoom: 3000,
  activeGame: 5000,
} as const;

/**
 * Runs `callback` every `intervalMs` while enabled.
 *
 * - Pauses while the tab is hidden (no point polling a background tab,
 *   and it keeps function invocations down).
 * - Refetches immediately when the tab becomes visible again or the
 *   window regains focus, so returning users see fresh state at once
 *   instead of waiting out the interval.
 * - Always calls the latest callback (no stale closures) and cleans
 *   up its interval/listeners on unmount or when disabled.
 *
 * The callback is NOT run on mount; callers do their initial fetch
 * themselves so they can show loading state for it.
 */
export function usePolling(
  callback: () => void | Promise<void>,
  intervalMs: number,
  enabled: boolean = true
) {
  const callbackRef = useRef(callback);
  callbackRef.current = callback;
  const lastRunRef = useRef(0);

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return;

    const run = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      lastRunRef.current = Date.now();
      void callbackRef.current();
    };

    const runIfStale = () => {
      // Focus + visibilitychange often fire together; don't double-fetch.
      if (Date.now() - lastRunRef.current < 1000) return;
      run();
    };

    const interval = setInterval(run, intervalMs);
    const onVisibilityChange = () => {
      if (!document.hidden) runIfStale();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", runIfStale);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", runIfStale);
    };
  }, [intervalMs, enabled]);
}
