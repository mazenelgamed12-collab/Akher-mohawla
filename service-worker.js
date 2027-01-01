const CACHE_NAME = 'corniche-race-v8';

const CORE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './game.js',
  './vehicle-physics.mjs',
  './manifest.webmanifest',
];

const EXTERNAL_CACHE_HOSTS = [
  'cdn.jsdelivr.net',
  'raw.githubusercontent.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => Promise.allSettled(CORE_ASSETS.map((a) => cache.add(a))))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isCacheableExternal = EXTERNAL_CACHE_HOSTS.includes(url.hostname);

  if (!isSameOrigin && !isCacheableExternal) return;

  // Navigation requests: network first with fallback to cached index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // Same-origin static assets and CDN dependencies: cache first, then network + save
  if (isSameOrigin) {
    event.respondWith(fetch(request, { cache: 'no-cache' }).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(request, copy)); }
      return res;
    }).catch(() => caches.match(request, { ignoreSearch: true })));
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: isSameOrigin }).then((cached) => {
      if (cached) {
        // Refresh in background for same-origin updates
        if (isSameOrigin) {
          event.waitUntil(
            fetch(request)
              .then((fresh) => {
                if (fresh && fresh.ok) {
                  return caches.open(CACHE_NAME).then((cache) => cache.put(request, fresh));
                }
              })
              .catch(() => {})
          );
        }
        return cached;
      }

      return fetch(request)
        .then((response) => {
          if (response && (response.ok || response.type === 'opaque')) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => {
          if (isSameOrigin && url.pathname.endsWith('.html')) {
            return caches.match('./index.html', { ignoreSearch: true });
          }
          return new Response('', { status: 504, statusText: 'Offline' });
        });
    })
  );
});