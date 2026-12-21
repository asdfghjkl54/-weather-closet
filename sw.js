const CACHE_NAME = 'weather-closet-v28';
const ASSETS = [
  './',
  './index.html',
  './css/font.css?v=28',
  './css/styles.css?v=28',
  './js/outfit-engine.js?v=28',
  './js/astronomy.js?v=28',
  './js/weather-providers.js?v=28',
  './js/weather-scene.js?v=28',
  './js/garment-illustrations.js?v=28',
  './js/cloud-sync.js?v=28',
  './js/app.js?v=28',
  './manifest.json',
  './icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) {
    return;
  }
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
