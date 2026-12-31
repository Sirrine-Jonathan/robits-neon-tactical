// src/utils/gtm.ts
import { isPortalLocation } from "../portalMode";

interface GTMEvent {
  event: string;
  [key: string]: any;
}

export const pushToDataLayer = (event: GTMEvent) => {
  // Portal embeds load no GTM and queue no dataLayer events.
  if (isPortalLocation()) return;
  if (typeof window !== 'undefined') {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(event);
  }
};

// Extend the Window interface to include dataLayer
declare global {
  interface Window {
    dataLayer: any[];
  }
}
