// Change BUILD for every release. Respect other apps on the same Pages origin.
const BUILD = '5.1.1';
const prefix = 'descent:' + self.registration.scope + ':';
const version = prefix + BUILD;
const files = [
  './',
  'index.html',
  'game.js',
  'events.js',
  'field.js',
  'book.js',
  'worker.js',
  'physics.js',
  'session.js',
  'lines.js',
  'rider.js',
  'stands.mp3',
  'input.js',
  'sound.js',
  'view.js',
  'streets.js',
  'routes.js',

  'bike.js',
  'three.js',
  'merge.js',
  'material.js',
  'style.css',
  'surfaces.jpg',
  'grain.jpg',
  'horizons.jpg',
  'trails.jpg',
  'relief.jpg',
  'flora.webp',
  'scene.webp',
  'CL.jpg',
  'CO.jpg',
  'PT.jpg',
  'IT.jpg',
  'BO.jpg',
  'MX.jpg',
  'GJ.jpg',
  'GB.jpg',
  'AU.jpg',
  'SC.jpg',
  'BC.jpg',
  'LG.jpg',
  'VS.jpg',
  'AT.jpg',
  'UT.jpg',
  'KA.jpg',
  'LP.jpg',
  'PE.jpg',
  'FR.jpg',
  'text.woff2',
  'title.woff2',
  'icon180.png',
  'icon192.png',
  'icon512.png',
  'descent.webmanifest',
];
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      await cache.addAll(
        files.map((file) => new Request(new URL(file, self.registration.scope), { cache: 'reload' })),
      );
    })(),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith(prefix) && k !== version).map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('message', (e) => {
  if (e.data !== 'verify') return;
  e.waitUntil(
    (async () => {
      let ready = false;
      try {
        const cache = await caches.open(version),
          keys = (await cache.keys()).map((x) => x.url);
        ready = files.every((file) => keys.includes(new URL(file, self.registration.scope).href));
      } catch {}
      e.source?.postMessage({
        status: self.registration.waiting ? 'Update on close' : ready ? 'Offline ready' : 'Online only',
      });
    })(),
  );
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const url = new URL(e.request.url);
  url.search = '';
  url.hash = '';
  if (!files.some((f) => new URL(f, self.registration.scope).href === url.href)) return;
  e.respondWith(
    (async () => {
      let cache, hit;
      try {
        cache = await caches.open(version);
        hit = await cache.match(url.href);
      } catch {}
      if (hit) return hit;
      const response = await fetch(e.request);
      if (response.ok && cache)
        try {
          await cache.put(url.href, response.clone());
        } catch {}
      return response;
    })(),
  );
});
