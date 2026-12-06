// SolidCraft Mobile & Desktop Studio Service Worker (v230)
// Serves chunk-assembled WASM transparently, caches immutable assets for instant resume,
// and never force-navigates active clients on background/foreground transitions.
const STATIC_CACHE = 'solidcraft-studio-static-v230';
const WASM_CACHE = 'solidcraft-mobile-wasm-v230';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    for (const k of keys) {
      if (k !== STATIC_CACHE && k !== WASM_CACHE) {
        await caches.delete(k);
      }
    }
    await self.clients.claim();
  })());
});

async function assembleChunkedWasm() {
  const mfResp = await fetch(new URL('./wasm/manifest.json', self.location.href), { cache: 'no-cache' });
  if (!mfResp.ok) throw new Error(`WASM manifest HTTP ${mfResp.status}`);
  const mf = await mfResp.json();
  const chunks = await Promise.all(
    mf.parts.map(async (part) => {
      const r = await fetch(new URL(`./${part.file}`, self.location.href));
      if (!r.ok) throw new Error(`Chunk ${part.file} HTTP ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    })
  );
  const gzBlob = new Blob(chunks, { type: 'application/gzip' });
  const stream = gzBlob.stream().pipeThrough(new DecompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  return new Response(buf, { headers: { 'Content-Type': 'application/wasm' } });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;

  if (path.endsWith('.wasm')) {
    event.respondWith((async () => {
      const cache = await caches.open(WASM_CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const built = await assembleChunkedWasm();
      cache.put(req, built.clone()).catch(() => {});
      return built;
    })());
    return;
  }

  const isImmutableAsset =
    path.includes('/wasm/sc_wasm_') ||
    path.endsWith('.js') ||
    path.endsWith('.css') ||
    path.includes('/icons/') ||
    path.includes('/fonts/') ||
    /\/drive_vault\/drv_\d+\.enc$/.test(path);

  if (isImmutableAsset && !path.endsWith('/sw.js')) {
    event.respondWith((async () => {
      const cache = await caches.open(STATIC_CACHE);
      const hit = await cache.match(req);
      if (hit) return hit;
      const resp = await fetch(req);
      if (resp && resp.ok) cache.put(req, resp.clone()).catch(() => {});
      return resp;
    })());
    return;
  }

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
