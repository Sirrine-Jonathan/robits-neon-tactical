// src/utils/gtm.ts

interface GTMEvent {
  event: string;
  [key: string]: any;
}

export const pushToDataLayer = (event: GTMEvent) => {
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
