const CACHE_NAME = 'continental-heights-v2';
const urlsToCache = [
  '/',
  '/index.html',
  '/manifest.json'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        return cache.addAll(urlsToCache);
      })
  );
});

self.addEventListener('fetch', (event) => {
  // CRITICAL: NEVER intercept non-GET requests (e.g., POST, PUT, DELETE)
  if (event.request.method !== 'GET') {
    return;
  }

  // CRITICAL: NEVER intercept backend API requests
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/') || event.request.url.includes('/api/')) {
    return;
  }

  // Network first, fall back to cache strategy for index.html (SPA) and static assets
  event.respondWith(
    fetch(event.request).catch(() => {
      return caches.match(event.request);
    })
  );
});

self.addEventListener('activate', (event) => {
  const cacheWhitelist = [CACHE_NAME];
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (!cacheWhitelist.includes(cacheName)) {
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});