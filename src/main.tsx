// src/index.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App'; // This imports the RootApp component from App.tsx
import { initTheme } from './theme';
import { initHazardAnimations } from './hazardAnimations';
import { initPwaInstallCapture } from './pwa';
import { isPortalLocation } from './portalMode';

// Capture beforeinstallprompt/appinstalled before first render so
// the homepage install card knows the real install state.
// Portal embeds: no install capture, no service worker.
if (!isPortalLocation()) initPwaInstallCapture();
initTheme();
initHazardAnimations();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount React app.");
}

const root = ReactDOM.createRoot(rootElement);

function mount() {
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

if (import.meta.env.MODE === 'development') {
  import('./mocks/browser').then(({ worker }) => {
    worker.start({ onUnhandledRequest: 'bypass' }).then(mount);
  });
} else {
  mount();
}

// Register service worker
if (!isPortalLocation() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(registration => {
        console.log('SW registered: ', registration);
      })
      .catch(registrationError => {
        console.log('SW registration failed: ', registrationError);
      });
  });
}
