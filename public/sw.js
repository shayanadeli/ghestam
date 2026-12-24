/**
 * Ghestam safe offline-first Service Worker.
 *
 * Never caches authenticated/sensitive routes (/api, /auth, /u, /ics, /telegram,
 * /share), non-GET requests, cross-origin requests, or responses carrying
 * no-store/private/no-cache, Set-Cookie, or Authorization headers.
 * Only the static app shell and built/public assets are cached.
 */

const CACHE_NAME = 'ghestam-shell-v2';
const CACHE_PREFIX = 'ghestam-';
const DENY_PREFIXES = ['/api/', '/auth/', '/u/', '/ics/', '/telegram/', '/share/'];
const CORE_PRECACHE = [
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

function isDeniedPath(pathname) {
  return DENY_PREFIXES.some((prefix) => {
    const base = prefix.slice(0, -1);
    return pathname === base || pathname.startsWith(prefix);
  });
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/index.html'
  );
}

function isCacheableResponse(response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return false;
  const headers = response.headers;
  if (!headers || typeof headers.get !== 'function') return false;
  const cacheControl = (headers.get('Cache-Control') || '').toLowerCase();
  if (
    cacheControl.includes('no-store') ||
    cacheControl.includes('private') ||
    cacheControl.includes('no-cache')
  ) {
    return false;
  }
  if (typeof headers.has === 'function') {
    if (headers.has('Set-Cookie') || headers.has('Authorization')) return false;
  }
  return true;
}

function classifyRequest(request) {
  if (!request || (request.method || 'GET').toUpperCase() !== 'GET') return 'deny';
  let url;
  try {
    url = new URL(request.url, self.location.origin);
  } catch {
    return 'deny';
  }
  if (url.origin !== self.location.origin) return 'deny';
  if (request.headers && typeof request.headers.has === 'function') {
    if (request.headers.has('Authorization')) return 'deny';
  }
  if (isDeniedPath(url.pathname)) return 'deny';
  if (isStaticAssetPath(url.pathname)) return 'static';
  if ((request.mode || '').toLowerCase() === 'navigate' || url.pathname === '/') {
    return 'navigation';
  }
  return 'deny';
}

// Cache-first for hashed Vite assets and static public files.
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheableResponse(response)) {
    try {
      await cache.put(request, response.clone());
    } catch {
      /* quota/put failure must not break the response */
    }
  }
  return response;
}

// Network-first for app shell navigations, falling back to cached /index.html.
async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (isCacheableResponse(response)) {
      try {
        await cache.put('/index.html', response.clone());
      } catch {
        /* quota/put failure must not break the response */
      }
    }
    return response;
  } catch (err) {
    const cached = await cache.match('/index.html');
    if (cached) return cached;
    throw err;
  }
}

async function clearRuntimeCaches() {
  const keys = await caches.keys();
  const targets = keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
  await Promise.all(targets.map((key) => caches.delete(key)));
  return targets.length;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(
        CORE_PRECACHE.map(async (path) => {
          const response = await fetch(new Request(path, { cache: 'reload' }));
          if (isCacheableResponse(response)) await cache.put(path, response);
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CLEAR_RUNTIME_CACHES') {
    const port = event.ports && event.ports[0];
    event.waitUntil(
      clearRuntimeCaches()
        .then((cleared) => {
          if (port) port.postMessage({ type: 'CACHES_CLEARED', ok: true, cleared });
        })
        .catch(() => {
          if (port) port.postMessage({ type: 'CACHES_CLEARED', ok: false, cleared: 0 });
        })
    );
  }
});

self.addEventListener('fetch', (event) => {
  const policy = classifyRequest(event.request);
  if (policy === 'deny') {
    // Network-only: never intercept or cache sensitive/non-GET/cross-origin requests.
    return;
  }
  if (policy === 'static') {
    event.respondWith(cacheFirst(event.request));
    return;
  }
  if (policy === 'navigation') {
    event.respondWith(networkFirstNavigation(event.request));
  }
});
