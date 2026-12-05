// SolidCraft Mobile Studio v2.0 Persistent PWA Service Worker
// Never calls client.navigate() or unregister() so backgrounded Android WebAPKs resume instantly without reloading.
const STATIC_CACHE = 'solidcraft-studio-static-v204';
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
      for (const c of clients) {
        c.navigate(c.url).catch(() => {});
      }
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const path = url.pathname;
  const isImmutableAsset =
    path.includes('/wasm/') ||
    path.endsWith('.wasm') ||
    path.endsWith('.js') ||
    path.endsWith('.css') ||
    path.includes('/icons/') ||
    path.includes('/fonts/') ||
    /\/drive_vault\/drv_\d+\.enc$/.test(path);

  if (isImmutableAsset && !path.endsWith('/sw.js')) {
    event.respondWith((async () => {
      const targetCache = path.endsWith('.wasm') ? WASM_CACHE : STATIC_CACHE;
      const cache = await caches.open(targetCache);
      const hit = await cache.match(req);
      if (hit) return hit;
      const resp = await fetch(req);
      if (resp && resp.ok) {
        cache.put(req, resp.clone()).catch(() => {});
      }
      return resp;
    })());
    return;
  }

  // Network-first with fast offline fallback for HTML, manifest, catalog.enc, and assistant_seed.enc
  event.respondWith((async () => {
    const cache = await caches.open(STATIC_CACHE);
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3500);
      const fresh = await fetch(req, { signal: ctrl.signal, cache: 'no-cache' });
      clearTimeout(timer);
      if (fresh && fresh.ok) {
        cache.put(req, fresh.clone()).catch(() => {});
        return fresh;
      }
    } catch (_) {}
    const cached = await cache.match(req) || (req.mode === 'navigate' ? await cache.match('./index.html') : null);
    if (cached) return cached;
    return fetch(req);
  })());
});
