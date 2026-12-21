const CACHE_NAME = 'weather-closet-v25';
const ASSETS = [
  './',
  './index.html',
  './css/font.css?v=25',
  './css/styles.css?v=25',
  './js/outfit-engine.js?v=25',
  './js/astronomy.js?v=25',
  './js/weather-providers.js?v=25',
  './js/weather-scene.js?v=25',
  './js/garment-illustrations.js?v=25',
  './js/cloud-sync.js?v=25',
  './js/app.js?v=25',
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
