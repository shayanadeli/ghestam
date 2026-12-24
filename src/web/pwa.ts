/**
 * Safe PWA helpers: guarded Service Worker registration, runtime cache purge
 * on logout/revoke/PIN lock, and the offline status banner.
 * Never throws in unsupported webviews.
 */

const SW_URL = '/sw.js';
const OFFLINE_BANNER_ID = 'ghestam-offline-banner';
const OFFLINE_BANNER_TEXT =
  'شما آفلاین هستید — دسترسی به داده‌های جدید پس از اتصال مجدد فعال می‌شود';

export function serviceWorkerAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  const { protocol, hostname } = window.location;
  return protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';
}

export function registerServiceWorker(): void {
  if (!serviceWorkerAvailable()) return;
  try {
    navigator.serviceWorker
      .register(SW_URL, { scope: '/' })
      .catch(() => {
        /* registration failures (unsupported webview, disabled storage) are non-fatal */
      });
  } catch {
    /* never throw in unsupported webviews */
  }
}

export function clearRuntimeCaches(): void {
  if (!serviceWorkerAvailable()) return;
  try {
    const container = navigator.serviceWorker;
    const send = (worker: ServiceWorker | null | undefined): void => {
      if (!worker) return;
      try {
        worker.postMessage({ type: 'CLEAR_RUNTIME_CACHES' });
      } catch {
        /* worker unavailable */
      }
    };

    if (container.controller) {
      send(container.controller);
      return;
    }

    const ready = container.ready;
    if (ready && typeof ready.then === 'function') {
      ready
        .then((registration) => {
          send(container.controller ?? registration.active);
        })
        .catch(() => {
          /* no active worker */
        });
    }
  } catch {
    /* never throw in unsupported webviews */
  }
}

export function initOfflineBanner(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  if (document.getElementById(OFFLINE_BANNER_ID)) return;

  const banner = document.createElement('div');
  banner.id = OFFLINE_BANNER_ID;
  banner.className = 'offline-banner';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.textContent = OFFLINE_BANNER_TEXT;
  banner.hidden = true;
  document.body.appendChild(banner);

  const sync = (): void => {
    banner.hidden = navigator.onLine !== false;
  };
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  sync();
}
