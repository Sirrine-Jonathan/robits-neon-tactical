// public/sw.js
const CACHE_NAME = 'robits-cache-v1';
const urlsToCache = [
  '/',
  '/index.html',
  '/favicon-196.png',
  '/apple-icon-180.png',
  '/manifest.json',
  '/icons/robits_icon_192.png',
  '/icons/robits_icon_512.png',
  // Add other critical assets here that you want to cache
  // e.g., '/build/assets/index.js', '/build/assets/index.css'
  // These dynamically generated assets would typically be handled by a build tool's PWA plugin
  // or generated during the build process and then listed here.
  // For now, focusing on static assets.
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        // Cache hit - return response
        if (response) {
          return response;
        }
        return fetch(event.request);
      })
  );
});

self.addEventListener('activate', (event) => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheWhitelist.indexOf(cacheName) === -1) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
});
