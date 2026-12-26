import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { parseTutorialStep } from "./TutorialOverlay";
import {
  CONSENT_CHANGE_EVENT,
  analyticsConfigured,
  getAnalyticsConsent,
  privacySignalOptOut,
  setAnalyticsConsent,
} from "../analytics";

/**
 * Consent banner + profile settings toggle for product analytics.
 * Renders nothing until analytics env vars opt in, so production is
 * unchanged until Jonathan configures PostHog in Netlify. Declining
 * is as easy as accepting, and either choice can be changed later
 * in Profile > Settings > Privacy.
 */
export const AnalyticsConsentBanner: React.FC = () => {
  const location = useLocation();
  // Suppress during the tutorial: the banner floats above the
  // circle bar, which is exactly where the tutorial bar and its
  // NEXT button sit, so a fresh profile could not advance. Consent
  // stays unknown, so the banner shows on the next non-tutorial
  // page instead.
  const inTutorial = parseTutorialStep(location.search) !== null;
  // Suppress inside a game entirely: the banner floated above the
  // circle bar but covered the Program palette and Cards sheet
  // (including TRADE IN) for fresh guests. Consent stays unknown,
  // so it shows on the next non-game page instead.
  const inGame =
    location.pathname === "/arcade" || location.pathname.startsWith("/game/");
  const [visible, setVisible] = useState(
    () => analyticsConfigured() && getAnalyticsConsent() === "unknown"
  );

  useEffect(() => {
    const sync = () =>
      setVisible(analyticsConfigured() && getAnalyticsConsent() === "unknown");
    window.addEventListener(CONSENT_CHANGE_EVENT, sync);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, sync);
  }, []);

  const show = visible && !inTutorial && !inGame;
  // Reserve scroll room so the fixed banner never permanently
  // covers page content (e.g. the install card on home): with
  // bottom padding, everything can scroll clear of it.
  useEffect(() => {
    if (!show) return;
    const previous = document.body.style.paddingBottom;
    document.body.style.paddingBottom = "calc(11rem + env(safe-area-inset-bottom))";
    return () => { document.body.style.paddingBottom = previous; };
  }, [show]);

  if (!show) return null;

  const choose = (granted: boolean) => {
    setAnalyticsConsent(granted, "banner");
    setVisible(false);
  };

  return (
    <div
      role="region"
      aria-label="Analytics consent"
      data-testid="analytics-consent-banner"
      // Non-game pages only (suppressed in game above); body
      // padding reserves scroll room beneath it.
      className="fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-[10000] rounded-xl border border-cyan-500/40 bg-slate-900/95 shadow-2xl backdrop-blur text-slate-200 pt-4 safe-area-banner"
    >
      <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center gap-3">
        <p className="text-sm flex-1">
          Help improve Robits? Anonymous usage stats (screens visited,
          games played, unlocks, and how you found us, like a campaign
          link or referring site) with no name, email, or session
          recording. Change your mind anytime in Profile settings.
        </p>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={() => choose(false)}
            className="min-h-[44px] px-4 rounded border border-slate-600 font-bold text-sm hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400"
          >
            No thanks
          </button>
          <button
            type="button"
            onClick={() => choose(true)}
            className="min-h-[44px] px-4 rounded bg-cyan-500 text-slate-950 font-black text-sm hover:bg-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-300"
          >
            Allow stats
          </button>
        </div>
      </div>
    </div>
  );
};

export const AnalyticsSettings: React.FC = () => {
  const [consent, setConsent] = useState(getAnalyticsConsent);

  useEffect(() => {
    const sync = () => setConsent(getAnalyticsConsent());
    window.addEventListener(CONSENT_CHANGE_EVENT, sync);
    return () => window.removeEventListener(CONSENT_CHANGE_EVENT, sync);
  }, []);

  if (!analyticsConfigured()) return null;

  const privacySignal = privacySignalOptOut();
  const status =
    consent === "granted"
      ? "Sharing is on because you allowed it on this device."
      : privacySignal
        ? "Sharing is off because your browser sends Do Not Track or Global Privacy Control."
        : consent === "denied"
          ? "Sharing is off on this device."
          : "Sharing is off until you allow it on this device.";

  return (
    <section
      aria-labelledby="privacy-settings-heading"
      className="bg-slate-900/50 border border-slate-800 p-4 rounded-xl space-y-3"
    >
      <h2
        id="privacy-settings-heading"
        className="text-sm font-black text-slate-300 uppercase tracking-widest"
      >
        Privacy
      </h2>
      <label className="flex items-center justify-between gap-3 cursor-pointer">
        <span className="text-sm text-slate-300">
          Share anonymous usage stats
          <span className="block text-xs text-slate-400">
            Screens, game milestones, and how you found us only. No
            name, email, or session recording. Turning this off deletes
            the anonymous id and saved source on this device.
          </span>
          <span className="block text-xs font-bold text-slate-400" role="status">
            {status}
          </span>
        </span>
        <input
          type="checkbox"
          aria-label="Share anonymous usage stats"
          className="h-5 w-5 shrink-0 accent-cyan-500"
          checked={consent === "granted"}
          disabled={privacySignal}
          onChange={(e) => setAnalyticsConsent(e.target.checked, "settings")}
        />
      </label>
    </section>
  );
};
