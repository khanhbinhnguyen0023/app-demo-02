const CACHE_NAME = 'asmr-girl-livestream-offline-v1';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './logo.png',
  './background.jpg',
  './asmr-mukbang-unlock.user.js',
  './Build/cee3bfd5589651a8b16e2a12b8abe5b3.loader.js',
  './Build/ac5db6e86223fd334e8dd2c208dbecfe.framework.js.unityweb',
  './Build/65394bfd02f3a53bae33d54611f24735.wasm.unityweb',
  './Build/4784ea3dd2ec1ab9e344e839eb1b3822.data.unityweb'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
