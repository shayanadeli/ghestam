import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  SW_CACHE_NAME,
  SW_CORE_PRECACHE,
  SW_DENY_PREFIXES,
  classifyCachePolicy,
  isCacheableResponse,
  isDeniedPath,
  isStaticAssetPath,
} from '../src/shared/sw-policy';

const ORIGIN = 'https://ghestam.example';
const SW_PATH = path.join(process.cwd(), 'public', 'sw.js');

interface MockHeaderBag {
  get(name: string): string | null;
  has(name: string): boolean;
  set(name: string, value: string): void;
}

function makeHeaders(initial: Record<string, string> = {}): MockHeaderBag {
  const map = new Map<string, string>();
  for (const [key, value] of Object.entries(initial)) map.set(key.toLowerCase(), value);
  return {
    get(name) {
      return map.get(name.toLowerCase()) ?? null;
    },
    has(name) {
      return map.has(name.toLowerCase());
    },
    set(name, value) {
      map.set(name.toLowerCase(), value);
    },
  };
}

function makeRequest(
  url: string,
  init: { method?: string; mode?: string; headers?: Record<string, string> } = {},
) {
  return {
    url: url.startsWith('http') ? url : `${ORIGIN}${url}`,
    method: init.method ?? 'GET',
    mode: init.mode ?? 'cors',
    headers: makeHeaders(init.headers),
  };
}

function makeResponse(
  body: string,
  init: { status?: number; type?: string; headers?: Record<string, string> } = {},
) {
  const status = init.status ?? 200;
  const type = init.type ?? 'basic';
  const headers = makeHeaders(init.headers);
  return {
    status,
    type,
    ok: status >= 200 && status < 300,
    body,
    headers,
    clone() {
      return makeResponse(body, { status, type, headers: init.headers });
    },
  };
}

function createSwHarness() {
  const listeners = new Map<string, (event: any) => void>();
  const cacheStores = new Map<string, Map<string, any>>();
  const fetchCalls: string[] = [];
  let skipWaitingCalls = 0;
  let clientsClaimCalls = 0;
  let fetchImpl: (input: any) => Promise<any> | any = () => {
    throw new Error('fetch not mocked');
  };

  const cacheApi = {
    async open(name: string) {
      if (!cacheStores.has(name)) cacheStores.set(name, new Map());
      const store = cacheStores.get(name)!;
      return {
        async match(key: any) {
          const lookup = typeof key === 'string' ? key : key.url;
          return store.get(lookup);
        },
        async put(key: any, response: any) {
          const lookup = typeof key === 'string' ? key : key.url;
          store.set(lookup, response);
        },
      };
    },
    async keys() {
      return Array.from(cacheStores.keys());
    },
    async delete(name: string) {
      return cacheStores.delete(name);
    },
  };

  const self = {
    location: { origin: ORIGIN },
    addEventListener(type: string, handler: (event: any) => void) {
      listeners.set(type, handler);
    },
    async skipWaiting() {
      skipWaitingCalls++;
    },
    clients: {
      async claim() {
        clientsClaimCalls++;
      },
    },
  };

  class SwRequest {
    url: string;
    method = 'GET';
    mode = 'cors';
    headers: MockHeaderBag;
    constructor(input: string | { url: string }, init: { method?: string; headers?: Record<string, string> } = {}) {
      const raw = typeof input === 'string' ? input : input.url;
      this.url = raw.startsWith('http') ? raw : `${ORIGIN}${raw}`;
      this.method = init.method ?? 'GET';
      this.headers = makeHeaders(init.headers);
    }
  }

  const source = readFileSync(SW_PATH, 'utf8');
  vm.runInNewContext(source, {
    self,
    caches: cacheApi,
    fetch: (input: any) => {
      const url = typeof input === 'string' ? input : input.url;
      fetchCalls.push(url);
      return Promise.resolve(fetchImpl(input));
    },
    URL,
    Request: SwRequest,
    Promise,
  });

  return {
    listeners,
    cacheStores,
    fetchCalls,
    get skipWaitingCalls() {
      return skipWaitingCalls;
    },
    get clientsClaimCalls() {
      return clientsClaimCalls;
    },
    setFetch(impl: (input: any) => Promise<any> | any) {
      fetchImpl = impl;
    },
    async dispatchInstall() {
      const waits: Promise<any>[] = [];
      listeners.get('install')?.({ waitUntil: (p: Promise<any>) => waits.push(p) });
      await Promise.all(waits);
    },
    async dispatchActivate() {
      const waits: Promise<any>[] = [];
      listeners.get('activate')?.({ waitUntil: (p: Promise<any>) => waits.push(p) });
      await Promise.all(waits);
    },
    async dispatchMessage(data: unknown) {
      const waits: Promise<any>[] = [];
      const posted: unknown[] = [];
      listeners.get('message')?.({
        data,
        ports: [{ postMessage: (message: unknown) => posted.push(message) }],
        waitUntil: (p: Promise<any>) => waits.push(p),
      });
      await Promise.all(waits);
      return posted;
    },
    async dispatchFetch(request: ReturnType<typeof makeRequest>) {
      let responsePromise: Promise<any> | null = null;
      listeners.get('fetch')?.({
        request,
        respondWith(value: Promise<any> | any) {
          responsePromise = Promise.resolve(value);
        },
      });
      return {
        intercepted: responsePromise !== null,
        response: responsePromise ? await responsePromise : null,
      };
    },
  };
}

