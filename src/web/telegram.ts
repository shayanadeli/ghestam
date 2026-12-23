/**
 * Telegram WebApp bridge (SDK loaded from telegram.org in index.html).
 * Only the small surface the Mini App needs is typed here.
 */

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: { id?: number; first_name?: string; last_name?: string; username?: string };
  };
  colorScheme?: 'light' | 'dark';
  version?: string;
  platform?: string;
  ready: () => void;
  expand: () => void;
  close?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  enableClosingConfirmation?: () => void;
  onEvent?: (event: string, handler: () => void) => void;
  offEvent?: (event: string, handler: () => void) => void;
  HapticFeedback?: {
    impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged?: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

export function telegramApp(): TelegramWebApp | undefined {
  return window.Telegram?.WebApp;
}

/** Raw initData string, or '' when the page is not running inside Telegram. */
export function telegramInitData(): string {
  const app = telegramApp();
  return typeof app?.initData === 'string' ? app.initData : '';
}

export function isTelegramMiniApp(): boolean {
  return telegramInitData().length > 0;
}

/** Called once on boot: tells Telegram the Mini App is ready and expands it. */
export function initTelegram(): void {
  const app = telegramApp();
  if (!app) return;
  try {
    app.ready();
    app.expand();
    app.enableClosingConfirmation?.();
  } catch {
    /* older Telegram clients: ignore */
  }
}

export function haptic(kind: 'success' | 'error' | 'tap' = 'tap'): void {
  const hf = telegramApp()?.HapticFeedback;
  if (!hf) return;
  try {
    if (kind === 'tap') hf.selectionChanged?.();
    else hf.notificationOccurred?.(kind);
  } catch {
    /* ignore */
  }
}
