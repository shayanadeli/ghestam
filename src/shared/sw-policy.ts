/**
 * Pure Service Worker cache policy (mirrored in `public/sw.js`).
 *
 * Security invariants:
 * - Only same-origin GET requests without an Authorization header are eligible.
 * - Sensitive prefixes (/api, /auth, /u, /ics, /telegram, /share) are network-only.
 * - Only static app-shell assets and SPA navigations may be cached.
 * - Responses must be 200 OK `basic`, without `no-store`/`private`/`no-cache`,
 *   `Set-Cookie`, or an `Authorization` header.
 */

export const SW_CACHE_NAME = 'ghestam-shell-v2';
export const SW_CACHE_PREFIX = 'ghestam-';

export const SW_DENY_PREFIXES = [
  '/api/',
  '/auth/',
  '/u/',
  '/ics/',
  '/telegram/',
  '/share/',
] as const;

export const SW_CORE_PRECACHE = [
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
] as const;

export interface HeaderGetter {
  get(name: string): string | null;
}

export type HeaderInput = HeaderGetter | Record<string, string | undefined>;

function headerValue(headers: HeaderInput | undefined, name: string): string | null {
  if (!headers) return null;
  if (typeof (headers as HeaderGetter).get === 'function') {
    return (headers as HeaderGetter).get(name);
  }
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers as Record<string, string | undefined>)) {
    if (key.toLowerCase() === target) return value ?? null;
  }
  return null;
}

export function isDeniedPath(pathname: string): boolean {
  return SW_DENY_PREFIXES.some((prefix) => {
    const base = prefix.slice(0, -1);
    return pathname === base || pathname.startsWith(prefix);
  });
}

export function isStaticAssetPath(pathname: string): boolean {
  return (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/index.html'
  );
}

export interface CachePolicyRequest {
  url: string;
  method?: string;
  mode?: string;
  origin: string;
  headers?: HeaderInput;
  hasAuthorization?: boolean;
}

export type CachePolicy = 'deny' | 'static' | 'navigation';

export function classifyCachePolicy(input: CachePolicyRequest): CachePolicy {
  const method = (input.method ?? 'GET').toUpperCase();
  if (method !== 'GET') return 'deny';

  let target: URL;
  let origin: string;
  try {
    target = new URL(input.url, input.origin);
    origin = new URL(input.origin).origin;
  } catch {
    return 'deny';
  }
  if (target.origin !== origin) return 'deny';
  if (input.hasAuthorization || headerValue(input.headers, 'authorization') !== null) {
    return 'deny';
  }
  if (isDeniedPath(target.pathname)) return 'deny';
  if (isStaticAssetPath(target.pathname)) return 'static';
  if ((input.mode ?? '').toLowerCase() === 'navigate' || target.pathname === '/') {
    return 'navigation';
  }
  return 'deny';
}

export interface CachePolicyResponse {
  status: number;
  type?: string;
  headers?: HeaderInput;
  hasAuthorization?: boolean;
}

export function isCacheableResponse(input: CachePolicyResponse): boolean {
  if (input.status !== 200) return false;
  if ((input.type ?? 'basic') !== 'basic') return false;
  const cacheControl = (headerValue(input.headers, 'cache-control') ?? '').toLowerCase();
  if (
    cacheControl.includes('no-store') ||
    cacheControl.includes('private') ||
    cacheControl.includes('no-cache')
  ) {
    return false;
  }
  if (headerValue(input.headers, 'set-cookie') !== null) return false;
  if (headerValue(input.headers, 'authorization') !== null || input.hasAuthorization) {
    return false;
  }
  return true;
}
