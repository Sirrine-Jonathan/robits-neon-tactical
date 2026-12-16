// public/sw.js
const CACHE_NAME = 'robits-cache-v3';
const urlsToCache = [
  '/',
  '/index.html',
  '/favicon-196.png',
  '/apple-icon-180.png',
  '/manifest.json',
  '/icons/robits_icon_192.png',
  '/icons/robits_icon_512.png',
  '/apple-splash-dark-1125-2436.jpg',
  '/apple-splash-dark-1136-640.jpg',
  '/apple-splash-dark-1170-2532.jpg',
  '/apple-splash-dark-1179-2556.jpg',
  '/apple-splash-dark-1206-2622.jpg',
  '/apple-splash-dark-1242-2208.jpg',
  '/apple-splash-dark-1242-2688.jpg',
  '/apple-splash-dark-1260-2736.jpg',
  '/apple-splash-dark-1284-2778.jpg',
  '/apple-splash-dark-1290-2796.jpg',
  '/apple-splash-dark-1320-2868.jpg',
  '/apple-splash-dark-1334-750.jpg',
  '/apple-splash-dark-1488-2266.jpg',
  '/apple-splash-dark-1536-2048.jpg',
  '/apple-splash-dark-1620-2160.jpg',
  '/apple-splash-dark-1640-2360.jpg',
  '/apple-splash-dark-1668-2224.jpg',
  '/apple-splash-dark-1668-2388.jpg',
  '/apple-splash-dark-1792-828.jpg',
  '/apple-splash-dark-2048-1536.jpg',
  '/apple-splash-dark-2048-2732.jpg',
  '/apple-splash-dark-2160-1620.jpg',
  '/apple-splash-dark-2208-1242.jpg',
  '/apple-splash-dark-2224-1668.jpg',
  '/apple-splash-dark-2266-1488.jpg',
  '/apple-splash-dark-2360-1640.jpg',
  '/apple-splash-dark-2388-1668.jpg',
  '/apple-splash-dark-2436-1125.jpg',
  '/apple-splash-dark-2532-1170.jpg',
  '/apple-splash-dark-2556-1179.jpg',
  '/apple-splash-dark-2622-1206.jpg',
  '/apple-splash-dark-2688-1242.jpg',
  '/apple-splash-dark-2732-2048.jpg',
  '/apple-splash-dark-2736-1260.jpg',
  '/apple-splash-dark-2778-1284.jpg',
  '/apple-splash-dark-2796-1290.jpg',
  '/apple-splash-dark-2868-1320.jpg',
  '/apple-splash-dark-640-1136.jpg',
  '/apple-splash-dark-750-1334.jpg',
  '/apple-splash-dark-828-1792.jpg',
  // Note: if there is a CSS file generated like index-XXXX.css, add it here too.
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('Opened cache');
        return cache.addAll(urlsToCache);
      })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Check if the request is for a navigation (HTML)
  if (event.request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return fetch(event.request).then((response) => {
          cache.put(event.request, response.clone());
          return response;
        }).catch(() => {
          return cache.match(event.request);
        });
      })
    );
    return;
  }

  // Authenticated API calls are network-only: never cache them.
  // Caching keyed by URL ignores the Authorization header, so polls
  // lagged a cycle and a second account on a shared browser could be
  // served the first account's lobby/notifications/game state.
  if (event.request.url.startsWith(self.location.origin + '/.netlify/functions/') ||
      new URL(event.request.url).pathname.startsWith('/api/')) {
    event.respondWith(fetch(event.request));
    return;
  }

  // llms.txt is a live brief for bots: never serve a stale cached copy.
  if (new URL(event.request.url).pathname === '/llms.txt') {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
    return;
  }

  // For other assets, use the existing cache-first strategy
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
  event.waitUntil(self.clients.claim());
  const cacheWhitelist = [CACHE_NAME]; // api-cache purged on activate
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


// --- Web Push ---
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { /* plain text */ }
  const rawTitle = data.title || 'Robits';
  const title = /robits/i.test(rawTitle) ? rawTitle : `Robits: ${rawTitle}`;
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/icons/robits_icon_512.png',
      badge: '/icons/robits_favicon.png',
      tag: data.tag || undefined,
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return clients.openWindow(url);
    })
  );
});
