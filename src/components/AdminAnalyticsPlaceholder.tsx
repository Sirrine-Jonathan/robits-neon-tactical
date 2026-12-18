import React from "react";
import { analyticsStatus } from "../analytics";

/**
 * Admin placeholder for event tracking + feature flags.
 * Shows provider configuration state; real dashboards live in the
 * provider (recommended PostHog). See docs/ANALYTICS_FLAGS.md.
 * Wire into the admin view when convenient; no data is collected
 * until env vars opt in.
 */
export const AdminAnalyticsPlaceholder: React.FC = () => {
  const status = analyticsStatus();
  return (
    <section aria-label="Analytics and feature flags" className="rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-2">
      <h3 className="text-sm font-black uppercase tracking-widest text-slate-300">Analytics &amp; Flags</h3>
      <p className="text-xs text-slate-400">
        Provider: <strong>{status.provider}</strong> ({status.configured ? "configured" : "not configured, no events sent"}).
        This browser's consent: <strong>{status.consent}</strong>
        {status.privacySignalOptOut ? " (Do Not Track / GPC signal present)" : ""}.
        Events are consent-gated; see docs/ANALYTICS_FLAGS.md for the funnel taxonomy.
        Local flag overrides: {Object.keys(status.localFlags).length ? Object.keys(status.localFlags).join(", ") : "none"}.
      </p>
      <p className="text-xs text-slate-500">
        Recommendation: PostHog free tier for events + flags + experiments. Setup steps in docs/ANALYTICS_FLAGS.md.
        No autocapture, no session replay, no PII properties.
      </p>
    </section>
  );
};
