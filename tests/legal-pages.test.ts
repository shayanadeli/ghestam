import { describe, expect, it } from 'vitest';
import worker from '../src/worker/index';
import type { Env } from '../src/shared/types';

const ORIGIN = 'https://ghestam.example';
const env = { DEV_AUTH_BYPASS: 'false' } as unknown as Env;
const ctx = {
  waitUntil() {},
  passThroughOnException() {},
} as unknown as ExecutionContext;

async function get(path: string, headers: Record<string, string> = {}): Promise<Response> {
  return worker.fetch!(new Request(`${ORIGIN}${path}`, { method: 'GET', headers }), env, ctx);
}

function expectCommonPageContract(res: Response, html: string): void {
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
  expect(res.headers.get('cache-control')).toBe('public, max-age=3600');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  expect(res.headers.get('x-frame-options')).toBe('DENY');
  expect(res.headers.get('set-cookie')).toBeNull();
  expect(html).toContain('<html lang="fa" dir="rtl">');
  expect(html).not.toContain('<script');
  expect(html).not.toMatch(/https?:\/\//i);
}

describe('public Persian legal pages', () => {
  it.each(['/privacy', '/privacy/'])(
    'serves %s without auth with RTL, deletion steps, support handle, and security headers',
    async (path) => {
      const res = await get(path);
      const html = await res.text();

      expectCommonPageContract(res, html);
      expect(html).toContain('سیاست حریم خصوصی قسطم');
      expect(html).toContain('درخواست حذف کامل داده‌ها');
      expect(html).toContain('حذف کامل داده‌ها');
      expect(html).toContain('@ghestmbot');
      expect(html).toContain('دی ۱۴۰۵');
      expect(html).toContain('دسامبر ۲۰۲۶');
      // Data stored, no tracking/ads, minimal permissions, essential cookies only.
      expect(html).toContain('شناسه حساب تلگرام');
      expect(html).toContain('SDK تبلیغاتی');
      expect(html).toContain('مخاطبین، موقعیت مکانی، دوربین یا پیامک');
      expect(html).toContain('هیچ کوکی تبلیغاتی');
      // Cross-links.
      expect(html).toContain('href="/terms"');
      expect(html).toContain('href="/"');
    },
  );

  it.each(['/terms', '/terms/'])(
    'serves %s without auth with RTL, financial disclaimer, and security headers',
    async (path) => {
      const res = await get(path);
      const html = await res.text();

      expectCommonPageContract(res, html);
      expect(html).toContain('قوانین استفاده و سلب مسئولیت مالی قسطم');
      expect(html).toContain('ابزار شخصی برای یادآوری و پیگیری اقساط');
      expect(html).toContain('بانک مرکزی');
      expect(html).toContain('سامانه صیاد');
      expect(html).toContain('جریمه دیرکرد');
      expect(html).toContain('صرفاً بر عهده خود کاربر است');
      expect(html).toContain('بزرگسالان');
      expect(html).toContain('کودکان');
      expect(html).toContain('@ghestmbot');
      expect(html).toContain('دی ۱۴۰۵');
      expect(html).toContain('دسامبر ۲۰۲۶');
      // Cross-links.
      expect(html).toContain('href="/privacy"');
      expect(html).toContain('href="/"');
    },
  );

  it('does not require Authorization or Telegram initData headers and does not depend on DB', async () => {
    for (const path of ['/privacy', '/terms']) {
      const res = await worker.fetch!(new Request(`${ORIGIN}${path}`, { method: 'GET' }), env, ctx);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(res.headers.get('set-cookie')).toBeNull();
    }
  });

  it('keeps existing API routing unaffected', async () => {
    const res = await get('/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(await res.json()).toEqual({ ok: true, devAuthBypass: false });
  });
});
