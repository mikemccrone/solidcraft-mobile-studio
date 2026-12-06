// SolidCraft Mobile Studio v2.20 Persistent PWA Service Worker
// Caches immutable WASM/JS/vault assets for instant offline wake while never serving stale HTML when online.
const STATIC_CACHE = 'solidcraft-studio-static-v220';
const WASM_CACHE = 'solidcraft-mobile-wasm-v2';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    let purgedLegacyV1 = false;
    for (const k of keys) {
      if (k !== STATIC_CACHE && k !== WASM_CACHE) {
        if (k.startsWith('solidcraft-app')) purgedLegacyV1 = true;
        await caches.delete(k);
      }
    }
    await self.clients.claim();
    if (purgedLegacyV1) {
      const clients = await self.clients.matchAll({ type: 'window' });
      for (const c of clients) c.navigate(c.url).catch(() => {});
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (path.includes('virtual_drive/')) return;

  const isImmutableAsset =
    path.includes('/wasm/') ||
    path.endsWith('.wasm') ||
    path.endsWith('.js') ||
    path.endsWith('.css') ||
    path.includes('/icons/') ||
    path.includes('/fonts/') ||
    path.includes('/skills/') ||
    /\/drive_vault\/drv_\d+\.enc$/.test(path);

  if (isImmutableAsset && !path.endsWith('/sw.js')) {
    event.respondWith((async () => {
      const targetCache = path.endsWith('.wasm') ? WASM_CACHE : STATIC_CACHE;
      const cache = await caches.open(targetCache);
      const hit = (await cache.match(req)) || (path.endsWith('.wasm') ? await cache.match(url.pathname.split('/').pop(), { ignoreSearch: true }) : null);
      if (hit) return hit;
      const resp = await fetch(req);
      if (resp && resp.ok) cache.put(req, resp.clone()).catch(() => {});
      return resp;
    })());
    return;
  }

  // HTML / manifest: always fetch fresh from network first; fall back to cache ONLY if offline
  if (req.mode === 'navigate' || path.endsWith('.html') || path.endsWith('/')) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        if (fresh && fresh.ok) {
          cache.put('./index.html', fresh.clone()).catch(() => {});
          return fresh;
        }
      } catch (_) {}
      const cached = await cache.match('./index.html');
      if (cached) return cached;
      return fetch(req);
    })());
  }
});
