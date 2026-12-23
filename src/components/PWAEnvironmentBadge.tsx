import React from "react";
import type { PwaIdentity } from "../pwaIdentity";

const BADGE_STYLES: Record<string, React.CSSProperties> = {
  dev: { backgroundColor: "#fbbf24", color: "#111827" },
  preview: { backgroundColor: "#e879f9", color: "#2e1065" },
  local: { backgroundColor: "#4ade80", color: "#052e16" },
};

/**
 * Visible environment label for non-production installs. The same
 * word is baked into the app icon; this badge makes the environment
 * explicit in the page as well. Production renders nothing.
 */
const PWAEnvironmentBadge: React.FC<{ identity: PwaIdentity }> = ({ identity }) => {
  if (!identity.badgeLabel) return null;
  return (
    <span
      data-testid="pwa-environment-badge"
      className="inline-flex min-h-6 items-center rounded-full px-2.5 py-0.5 text-xs font-black uppercase tracking-widest"
      style={BADGE_STYLES[identity.environment]}
    >
      {identity.badgeLabel}
      <span className="sr-only"> environment, not production</span>
    </span>
  );
};

export default PWAEnvironmentBadge;
