/**
 * Privacy-safe host/environment labels for analytics events.
 *
 * Only the hostname is ever sent: never a full URL, path, query,
 * port, or referrer. The environment is derived deterministically
 * from that hostname so production, dev, preview, and local events
 * can be split in PostHog without trusting a call site to label
 * itself (call-site host/environment props are overridden).
 */

export type AnalyticsEnvironment =
  | "production"
  | "dev"
  | "preview"
  | "local"
  | "other";

export interface AnalyticsHostEnvironmentProps {
  host: string;
  environment: AnalyticsEnvironment;
}

const HOSTNAME_RE =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;

/** Lowercase hostname only; anything malformed becomes "unknown". */
export function normalizeAnalyticsHost(hostname?: string | null): string {
  if (!hostname) return "unknown";
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (host === "::1" || host === "[::1]") return "::1";
  return HOSTNAME_RE.test(host) ? host : "unknown";
}

export function analyticsEnvironmentForHost(
  hostname?: string | null
): AnalyticsEnvironment {
  const host = normalizeAnalyticsHost(hostname);
  if (host === "robits.fun" || host === "www.robits.fun") {
    return "production";
  }
  if (host === "dev--robits.netlify.app") return "dev";
  // Deploy previews (deploy-preview-123--robits...) and branch
  // deploys (feature-x--robits...) are both preview traffic.
  if (host.endsWith("--robits.netlify.app")) return "preview";
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "127.0.0.1" ||
    host === "::1"
  ) {
    return "local";
  }
  return "other";
}

export function analyticsHostEnvironmentProps(
  hostname?: string | null
): AnalyticsHostEnvironmentProps {
  const host = normalizeAnalyticsHost(hostname);
  return { host, environment: analyticsEnvironmentForHost(host) };
}

/**
 * Server-side variant: derive the labels from a configured app URL
 * (APP_URL / Netlify URL), keeping only its hostname. A missing or
 * unparseable URL yields host "unknown", environment "other", so
 * the properties are present on every event either way.
 */
export function analyticsHostEnvironmentPropsFromUrl(
  url?: string | null
): AnalyticsHostEnvironmentProps {
  if (!url) return analyticsHostEnvironmentProps(null);
  try {
    return analyticsHostEnvironmentProps(new URL(url).hostname);
  } catch {
    return analyticsHostEnvironmentProps(null);
  }
}
