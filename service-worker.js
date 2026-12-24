const CACHE_NAME = 'poker-game-v25';
const ASSETS = [
  '.',
  'index.html',
  'styles.css?v=0.8.1',
  'manifest.webmanifest',
  'js/main.js?v=0.8.1',
  'js/cards.js',
  'js/evaluator.js',
  'js/engine.js',
  'js/ai.js',
  'js/ui-effects.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

// Network-first so a new GitHub Pages deploy is not masked by stale JS,
// with cache fallback for offline play.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true })),
  );
});