describe('Service Worker policy — denylist', () => {
  const sensitivePaths = [
    '/api/plans',
    '/api/analytics',
    '/api/me',
    '/auth/logout',
    '/u/token123',
    '/ics/abc',
    '/telegram/webhook',
    '/share/xyz',
  ];

  it.each(sensitivePaths)('always denies %s even as a navigation', (sensitivePath) => {
    expect(isDeniedPath(sensitivePath)).toBe(true);
    expect(
      classifyCachePolicy({ url: sensitivePath, method: 'GET', mode: 'navigate', origin: ORIGIN }),
    ).toBe('deny');
  });

  it('denies non-GET methods including POST, PATCH, DELETE and PUT', () => {
    for (const method of ['POST', 'PATCH', 'DELETE', 'PUT', 'post']) {
      expect(
        classifyCachePolicy({
          url: '/assets/index-abc.js',
          method,
          origin: ORIGIN,
        }),
      ).toBe('deny');
      expect(
        classifyCachePolicy({
          url: '/manifest.webmanifest',
          method,
          origin: ORIGIN,
          mode: 'navigate',
        }),
      ).toBe('deny');
    }
  });

  it('denies cross-origin requests, including telegram.org and other asset URLs', () => {
    expect(
      classifyCachePolicy({
        url: 'https://telegram.org/js/telegram-web-app.js',
        origin: ORIGIN,
      }),
    ).toBe('deny');
    expect(
      classifyCachePolicy({
        url: 'https://cdn.example/assets/index-abc.js',
        origin: ORIGIN,
      }),
    ).toBe('deny');
    expect(
      classifyCachePolicy({
        url: 'https://ghestam.example.evil.test/',
        mode: 'navigate',
        origin: ORIGIN,
      }),
    ).toBe('deny');
  });

  it('denies any request carrying an Authorization header', () => {
    expect(
      classifyCachePolicy({
        url: '/assets/index-abc.js',
        origin: ORIGIN,
        headers: { Authorization: 'Bearer secret-token' },
      }),
    ).toBe('deny');
    expect(
      classifyCachePolicy({
        url: '/',
        mode: 'navigate',
        origin: ORIGIN,
        hasAuthorization: true,
      }),
    ).toBe('deny');
  });

  it('denies non-allowlisted same-origin GET paths by default', () => {
    expect(classifyCachePolicy({ url: '/robots.txt', origin: ORIGIN })).toBe('deny');
    expect(classifyCachePolicy({ url: '/apiary', origin: ORIGIN })).toBe('deny');
  });
});

