/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ADS_ENABLED: string;
  readonly VITE_ADS_PUBLISHER_ID: string;
  readonly VITE_ADS_AD_SLOT: string;
  readonly VITE_GTM_ID: string;
  readonly VITE_ACCOUNT_UNLOCK_ENABLED?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
