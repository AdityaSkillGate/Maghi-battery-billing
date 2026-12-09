/**
 * MAGHI SPARES AND BATTERIES — Offline App-Shell Service Worker (Phase 9)
 *
 * Security & Architecture Rule:
 * - Caches ONLY static UI shell files, icons, and built frontend assets.
 * - NEVER caches Google Apps Script API responses or dynamic business/GST data
 *   (which belong strictly in IndexedDB via Dexie.js).
 */

const SHELL_CACHE = 'maghi-spares-shell-v1';
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/offline.html',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE)
            .map((staleKey) => caches.delete(staleKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept cross-origin APIs (e.g., script.google.com)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Never cache Vite HMR or source dev modules in CacheStorage
  if (url.pathname.startsWith('/@vite') || url.pathname.startsWith('/src/')) {
    return;
  }

  // SPA navigation requests: network-first with cached index.html / offline.html fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(async () => {
          const cachedIndex = await caches.match('/index.html');
          if (cachedIndex) return cachedIndex;
          return (await caches.match('/offline.html')) || Response.error();
        })
    );
    return;
  }

  // Static bundled assets, CSS, JS, icons: stale-while-revalidate / cache-first
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/favicon.svg'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});