describe('Service Worker policy — response cacheability', () => {
  it('allows only 200 OK basic responses without sensitive headers', () => {
    expect(makeResponse('ok').status).toBe(200);
    expect(isCacheableResponse({ status: 200, type: 'basic', headers: {} })).toBe(true);
    expect(
      isCacheableResponse({
        status: 200,
        type: 'basic',
        headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      }),
    ).toBe(true);
    expect(isCacheableResponse({ status: 200, type: 'basic' })).toBe(true);
  });

  it('rejects non-200, non-basic, and no-store/private/no-cache responses', () => {
    expect(isCacheableResponse({ status: 304, type: 'basic' })).toBe(false);
    expect(isCacheableResponse({ status: 404, type: 'basic' })).toBe(false);
    expect(isCacheableResponse({ status: 500, type: 'basic' })).toBe(false);
    expect(isCacheableResponse({ status: 200, type: 'opaque' })).toBe(false);
    expect(isCacheableResponse({ status: 200, type: 'cors' })).toBe(false);
    expect(
      isCacheableResponse({
        status: 200,
        type: 'basic',
        headers: { 'Cache-Control': 'no-store' },
      }),
    ).toBe(false);
    expect(
      isCacheableResponse({
        status: 200,
        type: 'basic',
        headers: { 'Cache-Control': 'private, max-age=0' },
      }),
    ).toBe(false);
    expect(
      isCacheableResponse({
        status: 200,
        type: 'basic',
        headers: { 'cache-control': 'no-cache' },
      }),
    ).toBe(false);
  });

  it('rejects responses with Set-Cookie or Authorization headers', () => {
    expect(
      isCacheableResponse({
        status: 200,
        type: 'basic',
        headers: { 'Set-Cookie': 'ghestam_session=abc; Path=/; HttpOnly' },
      }),
    ).toBe(false);
    expect(
      isCacheableResponse({
        status: 200,
        type: 'basic',
        headers: { authorization: 'Bearer abc' },
      }),
    ).toBe(false);
  });
});

describe('Service Worker policy — allowlist', () => {
  it.each([
    '/assets/index-abc.js',
    '/assets/index-abc.css',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
    '/manifest.webmanifest',
    '/index.html',
  ])('allows static asset %s as cache-first', (assetPath) => {
    expect(isStaticAssetPath(assetPath)).toBe(true);
    expect(classifyCachePolicy({ url: assetPath, origin: ORIGIN })).toBe('static');
  });

  it.each(['/', '/plans', '/analytics', '/settings'])(
    'allows SPA shell navigation %s as network-first',
    (route) => {
      expect(classifyCachePolicy({ url: route, mode: 'navigate', origin: ORIGIN })).toBe(
        'navigation',
      );
    },
  );

  it('does not treat static asset or denied paths as navigations', () => {
    expect(
      classifyCachePolicy({ url: '/assets/index-abc.js', mode: 'navigate', origin: ORIGIN }),
    ).toBe('static');
    expect(
      classifyCachePolicy({ url: '/u/token123', mode: 'navigate', origin: ORIGIN }),
    ).toBe('deny');
    expect(
      classifyCachePolicy({ url: '/share/token123', mode: 'navigate', origin: ORIGIN }),
    ).toBe('deny');
  });
});

