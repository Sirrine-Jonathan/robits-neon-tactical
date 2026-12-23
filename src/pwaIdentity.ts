import {
  analyticsEnvironmentForHost,
  type AnalyticsEnvironment,
} from "./analyticsEnvironment";

/**
 * The identity an installed Robits app carries on the home screen /
 * desktop. Production keeps the plain Robits name and icon. Every
 * non-production environment gets a distinct app name, manifest, and
 * badged icon so a dev/preview/local install can never be mistaken
 * for production.
 */
export type PwaEnvironment = "production" | "dev" | "preview" | "local";

export interface PwaIdentity {
  environment: PwaEnvironment;
  /** Human label used in the install card, e.g. "Dev". */
  label: string;
  /** Badge text baked into the icon; null for production. */
  badgeLabel: string | null;
  appName: string;
  shortName: string;
  manifestHref: string;
  icon192: string;
  icon512: string;
  appleTouchIcon: string;
  favicon: string;
  /** Manifest start_url for this environment. */
  startUrl: string;
  /** Link used by the "Open installed app" CTA. */
  openUrl: string;
  themeColor: string;
  backgroundColor: string;
}

export const PWA_IDENTITIES: Record<PwaEnvironment, PwaIdentity> = {
  production: {
    environment: "production",
    label: "Production",
    badgeLabel: null,
    appName: "Robits",
    shortName: "Robits",
    manifestHref: "/manifest.json",
    icon192: "/manifest-icon-192.maskable.png",
    icon512: "/manifest-icon-512.maskable.png",
    appleTouchIcon: "/apple-icon-180.png",
    favicon: "/favicon-196.png",
    startUrl: "/?source=pwa",
    openUrl: "/?source=pwa-open",
    themeColor: "#06b6d4",
    backgroundColor: "#020617",
  },
  dev: {
    environment: "dev",
    label: "Dev",
    badgeLabel: "DEV",
    appName: "Robits Dev",
    shortName: "Robits Dev",
    manifestHref: "/manifest-dev.json",
    icon192: "/manifest-icon-192-dev.png",
    icon512: "/manifest-icon-512-dev.png",
    appleTouchIcon: "/apple-icon-180-dev.png",
    favicon: "/favicon-196-dev.png",
    startUrl: "/?source=pwa-dev",
    openUrl: "/?source=pwa-dev-open",
    themeColor: "#f59e0b",
    backgroundColor: "#1c1005",
  },
  preview: {
    environment: "preview",
    label: "Preview",
    badgeLabel: "PREVIEW",
    appName: "Robits Preview",
    shortName: "Robits Preview",
    manifestHref: "/manifest-preview.json",
    icon192: "/manifest-icon-192-preview.png",
    icon512: "/manifest-icon-512-preview.png",
    appleTouchIcon: "/apple-icon-180-preview.png",
    favicon: "/favicon-196-preview.png",
    startUrl: "/?source=pwa-preview",
    openUrl: "/?source=pwa-preview-open",
    themeColor: "#d946ef",
    backgroundColor: "#1e0a24",
  },
  local: {
    environment: "local",
    label: "Local",
    badgeLabel: "LOCAL",
    appName: "Robits Local",
    shortName: "Robits Local",
    manifestHref: "/manifest-local.json",
    icon192: "/manifest-icon-192-local.png",
    icon512: "/manifest-icon-512-local.png",
    appleTouchIcon: "/apple-icon-180-local.png",
    favicon: "/favicon-196-local.png",
    startUrl: "/?source=pwa-local",
    openUrl: "/?source=pwa-local-open",
    themeColor: "#22c55e",
    backgroundColor: "#04150a",
  },
};

export function isPwaEnvironment(value: unknown): value is PwaEnvironment {
  return (
    value === "production" ||
    value === "dev" ||
    value === "preview" ||
    value === "local"
  );
}

/**
 * Runtime identity from the hostname the player is actually on.
 * Unknown hosts are treated as preview: an unrecognized deployment
 * must never present itself as production Robits.
 */
export function pwaIdentityForHost(hostname?: string | null): PwaIdentity {
  const environment: AnalyticsEnvironment = analyticsEnvironmentForHost(hostname);
  return PWA_IDENTITIES[environment === "other" ? "preview" : environment];
}

export interface PwaBuildContext {
  /** Netlify CONTEXT: production | deploy-preview | branch-deploy | dev. */
  context?: string | null;
  /** Netlify BRANCH for the build. */
  branch?: string | null;
  /** Explicit override, e.g. VITE_PWA_ENVIRONMENT. */
  override?: string | null;
}

/**
 * Build-time identity for the manifest/icon links baked into
 * index.html. Netlify builds each context separately, so the dev
 * branch deploy ships the dev manifest while production ships the
 * production manifest. A build with no Netlify context (local dev,
 * regression preview, a manual build) is local, never production:
 * only an explicit production context may claim the plain identity.
 */
export function pwaIdentityForBuild({
  context,
  branch,
  override,
}: PwaBuildContext): PwaIdentity {
  if (isPwaEnvironment(override)) return PWA_IDENTITIES[override];
  if (context === "production") return PWA_IDENTITIES.production;
  if (context === "branch-deploy" && branch === "dev") {
    return PWA_IDENTITIES.dev;
  }
  if (context === "deploy-preview" || context === "branch-deploy") {
    return PWA_IDENTITIES.preview;
  }
  return PWA_IDENTITIES.local;
}
