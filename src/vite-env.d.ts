/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ADS_ENABLED: string;
  readonly VITE_ADS_PUBLISHER_ID: string;
  readonly VITE_ADS_AD_SLOT: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
