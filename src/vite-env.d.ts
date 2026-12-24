/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ADS_ENABLED: string;
  readonly VITE_ADS_PUBLISHER_ID: string;
  readonly VITE_ADS_AD_SLOT: string;
  readonly VITE_GTM_ID: string;
  readonly VITE_ACCOUNT_UNLOCK_ENABLED?: string;
  readonly VITE_ROLLOUT_STAGE?: string;
  readonly VITE_ROLLOUT_KILL_MULTIPLAYER?: string;
  readonly VITE_ROLLOUT_KILL_PAID_UNLOCK?: string;
  readonly VITE_ROLLOUT_KILL_PROMOTION?: string;
  readonly VITE_ANALYTICS_PROVIDER?: string;
  readonly VITE_POSTHOG_KEY?: string;
  readonly VITE_POSTHOG_HOST?: string;
  /** What's new preview; dev/preview contexts only, never production. */
  readonly VITE_CHANGELOG_PREVIEW?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
