// src/index.tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App'; // This imports the RootApp component from App.tsx

const rootElement = document.getElementById('root');
if (!rootElement) {
  // This error should be visible in the browser console if the root element is not found.
  throw new Error("Could not find root element to mount React app. Ensure an element with id='root' exists in index.html.");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App /> {/* This renders the RootApp component, which contains AuthProvider and AppRoutes */}
  </React.StrictMode>
);

// Register service worker
if ('serviceWorker' in navigator) {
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