describe('public/sw.js behavior', () => {
  const source = readFileSync(SW_PATH, 'utf8');

  it('exists as valid JavaScript with versioned cache, precache list, and message handlers', () => {
    expect(source.length).toBeGreaterThan(500);
    expect(() => new Function(source)).not.toThrow();
    expect(source).toContain(SW_CACHE_NAME);
    expect(SW_CACHE_NAME).toBe('ghestam-shell-v2');
    expect(source).toContain('CLEAR_RUNTIME_CACHES');
    expect(source).toContain('CACHES_CLEARED');
    expect(source).toContain('SKIP_WAITING');
    expect(source).toContain('self.skipWaiting()');
    expect(source).toContain('self.clients.claim()');
    expect(source).toContain('no-store');
    expect(source).toContain('Set-Cookie');
    expect(source).toContain('Authorization');
    for (const prefix of SW_DENY_PREFIXES) expect(source).toContain(prefix);
    for (const pathName of SW_CORE_PRECACHE) expect(source).toContain(pathName);
  });

  it('leaves sensitive, non-GET, and cross-origin fetches unintercepted', async () => {
    const sw = createSwHarness();
    const deniedRequests = [
      makeRequest('/api/plans'),
      makeRequest('/api/analytics'),
      makeRequest('/api/me'),
      makeRequest('/auth/logout', { method: 'POST' }),
      makeRequest('/u/token123', { mode: 'navigate' }),
      makeRequest('/ics/abc'),
      makeRequest('/telegram/webhook'),
      makeRequest('/share/xyz', { mode: 'navigate' }),
      makeRequest('/assets/index-abc.js', { method: 'POST' }),
      makeRequest('https://telegram.org/js/telegram-web-app.js'),
      makeRequest('/assets/index-abc.js', { headers: { Authorization: 'Bearer secret' } }),
    ];
    for (const request of deniedRequests) {
      const result = await sw.dispatchFetch(request);
      expect(result.intercepted).toBe(false);
    }
    expect(sw.fetchCalls).toHaveLength(0);
  });

  it('serves static assets cache-first and updates cache only for cacheable 200 basic responses', async () => {
    const sw = createSwHarness();
    let calls = 0;
    sw.setFetch(() => {
      calls++;
      return makeResponse(`asset-${calls}`, { status: 200, type: 'basic' });
    });

    const request = makeRequest('/assets/index-abc.js');
    const first = await sw.dispatchFetch(request);
    expect(first.intercepted).toBe(true);
    expect(first.response.body).toBe('asset-1');
    const second = await sw.dispatchFetch(request);
    expect(second.response.body).toBe('asset-1');
    expect(calls).toBe(1);

    const noStore = createSwHarness();
    noStore.setFetch(() =>
      makeResponse('secret-html', {
        status: 200,
        type: 'basic',
        headers: { 'Cache-Control': 'no-store' },
      }),
    );
    await noStore.dispatchFetch(makeRequest('/assets/index-abc.js'));
    const cache = noStore.cacheStores.get(SW_CACHE_NAME);
    expect(cache?.size ?? 0).toBe(0);
  });

  it('uses network-first navigation and falls back to cached /index.html when offline', async () => {
    const sw = createSwHarness();
    sw.setFetch(() => makeResponse('<html>shell</html>', { status: 200, type: 'basic' }));

    const online = await sw.dispatchFetch(makeRequest('/plans', { mode: 'navigate' }));
    expect(online.intercepted).toBe(true);
    expect(online.response.body).toBe('<html>shell</html>');

    sw.setFetch(() => Promise.reject(new Error('offline')));
    const offline = await sw.dispatchFetch(makeRequest('/analytics', { mode: 'navigate' }));
    expect(offline.intercepted).toBe(true);
    expect(offline.response.body).toBe('<html>shell</html>');
  });

  it('pre-caches the core shell and calls skipWaiting on install', async () => {
    const sw = createSwHarness();
    sw.setFetch((input: any) =>
      makeResponse(`body:${input.url}`, { status: 200, type: 'basic' }),
    );
    await sw.dispatchInstall();
    expect(sw.skipWaitingCalls).toBe(1);
    const cache = sw.cacheStores.get(SW_CACHE_NAME);
    for (const corePath of SW_CORE_PRECACHE) expect(cache?.has(corePath)).toBe(true);
  });

  it('deletes old ghestam-* caches and claims clients on activate', async () => {
    const sw = createSwHarness();
    const response = makeResponse('cached');
    sw.cacheStores.set('ghestam-shell-v1', new Map([['/index.html', response]]));
    sw.cacheStores.set(SW_CACHE_NAME, new Map([['/index.html', response]]));
    sw.cacheStores.set('ghestam-runtime-v1', new Map([['/api/plans', response]]));
    sw.cacheStores.set('unrelated-app-cache', new Map([['/x', response]]));

    await sw.dispatchActivate();
    expect(sw.clientsClaimCalls).toBe(1);
    expect(sw.cacheStores.has('ghestam-shell-v1')).toBe(false);
    expect(sw.cacheStores.has('ghestam-runtime-v1')).toBe(false);
    expect(sw.cacheStores.has(SW_CACHE_NAME)).toBe(true);
    expect(sw.cacheStores.has('unrelated-app-cache')).toBe(true);
  });

  it('clears non-shell runtime caches on CLEAR_RUNTIME_CACHES and acknowledges', async () => {
    const sw = createSwHarness();
    const response = makeResponse('cached');
    sw.cacheStores.set(SW_CACHE_NAME, new Map([['/index.html', response]]));
    sw.cacheStores.set('ghestam-shell-v1', new Map([['/index.html', response]]));
    sw.cacheStores.set('ghestam-runtime-v1', new Map([['/api/plans', response]]));
    sw.cacheStores.set('unrelated-app-cache', new Map([['/x', response]]));

    const posted = await sw.dispatchMessage({ type: 'CLEAR_RUNTIME_CACHES' });
    expect(sw.cacheStores.has(SW_CACHE_NAME)).toBe(true);
    expect(sw.cacheStores.has('ghestam-shell-v1')).toBe(false);
    expect(sw.cacheStores.has('ghestam-runtime-v1')).toBe(false);
    expect(sw.cacheStores.has('unrelated-app-cache')).toBe(true);
    expect(posted).toEqual([{ type: 'CACHES_CLEARED', ok: true, cleared: 2 }]);
  });
});
