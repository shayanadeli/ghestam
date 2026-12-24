/**
 * Ghestam Cloudflare Worker entry point.
 * Hono app implementing docs/API_CONTRACT.md (v2 Phase 1) with parity to the
 * original index.js bundle for Telegram bot, reminders, ICS and auth routes.
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import {
  generateInProgressInstallments,
  generateInstallmentDates,
  getTehranNow,
  isValidIsoDate,
} from '../shared/jalali';
import {
  buildMonthlyLoad,
  calculateDebtFreedom,
  RED_MONTH_THRESHOLD,
} from '../shared/analytics';
import { THEME_MAP } from '../shared/persian';
import type { AnalyticsResponse, AppEnv, DbRow, Env, User } from '../shared/types';
import {
  consumeAuthToken,
  createSession,
  DEFAULT_SESSION_TTL_SECONDS,
  extractBearerToken,
  authMiddleware,
  parseCookie,
  peekAuthToken,
  resolveSessionUser,
  SESSION_COOKIE_NAME,
} from './auth';
import {
  getActivePlansAndInstallments,
  getInstallmentsForUser,
  getPlansForUser,
  getUserByLoginToken,
  getUserById,
  getUserPinHash,
  mapUserRow,
  randomToken,
  VALID_COLOR_MODES,
  VALID_PLAN_TYPES,
  VALID_THEMES,
} from './db';
import {
  acceptPlanShare,
  createPlanShare,
  deletePlanShare,
  getAccessibleInstallmentsForUser,
  getAccessiblePlansForUser,
  getInstallmentAccess,
  getInstallmentsForPlan,
  getPlanAccess,
  getPlanOwnerName,
  listPlanShares,
  ShareError,
  stripShareToken,
  withPlanAccess,
  type PlanAccess,
} from './shares';
import { apiError } from './errors';
import { handleIcsFeed } from './ics';
import { LEGAL_PAGE_HEADERS, renderPrivacyPage, renderTermsPage } from './legal-pages';
import { hashPin, normalizePin, verifyPin } from './pin';
import { runHourlyReminders } from './reminders';
import { handleTelegramWebhook } from './telegram';
import { createTelegramClient } from './telegram-api';

const VALID_PROVIDERS = new Set(['bank_loan', 'store', 'digipay', 'snapppay', 'car', 'other']);

function buildSessionCookie(sessionId: string, reqUrl: string, maxAgeSec = 365 * 24 * 3600): string {
  const isHttps = reqUrl.startsWith('https://');
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

function renderWorkerHtmlPage(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
  <style>
    :root { --bg:#F5F2EC; --surface:#FFFFFF; --border:#E4DFD5; --text:#1F2421; --muted:#5F645F; --primary:#1F6F5C; --primary-fg:#FFFFFF; }
    @media (prefers-color-scheme: dark) {
      :root { --bg:#171816; --surface:#20221F; --border:#323530; --text:#ECEAE4; --muted:#A1A39B; --primary:#45A088; --primary-fg:#0F1412; }
    }
    * { box-sizing: border-box; font-family: system-ui, -apple-system, 'Segoe UI', Tahoma, sans-serif; }
    button, input { font-family: inherit; }
  </style>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:var(--bg);color:var(--text);padding:16px">
  <div style="max-width:360px;width:100%;background:var(--surface);border:1px solid var(--border);border-radius:16px;padding:24px;text-align:center">
    ${bodyHtml}
  </div>
</body>
</html>`;
}

async function createBearerSession(
  db: D1Database,
  userId: number,
  ttlSeconds: number = DEFAULT_SESSION_TTL_SECONDS
): Promise<{ token: string; expiresAt: string }> {
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  await db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').bind(token, userId, expiresAt).run();
  return { token, expiresAt };
}

function trimText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

/** Strict JSON integer check: rejects booleans, numeric strings, decimals, NaN and Infinity. */
function isStrictInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/** Reads a JSON request body that must be a plain object; malformed JSON / null / arrays return 400. */
async function readJsonObject(
  c: Context<AppEnv>
): Promise<{ body: Record<string, unknown> } | { response: Response }> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return { response: apiError(c, 400, 'VALIDATION_ERROR', 'فرمت JSON درخواست نامعتبر است.') };
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { response: apiError(c, 400, 'VALIDATION_ERROR', 'بدنه درخواست باید یک شیء JSON باشد.') };
  }
  return { body: raw as Record<string, unknown> };
}

/**
 * Validates a backup timestamp: null/undefined/empty => null; otherwise ISO-8601 UTC (also accepts
 * legacy SQLite `YYYY-MM-DD HH:MM:SS` values and normalizes them to `.000Z`).
 */
function normalizeTimestampField(value: unknown): { ok: true; value: string | null } | { ok: false } {
  if (value === undefined || value === null || value === '') return { ok: true, value: null };
  if (typeof value !== 'string') return { ok: false };
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z?$/.exec(value.trim());
  if (!m) return { ok: false };
  const iso = `${m[1]}T${m[2]}.${(m[3] ?? '').padEnd(3, '0')}Z`;
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return { ok: false };
  if (new Date(time).toISOString() !== iso) return { ok: false };
  return { ok: true, value: iso };
}

async function loadPlansAndInstallments(db: D1Database, userId: number) {
  const [plans, installments] = await Promise.all([
    getAccessiblePlansForUser(db, userId),
    getAccessibleInstallmentsForUser(db, userId),
  ]);
  return { plans, installments };
}

function parsePositiveId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

async function decoratePlanForAccess(db: D1Database, access: PlanAccess) {
  const ownerName = access.role === 'owner' ? null : await getPlanOwnerName(db, access.plan);
  return withPlanAccess(access.plan, access.role, access.share?.share_ratio, ownerName);
}

function shareErrorResponse(c: Context<AppEnv>, err: ShareError): Response {
  return apiError(c, err.status as 400 | 403 | 404 | 409, err.code, err.message);
}

function createApp() {
  const app = new Hono<AppEnv>();

  app.onError((err, c) => {
    // Never log or return request bodies, credentials, or stack traces.
    console.error('Unhandled worker error:', err instanceof Error ? err.name : 'unknown');
    if (c.req.path.startsWith('/api/')) {
      return apiError(c, 500, 'INTERNAL_ERROR', 'خطای غیرمنتظره‌ای در سرور رخ داد. لطفاً دوباره تلاش کنید.');
    }
    return c.text('Internal Server Error', 500);
  });

  app.notFound((c) => {
    if (c.req.path.startsWith('/api/')) {
      return apiError(c, 404, 'NOT_FOUND', 'مسیر مورد نظر پیدا نشد.');
    }
    return c.text('Not Found', 404);
  });

  app.get('/api/health', (c) => {
    return c.json({
      ok: true,
      devAuthBypass: c.env.DEV_AUTH_BYPASS === 'true',
    });
  });

  // Public legal pages (no auth) for app-store compliance; served before SPA fallback.
  const legalPageResponse = (html: string) =>
    new Response(html, { status: 200, headers: LEGAL_PAGE_HEADERS });
  app.get('/privacy', () => legalPageResponse(renderPrivacyPage()));
  app.get('/privacy/', () => legalPageResponse(renderPrivacyPage()));
  app.get('/terms', () => legalPageResponse(renderTermsPage()));
  app.get('/terms/', () => legalPageResponse(renderTermsPage()));

  app.post('/telegram/webhook', (c) => handleTelegramWebhook(c));

  app.get('/ics/:token', (c) => handleIcsFeed(c));

  app.get('/u/:token/manifest.webmanifest', async (c) => {
    const token = (c.req.param('token') ?? '').trim();
    if (!/^[a-f0-9]{32,}$/i.test(token)) {
      return c.text('Not Found', 404, {
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      });
    }
    const user = await getUserByLoginToken(c.env.DB, token);
    if (!user) {
      return c.text('Not Found', 404, {
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      });
    }
    const themeMeta = THEME_MAP[user.theme];
    const isDarkPref = user.color_mode === 'dark';
    const manifest = {
      name: 'قسطم — مدیریت اقساط شخصی',
      short_name: 'قسطم',
      description: 'مدیریت هوشمند اقساط، وام‌ها و خریدهای قسطی با تقویم شمسی',
      start_url: `/u/${token}`,
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      dir: 'rtl',
      lang: 'fa',
      background_color: isDarkPref ? themeMeta.darkBg : themeMeta.lightBg,
      theme_color: isDarkPref ? themeMeta.darkBg : themeMeta.lightPrimary,
      icons: [
        {
          src: '/icons/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any maskable',
        },
        {
          src: '/icons/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any maskable',
        },
      ],
    };
    return new Response(JSON.stringify(manifest), {
      status: 200,
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      },
    });
  });

  app.get('/u/:token', async (c) => {
    const token = (c.req.param('token') ?? '').trim();
    const user = /^[a-f0-9]{32,}$/i.test(token) ? await getUserByLoginToken(c.env.DB, token) : null;
    if (!user) {
      return new Response(
        renderWorkerHtmlPage(
          'قسطم',
          `<h1 style="margin:0 0 8px;font-size:18px;font-weight:700">لینک ورود معتبر نیست</h1>
           <p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.7">این لینک باطل شده یا اشتباه است. برای دریافت لینک جدید در ربات تلگرام دستور /link را بفرستید.</p>`
        ),
        {
          status: 401,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
          },
        }
      );
    }
    const sessionId = await createSession(c.env.DB, user.id, 365 * 24 * 3600);
    const cookieHeader = buildSessionCookie(sessionId, c.req.url, 365 * 24 * 3600);
    let html = '';
    if (c.env.ASSETS) {
      const assetReq = new Request(new URL('/', c.req.url).toString(), {
        headers: { Accept: 'text/html' },
      });
      const assetRes = await c.env.ASSETS.fetch(assetReq);
      if (assetRes.ok) {
        html = await assetRes.text();
        html = html
          .replace('href="/manifest.webmanifest"', `href="/u/${token}/manifest.webmanifest"`)
          .replace('<html lang="fa" dir="rtl">', `<html lang="fa" dir="rtl" data-palette="${user.theme}">`);
      }
    }
    if (!html) {
      html = renderWorkerHtmlPage(
        'قسطم',
        `<h1 style="margin:0 0 8px;font-size:18px;font-weight:700">قسطم</h1>
         <p style="margin:0;font-size:13px;color:#94a3b8">در حال ورود...</p>
         <link rel="manifest" href="/u/${token}/manifest.webmanifest">`
      );
    }
    return new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Set-Cookie': cookieHeader,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      },
    });
  });

  app.get('/auth/link', async (c) => {
    const token = (c.req.query('token') ?? '').trim();
    if (!/^[a-f0-9]+$/i.test(token)) {
      return c.html(
        renderWorkerHtmlPage(
          'قسطم',
          `<h1 style="margin:0 0 8px;font-size:18px">لینک ورود نامعتبر است</h1><p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.7">لطفاً دوباره در ربات تلگرام دستور /link را بفرستید.</p>`
        ),
        400
      );
    }
    const isValid = await peekAuthToken(c.env.DB, token);
    if (!isValid) {
      return c.html(
        renderWorkerHtmlPage(
          'قسطم',
          `<h1 style="margin:0 0 8px;font-size:18px">لینک منقضی یا مصرف‌شده</h1><p style="margin:0;font-size:13px;color:#94a3b8;line-height:1.7">این لینک قبلاً استفاده شده یا بیش از ۱۰ دقیقه از ساختش گذشته است. دوباره در ربات /link بزنید.</p>`
        ),
        401
      );
    }
    return c.html(
      renderWorkerHtmlPage(
        'ورود به قسطم',
        `<h1 style="margin:0 0 8px;font-size:20px;font-weight:700">ورود به قسطم</h1>
         <p style="margin:0 0 20px;font-size:13px;color:#94a3b8;line-height:1.7">برای ورود به نسخه وب و PWA روی دکمه زیر بزنید.</p>
         <form method="POST" action="/auth/link">
           <input type="hidden" name="token" value="${token}">
           <button type="submit" style="width:100%;padding:12px 16px;border:0;border-radius:12px;background:#059669;color:#fff;font-size:14px;font-weight:700;cursor:pointer">
             ورود به قسطم
           </button>
         </form>`
      ),
      200
    );
  });

  app.post('/auth/link', async (c) => {
    let token = (c.req.query('token') ?? '').trim();
    if (!token) {
      const contentType = c.req.header('Content-Type') ?? '';
      if (contentType.includes('application/json')) {
        const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
        token = typeof body?.token === 'string' ? body.token.trim() : '';
      } else {
        const form = (await c.req.parseBody().catch(() => ({}))) as Record<string, unknown>;
        if (typeof form.token === 'string') {
          token = form.token.trim();
        }
      }
    }
    if (!/^[a-f0-9]+$/i.test(token)) {
      return c.text('لینک ورود نامعتبر است.', 400);
    }
    const userId = await consumeAuthToken(c.env.DB, token);
    if (!userId) {
      return c.text('این لینک منقضی شده یا قبلاً استفاده شده است. دوباره در ربات /link بزنید.', 401);
    }
    const sessionId = await createSession(c.env.DB, userId);
    return new Response(null, {
      status: 302,
      headers: {
        Location: '/',
        'Set-Cookie': buildSessionCookie(sessionId, c.req.url),
      },
    });
  });

  app.post('/auth/dev-login', async (c) => {
    if (c.env.DEV_AUTH_BYPASS !== 'true') {
      return c.json({ error: 'Not Found' }, 404);
    }
    const body = await c.req.json().catch(() => ({}));
    const userId = Number.isInteger(body?.userId) && body.userId > 0 ? Number(body.userId) : 1;
    const user = await getUserById(c.env.DB, userId);
    if (!user) {
      return c.json({ error: 'کاربر تست پیدا نشد. ابتدا seed.sql را اجرا کنید.' }, 404);
    }
    const sessionId = await createSession(c.env.DB, user.id);
    return c.json(
      { user },
      200,
      { 'Set-Cookie': buildSessionCookie(sessionId, c.req.url) }
    );
  });

  app.post('/auth/logout', async (c) => {
    const sessionId = parseCookie(c.req.header('Cookie'), SESSION_COOKIE_NAME);
    if (sessionId) {
      await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionId).run();
    }
    return c.json(
      { ok: true },
      200,
      { 'Set-Cookie': buildSessionCookie('', c.req.url, 0) }
    );
  });

  // Public: exchange a permanent login token / one-time auth token / existing session for a Bearer session.
  app.use('/api/auth/token', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  app.post('/api/auth/token', async (c) => {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const rawLogin = body?.login_token;
    const rawAuth = body?.auth_token;
    const hasLogin = rawLogin !== undefined && rawLogin !== null && rawLogin !== '';
    const hasAuth = rawAuth !== undefined && rawAuth !== null && rawAuth !== '';

    if (hasLogin && hasAuth) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'فقط یکی از login_token یا auth_token را ارسال کنید.');
    }

    let userId: number | null = null;
    if (hasLogin) {
      if (typeof rawLogin !== 'string' || !/^[a-f0-9]{32,}$/i.test(rawLogin)) {
        return apiError(c, 400, 'INVALID_TOKEN', 'فرمت توکن ورود نامعتبر است.');
      }
      const user = await getUserByLoginToken(c.env.DB, rawLogin);
      if (!user) {
        return apiError(c, 401, 'INVALID_CREDENTIALS', 'توکن ورود نامعتبر یا منقضی شده است.');
      }
      userId = user.id;
    } else if (hasAuth) {
      if (typeof rawAuth !== 'string') {
        return apiError(c, 400, 'INVALID_TOKEN', 'فرمت توکن ورود نامعتبر است.');
      }
      userId = await consumeAuthToken(c.env.DB, rawAuth);
      if (!userId) {
        return apiError(c, 401, 'INVALID_CREDENTIALS', 'توکن ورود نامعتبر یا منقضی شده است.');
      }
    } else {
      const bearer = extractBearerToken(c.req.header('Authorization'));
      const cookie = parseCookie(c.req.header('Cookie'), SESSION_COOKIE_NAME);
      const resolved = await resolveSessionUser(c.env.DB, bearer, cookie);
      if (!resolved) {
        return apiError(c, 401, 'UNAUTHORIZED', 'لطفاً از طریق ربات تلگرام یا لینک ورود وارد شوید.');
      }
      userId = resolved.user.id;
    }

    const issued = await createBearerSession(c.env.DB, userId);
    const user = await getUserById(c.env.DB, userId);
    if (!user) {
      return apiError(c, 401, 'INVALID_CREDENTIALS', 'کاربر پیدا نشد.');
    }
    return c.json(
      {
        token: issued.token,
        token_type: 'Bearer',
        expires_at: issued.expiresAt,
        user,
      },
      200,
      { 'Cache-Control': 'no-store' }
    );
  });

  // Authenticated API: never cache.
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  app.use('/api/*', authMiddleware);

  app.post('/api/auth/revoke', async (c) => {
    const sessionId = c.get('sessionId');
    if (!sessionId) {
      return apiError(c, 401, 'UNAUTHORIZED', 'نشستی برای ابطال یافت نشد.');
    }
    const res = await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionId).run();
    if ((res.meta.changes ?? 0) === 0) {
      return apiError(c, 401, 'UNAUTHORIZED', 'نشست معتبر نیست.');
    }
    if (c.get('authMethod') === 'cookie') {
      c.header('Set-Cookie', buildSessionCookie('', c.req.url, 0));
    }
    return c.json({ ok: true });
  });

  app.post('/api/auth/verify-pin', async (c) => {
    const user = c.get('user');
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const stored = await getUserPinHash(c.env.DB, user.id);
    if (!stored) {
      return c.json({ valid: true });
    }
    const valid = await verifyPin(body?.pin, stored);
    return c.json({ valid });
  });

  app.get('/api/me', (c) => {
    return c.json({
      user: c.get('user'),
      devAuthBypass: c.env.DEV_AUTH_BYPASS === 'true',
    });
  });

  app.get('/api/plans', async (c) => {
    const user = c.get('user');
    const data = await loadPlansAndInstallments(c.env.DB, user.id);
    return c.json(data);
  });

  app.get('/api/plans/:id', async (c) => {
    const user = c.get('user');
    const planId = parsePositiveId(c.req.param('id'));
    if (!planId) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه نامعتبر');
    }
    const access = await getPlanAccess(c.env.DB, planId, user.id);
    if (!access) {
      return apiError(c, 404, 'NOT_FOUND', 'پلن پیدا نشد.');
    }
    const plan = await decoratePlanForAccess(c.env.DB, access);
    const installments = await getInstallmentsForPlan(c.env.DB, planId);
    return c.json({ plan, plans: [plan], installments });
  });

  // --- Shared plans (RBAC + invite tokens) ---

  app.post('/api/plans/:id/shares', async (c) => {
    const user = c.get('user');
    const planId = parsePositiveId(c.req.param('id'));
    if (!planId) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه نامعتبر');
    }
    const access = await getPlanAccess(c.env.DB, planId, user.id);
    if (!access) {
      return apiError(c, 404, 'NOT_FOUND', 'پلن پیدا نشد.');
    }
    if (access.role !== 'owner') {
      return apiError(c, 403, 'FORBIDDEN', 'فقط مالک پلن می‌تواند عضو جدید اضافه کند.');
    }
    const parsed = await readJsonObject(c);
    if ('response' in parsed) return parsed.response;
    const body = parsed.body;
    try {
      const share = await createPlanShare(c.env.DB, planId, {
        member_label: body.member_label,
        share_ratio: body.share_ratio,
        role: body.role,
      });
      const origin = new URL(c.req.url).origin;
      const share_url = `${origin}/share/${encodeURIComponent(share.share_token ?? '')}`;
      const full = { ...share, share_url };
      return c.json({ ...full, share: full }, 201);
    } catch (err) {
      if (err instanceof ShareError) return shareErrorResponse(c, err);
      throw err;
    }
  });

  app.get('/api/plans/:id/shares', async (c) => {
    const user = c.get('user');
    const planId = parsePositiveId(c.req.param('id'));
    if (!planId) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه نامعتبر');
    }
    const access = await getPlanAccess(c.env.DB, planId, user.id);
    if (!access) {
      return apiError(c, 404, 'NOT_FOUND', 'پلن پیدا نشد.');
    }
    if (access.role === 'viewer') {
      return apiError(c, 403, 'FORBIDDEN', 'نقش نمایش‌دهنده اجازه دیدن اعضای اشتراک را ندارد.');
    }
    const shares = await listPlanShares(c.env.DB, planId);
    const origin = new URL(c.req.url).origin;
    const shaped =
      access.role === 'owner'
        ? shares.map((share) => ({
            ...share,
            share_url: `${origin}/share/${encodeURIComponent(share.share_token ?? '')}`,
          }))
        : shares.map((share) => stripShareToken(share));
    return c.json({ shares: shaped });
  });

  app.delete('/api/plans/:id/shares/:shareId', async (c) => {
    const user = c.get('user');
    const planId = parsePositiveId(c.req.param('id'));
    const shareId = parsePositiveId(c.req.param('shareId'));
    if (!planId || !shareId) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه نامعتبر');
    }
    const access = await getPlanAccess(c.env.DB, planId, user.id);
    if (!access) {
      return apiError(c, 404, 'NOT_FOUND', 'پلن پیدا نشد.');
    }
    if (access.role !== 'owner') {
      return apiError(c, 403, 'FORBIDDEN', 'فقط مالک پلن می‌تواند عضو اشتراک را حذف کند.');
    }
    const removed = await deletePlanShare(c.env.DB, planId, shareId);
    if (!removed) {
      return apiError(c, 404, 'NOT_FOUND', 'عضو اشتراک پیدا نشد.');
    }
    return c.json({ ok: true });
  });

  app.post('/api/shares/:token/accept', async (c) => {
    const user = c.get('user');
    const token = c.req.param('token') ?? '';
    try {
      const result = await acceptPlanShare(c.env.DB, token, user.id);
      const ownerName = await getPlanOwnerName(c.env.DB, result.plan);
      const plan = withPlanAccess(result.plan, result.share.role, result.share.share_ratio, ownerName);
      return c.json({
        share: stripShareToken(result.share),
        plan,
        already_member: result.already_member,
      });
    } catch (err) {
      if (err instanceof ShareError) return shareErrorResponse(c, err);
      throw err;
    }
  });

  app.get('/api/analytics', async (c) => {
    const user = c.get('user');
    const { plans, installments } = await getActivePlansAndInstallments(c.env.DB, user.id);
    const todayIso = getTehranNow().isoDate;
    const monthlyIncome = user.monthly_income;
    const months = buildMonthlyLoad(installments, monthlyIncome, todayIso);
    const freedom = calculateDebtFreedom(plans, installments, todayIso);
    const response: AnalyticsResponse = {
      generated_at: new Date().toISOString(),
      today_iso: todayIso,
      monthly_income: monthlyIncome,
      red_month_threshold: RED_MONTH_THRESHOLD,
      months,
      freedom,
    };
    return c.json(response);
  });

  app.post('/api/plans', async (c) => {
    const user = c.get('user');
    const parsed = await readJsonObject(c);
    if ('response' in parsed) return parsed.response;
    const body = parsed.body;
    const anchorDate =
      body.next_due_date !== undefined && body.next_due_date !== null && body.next_due_date !== ''
        ? body.next_due_date
        : body.first_due_date;
    if (typeof body.title !== 'string' || !body.title.trim() || !anchorDate) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'عنوان و تاریخ قسط الزامی است.');
    }
    const cleanTitle = body.title.trim();
    if (cleanTitle.length > 120) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'عنوان قسط نباید بیشتر از ۱۲۰ کاراکتر باشد.');
    }
    if (typeof anchorDate !== 'string' || !isValidIsoDate(anchorDate)) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'فرمت تاریخ نامعتبر است.');
    }
    const nextDueDate = anchorDate;

    let planType: 'installment' | 'check' | 'single' = 'installment';
    if (body.plan_type !== undefined && body.plan_type !== null) {
      if (typeof body.plan_type !== 'string' || !VALID_PLAN_TYPES.has(body.plan_type)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'نوع پلن نامعتبر است.');
      }
      planType = body.plan_type as 'installment' | 'check' | 'single';
    }

    const provider = typeof body.provider === 'string' && VALID_PROVIDERS.has(body.provider) ? body.provider : 'other';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
    const sayadiId = trimText(body.sayadi_id, 32);
    const recipientName = trimText(body.recipient_name, 120);
    const paymentInfo = trimText(body.payment_info, 500);

    let count: number;
    let paidCount: number;
    let interval: number;

    if (planType === 'check' || planType === 'single') {
      if (body.installment_count !== undefined && body.installment_count !== null) {
        if (!isStrictInt(body.installment_count) || body.installment_count !== 1) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'برای پلن تک‌قسطی، تعداد اقساط باید ۱ باشد.');
        }
      }
      if (body.paid_count !== undefined && body.paid_count !== null) {
        if (!isStrictInt(body.paid_count) || body.paid_count !== 0) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'در پلن تک‌قسطی، تعداد پرداخت‌شده باید صفر باشد.');
        }
      }
      if (body.interval_months !== undefined && body.interval_months !== null) {
        if (!isStrictInt(body.interval_months) || body.interval_months !== 1) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'برای پلن تک‌قسطی، فاصله اقساط باید ۱ ماه باشد.');
        }
      }
      if (body.remaining_amounts !== undefined && body.remaining_amounts !== null) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'مبالغ سفارشی فقط برای پلن اقساطی مجاز است.');
      }
      count = 1;
      paidCount = 0;
      interval = 1;
    } else {
      if (!isStrictInt(body.installment_count)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'تعداد کل اقساط باید بین ۱ تا ۱۲۰ باشد.');
      }
      count = body.installment_count;
      if (count < 1 || count > 120) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'تعداد کل اقساط باید بین ۱ تا ۱۲۰ باشد.');
      }
      paidCount = 0;
      if (body.paid_count !== undefined && body.paid_count !== null) {
        if (!isStrictInt(body.paid_count) || body.paid_count < 0) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'تعداد پرداخت‌شده نمی‌تواند منفی باشد.');
        }
        paidCount = body.paid_count;
      }
      if (paidCount >= count) {
        return apiError(
          c,
          400,
          'VALIDATION_ERROR',
          'این قسط تموم شده! تعداد پرداخت‌شده باید از تعداد کل قسط‌ها کمتر باشد.'
        );
      }
      interval = 1;
      if (body.interval_months !== undefined && body.interval_months !== null) {
        if (!isStrictInt(body.interval_months) || body.interval_months < 1 || body.interval_months > 12) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'فاصله اقساط باید بین ۱ تا ۱۲ ماه باشد.');
        }
        interval = body.interval_months;
      }
    }

    if (!isStrictInt(body.default_amount) || body.default_amount <= 0) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'مبلغ قسط باید عدد صحیح بزرگ‌تر از صفر باشد.');
    }
    const amount = body.default_amount;

    const generated = generateInProgressInstallments({
      nextDueIso: nextDueDate,
      totalCount: count,
      paidCount,
      intervalMonths: interval,
    });

    let customRemaining: number[] | null = null;
    if (body.remaining_amounts !== undefined && body.remaining_amounts !== null) {
      if (!Array.isArray(body.remaining_amounts)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'مبالغ سفارشی باید آرایه‌ای از اعداد صحیح باشد.');
      }
      for (const a of body.remaining_amounts) {
        if (!isStrictInt(a) || a <= 0) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'مبلغ همه اقساط باید بیشتر از صفر باشد.');
        }
      }
      customRemaining = body.remaining_amounts;
    }

    const planRes = await c.env.DB.prepare(
      `INSERT INTO plans (user_id, title, provider, plan_type, sayadi_id, recipient_name, payment_info,
                          installment_count, first_due_date, interval_months, default_amount, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        user.id,
        cleanTitle,
        provider,
        planType,
        sayadiId,
        recipientName,
        paymentInfo,
        count,
        generated.firstDueDate,
        interval,
        amount,
        note
      )
      .run();
    const planId = Number(planRes.meta.last_row_id);
    const stmts = generated.all.map((slot, idx) => {
      const remainingIdx = idx - paidCount;
      const slotAmount =
        remainingIdx >= 0 && customRemaining && customRemaining[remainingIdx] !== undefined
          ? customRemaining[remainingIdx]
          : amount;
      return c.env.DB.prepare('INSERT INTO installments (plan_id, due_date, amount, paid_at) VALUES (?, ?, ?, ?)').bind(
        planId,
        slot.due_date,
        slotAmount,
        slot.paid_at
      );
    });
    if (stmts.length > 0) {
      await c.env.DB.batch(stmts);
    }
    const data = await loadPlansAndInstallments(c.env.DB, user.id);
    return c.json({ planId, ...data }, 201);
  });

  app.patch('/api/plans/:id', async (c) => {
    const user = c.get('user');
    const planId = Number(c.req.param('id'));
    if (!Number.isInteger(planId) || planId <= 0) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه نامعتبر');
    }
    const access = await getPlanAccess(c.env.DB, planId, user.id);
    if (!access) {
      return apiError(c, 404, 'NOT_FOUND', 'پلن پیدا نشد.');
    }
    if (access.role === 'viewer') {
      return apiError(c, 403, 'FORBIDDEN', 'نقش نمایش‌دهنده اجازه ویرایش پلن را ندارد.');
    }
    const parsed = await readJsonObject(c);
    if ('response' in parsed) return parsed.response;
    const body = parsed.body;
    const updates: string[] = [];
    const values: unknown[] = [];

    if (body.title !== undefined) {
      if (typeof body.title !== 'string' || !body.title.trim()) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'عنوان طرح نمی‌تواند خالی باشد.');
      }
      const title = body.title.trim();
      if (title.length > 120) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'عنوان قسط نباید بیشتر از ۱۲۰ کاراکتر باشد.');
      }
      updates.push('title = ?');
      values.push(title);
    }
    if (typeof body.provider === 'string' && VALID_PROVIDERS.has(body.provider)) {
      updates.push('provider = ?');
      values.push(body.provider);
    }
    if (body.note !== undefined) {
      if (typeof body.note !== 'string') {
        return apiError(c, 400, 'VALIDATION_ERROR', 'یادداشت طرح نامعتبر است.');
      }
      updates.push('note = ?');
      values.push(body.note.trim().slice(0, 500));
    }
    if (body.archived !== undefined) {
      if (typeof body.archived !== 'boolean') {
        return apiError(c, 400, 'VALIDATION_ERROR', 'وضعیت بایگانی نامعتبر است.');
      }
      updates.push('archived = ?');
      values.push(body.archived ? 1 : 0);
    }
    if (body.plan_type !== undefined && body.plan_type !== null) {
      if (typeof body.plan_type !== 'string' || !VALID_PLAN_TYPES.has(body.plan_type)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'نوع پلن نامعتبر است.');
      }
      updates.push('plan_type = ?');
      values.push(body.plan_type);
    }
    if (body.sayadi_id !== undefined) {
      if (typeof body.sayadi_id !== 'string') {
        return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه صیادی نامعتبر است.');
      }
      updates.push('sayadi_id = ?');
      values.push(body.sayadi_id.trim().slice(0, 32));
    }
    if (body.recipient_name !== undefined) {
      if (typeof body.recipient_name !== 'string') {
        return apiError(c, 400, 'VALIDATION_ERROR', 'نام دریافت‌کننده نامعتبر است.');
      }
      updates.push('recipient_name = ?');
      values.push(body.recipient_name.trim().slice(0, 120));
    }
    if (body.payment_info !== undefined) {
      if (typeof body.payment_info !== 'string') {
        return apiError(c, 400, 'VALIDATION_ERROR', 'اطلاعات پرداخت نامعتبر است.');
      }
      updates.push('payment_info = ?');
      values.push(body.payment_info.trim().slice(0, 500));
    }

    if (updates.length > 0) {
      values.push(planId);
      await c.env.DB.prepare(`UPDATE plans SET ${updates.join(', ')} WHERE id = ?`)
        .bind(...values)
        .run();
    }
    const data = await loadPlansAndInstallments(c.env.DB, user.id);
    return c.json(data);
  });

  app.delete('/api/plans/:id', async (c) => {
    const user = c.get('user');
    const planId = Number(c.req.param('id'));
    if (!Number.isInteger(planId) || planId <= 0) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه نامعتبر');
    }
    const access = await getPlanAccess(c.env.DB, planId, user.id);
    if (!access) {
      return apiError(c, 404, 'NOT_FOUND', 'پلن پیدا نشد.');
    }
    if (access.role !== 'owner') {
      return apiError(c, 403, 'FORBIDDEN', 'فقط مالک پلن می‌تواند پلن را حذف کند.');
    }
    const res = await c.env.DB.prepare('DELETE FROM plans WHERE id = ? AND user_id = ?').bind(planId, user.id).run();
    if ((res.meta.changes ?? 0) === 0) {
      return apiError(c, 404, 'NOT_FOUND', 'پلن پیدا نشد.');
    }
    const data = await loadPlansAndInstallments(c.env.DB, user.id);
    return c.json(data);
  });

  app.patch('/api/installments/:id', async (c) => {
    const user = c.get('user');
    const instId = Number(c.req.param('id'));
    if (!Number.isInteger(instId) || instId <= 0) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه نامعتبر');
    }
    const access = await getInstallmentAccess(c.env.DB, instId, user.id);
    if (!access) {
      return apiError(c, 404, 'NOT_FOUND', 'قسط پیدا نشد.');
    }
    if (access.role === 'viewer') {
      return apiError(c, 403, 'FORBIDDEN', 'نقش نمایش‌دهنده اجازه ویرایش قسط را ندارد.');
    }
    const owned = access.installment;
    const parsed = await readJsonObject(c);
    if ('response' in parsed) return parsed.response;
    const body = parsed.body;
    const updates: string[] = [];
    const values: unknown[] = [];

    if (body.amount !== undefined) {
      if (!isStrictInt(body.amount) || body.amount <= 0) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'مبلغ باید بیشتر از صفر باشد.');
      }
      updates.push('amount = ?');
      values.push(body.amount);
    }
    if (body.due_date !== undefined) {
      if (typeof body.due_date !== 'string' || !isValidIsoDate(body.due_date)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'فرمت تاریخ سررسید نامعتبر است.');
      }
      updates.push('due_date = ?');
      values.push(body.due_date);
    }
    if (body.paid !== undefined && typeof body.paid !== 'boolean') {
      return apiError(c, 400, 'VALIDATION_ERROR', 'وضعیت پرداخت نامعتبر است.');
    }
    let justPaid = false;
    if (typeof body.paid === 'boolean') {
      if (body.paid) {
        updates.push('paid_at = COALESCE(paid_at, ?)', 'snoozed_until = NULL');
        values.push(new Date().toISOString());
        if (!owned.paid_at) justPaid = true;
      } else {
        updates.push('paid_at = NULL');
      }
    }
    if (body.receipt_note !== undefined) {
      if (typeof body.receipt_note !== 'string') {
        return apiError(c, 400, 'VALIDATION_ERROR', 'یادداشت رسید نامعتبر است.');
      }
      updates.push('receipt_note = ?');
      values.push(body.receipt_note.trim().slice(0, 500));
    }
    if (body.receipt_file_id !== undefined) {
      if (body.receipt_file_id === null) {
        updates.push('receipt_file_id = NULL');
      } else if (typeof body.receipt_file_id === 'string') {
        const fileId = body.receipt_file_id.trim().slice(0, 256);
        updates.push('receipt_file_id = ?');
        values.push(fileId || null);
      } else {
        return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه فایل رسید نامعتبر است.');
      }
    }

    if (updates.length > 0) {
      values.push(instId);
      await c.env.DB.prepare(`UPDATE installments SET ${updates.join(', ')} WHERE id = ?`)
        .bind(...values)
        .run();
    }
    let planCompleted = false;
    if (justPaid) {
      const rem = await c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM installments WHERE plan_id = ? AND paid_at IS NULL')
        .bind(owned.plan_id)
        .first();
      planCompleted = Boolean(rem && Number((rem as DbRow).cnt) === 0);
    }
    const data = await loadPlansAndInstallments(c.env.DB, user.id);
    return c.json({
      ...data,
      planCompleted,
      completedPlanTitle: planCompleted ? owned.plan_title : null,
    });
  });

  app.patch('/api/settings', async (c) => {
    const user = c.get('user');
    const parsed = await readJsonObject(c);
    if ('response' in parsed) return parsed.response;
    const body = parsed.body;
    const updates: string[] = [];
    const values: unknown[] = [];

    if (body.theme !== undefined) {
      if (typeof body.theme !== 'string' || !VALID_THEMES.has(body.theme)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'تم انتخابی معتبر نیست.');
      }
      updates.push('theme = ?');
      values.push(body.theme);
    }
    if (body.color_mode !== undefined) {
      if (typeof body.color_mode !== 'string' || !VALID_COLOR_MODES.has(body.color_mode)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'حالت نمایش معتبر نیست.');
      }
      updates.push('color_mode = ?');
      values.push(body.color_mode);
    }
    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || !body.name.trim()) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'نام نمی‌تواند خالی باشد.');
      }
      updates.push('name = ?');
      values.push(body.name.trim());
    }
    if (body.monthly_income === null) {
      updates.push('monthly_income = NULL');
    } else if (body.monthly_income !== undefined) {
      if (!isStrictInt(body.monthly_income) || body.monthly_income < 0) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'درآمد ماهانه نامعتبر است.');
      }
      updates.push('monthly_income = ?');
      values.push(body.monthly_income);
    }
    if (body.remind_days !== undefined) {
      if (!Array.isArray(body.remind_days)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'روزهای یادآوری نامعتبر است.');
      }
      // Legacy parity: invalid entries are filtered, duplicate days deduped, sorted descending.
      const cleanDays = Array.from(
        new Set(
          body.remind_days
            .map(Number)
            .filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 30)
        )
      ).sort((a, b) => b - a);
      updates.push('remind_days = ?');
      values.push(JSON.stringify(cleanDays));
    }
    if (body.remind_hour !== undefined) {
      if (!isStrictInt(body.remind_hour) || body.remind_hour < 0 || body.remind_hour > 23) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'ساعت یادآوری باید بین ۰ تا ۲۳ باشد.');
      }
      updates.push('remind_hour = ?');
      values.push(body.remind_hour);
    }
    if (body.weekly_summary !== undefined) {
      if (typeof body.weekly_summary !== 'boolean') {
        return apiError(c, 400, 'VALIDATION_ERROR', 'تنظیم خلاصه هفتگی نامعتبر است.');
      }
      updates.push('weekly_summary = ?');
      values.push(body.weekly_summary ? 1 : 0);
    }
    if (body.overdue_reminder !== undefined) {
      if (typeof body.overdue_reminder !== 'boolean') {
        return apiError(c, 400, 'VALIDATION_ERROR', 'تنظیم یادآوری معوق نامعتبر است.');
      }
      updates.push('overdue_reminder = ?');
      values.push(body.overdue_reminder ? 1 : 0);
    }

    if (updates.length > 0) {
      values.push(user.id);
      await c.env.DB.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`)
        .bind(...values)
        .run();
    }
    const updated = await getUserById(c.env.DB, user.id);
    return c.json({ user: updated });
  });

  app.post('/api/settings/pin', async (c) => {
    const user = c.get('user');
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const pin = normalizePin(body?.pin);
    if (!pin) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'رمز باید بین ۴ تا ۸ رقم باشد.');
    }
    const stored = await getUserPinHash(c.env.DB, user.id);
    if (stored) {
      const currentRaw = body?.current_pin;
      if (currentRaw === undefined || currentRaw === null || String(currentRaw).trim() === '') {
        return apiError(c, 403, 'PIN_REQUIRED', 'برای تغییر رمز، رمز فعلی را وارد کنید.');
      }
      const ok = await verifyPin(currentRaw, stored);
      if (!ok) {
        return apiError(c, 403, 'PIN_INVALID', 'رمز فعلی اشتباه است.');
      }
    }
    const newHash = await hashPin(pin);
    await c.env.DB.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').bind(newHash, user.id).run();
    return c.json({ ok: true, pin_enabled: true });
  });

  app.delete('/api/settings/pin', async (c) => {
    const user = c.get('user');
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    const stored = await getUserPinHash(c.env.DB, user.id);
    if (stored) {
      const currentRaw = body?.current_pin;
      if (currentRaw === undefined || currentRaw === null || String(currentRaw).trim() === '') {
        return apiError(c, 403, 'PIN_REQUIRED', 'برای حذف رمز، رمز فعلی را وارد کنید.');
      }
      const ok = await verifyPin(currentRaw, stored);
      if (!ok) {
        return apiError(c, 403, 'PIN_INVALID', 'رمز فعلی اشتباه است.');
      }
      await c.env.DB.prepare('UPDATE users SET pin_hash = NULL WHERE id = ?').bind(user.id).run();
    }
    return c.json({ ok: true, pin_enabled: false });
  });

  app.post('/api/ics/regenerate', async (c) => {
    const user = c.get('user');
    const newToken = randomToken(16);
    await c.env.DB.prepare('UPDATE users SET ics_token = ? WHERE id = ?').bind(newToken, user.id).run();
    return c.json({ ics_token: newToken });
  });

  app.post('/api/login-link/regenerate', async (c) => {
    const user = c.get('user');
    const newToken = randomToken(24);
    await c.env.DB.prepare('UPDATE users SET login_token = ? WHERE id = ?').bind(newToken, user.id).run();
    return c.json({ login_token: newToken });
  });

  app.get('/api/backup/export', async (c) => {
    const user = c.get('user');
    const [plans, installments] = await Promise.all([
      getPlansForUser(c.env.DB, user.id),
      getInstallmentsForUser(c.env.DB, user.id),
    ]);
    return c.json({
      version: 2,
      exported_at: new Date().toISOString(),
      settings: {
        monthly_income: user.monthly_income,
        remind_days: user.remind_days,
        remind_hour: user.remind_hour,
        weekly_summary: user.weekly_summary,
        overdue_reminder: user.overdue_reminder,
        theme: user.theme,
        color_mode: user.color_mode,
      },
      plans: plans.map((p) => ({
        ...p,
        installments: installments
          .filter((i) => i.plan_id === p.id)
          .map((i) => ({
            due_date: i.due_date,
            amount: i.amount,
            paid_at: i.paid_at,
            receipt_note: i.receipt_note,
            receipt_file_id: i.receipt_file_id,
          })),
      })),
    });
  });

  app.post('/api/backup/import', async (c) => {
    const user = c.get('user');
    const parsedBody = await readJsonObject(c);
    if ('response' in parsedBody) return parsedBody.response;
    const body = parsedBody.body;
    const rawPlans = body.plans;
    if (!Array.isArray(rawPlans) || rawPlans.length === 0 || rawPlans.length > 200) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'فرمت یا اندازه فایل بکاپ نامعتبر است.');
    }
    if (body.version !== 1 && body.version !== 2) {
      return apiError(c, 400, 'VALIDATION_ERROR', 'نسخه فایل بکاپ نامعتبر است.');
    }

    type ValidatedInstallment = {
      due_date: string;
      amount: number;
      paid_at: string | null;
      receipt_note: string;
      receipt_file_id: string | null;
    };
    type ValidatedPlan = {
      title: string;
      provider: string;
      plan_type: string;
      sayadi_id: string;
      recipient_name: string;
      payment_info: string;
      installment_count: number;
      first_due_date: string;
      interval_months: number;
      default_amount: number;
      note: string;
      archived: number;
      installments: ValidatedInstallment[];
    };
    const validatedPlans: ValidatedPlan[] = [];

    // Pass 1: validate the complete payload before writing anything.
    for (const rawPlan of rawPlans) {
      if (rawPlan === null || typeof rawPlan !== 'object' || Array.isArray(rawPlan)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'عنوان یکی از پلن‌های بکاپ نامعتبر است.');
      }
      const p = rawPlan as Record<string, unknown>;
      if (typeof p.title !== 'string' || !p.title.trim()) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'عنوان یکی از پلن‌های بکاپ نامعتبر است.');
      }
      const title = p.title.trim();
      if (title.length > 120) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'عنوان یکی از پلن‌های بکاپ نامعتبر است.');
      }
      if (typeof p.first_due_date !== 'string' || !isValidIsoDate(p.first_due_date)) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'تاریخ یکی از پلن‌های بکاپ نامعتبر است.');
      }
      const firstDate = p.first_due_date;
      if (!isStrictInt(p.default_amount) || p.default_amount <= 0) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'مبلغ یکی از پلن‌های بکاپ نامعتبر است.');
      }
      const rawAmount = p.default_amount;
      const provider = typeof p.provider === 'string' && VALID_PROVIDERS.has(p.provider) ? p.provider : 'other';

      let planType: 'installment' | 'check' | 'single' = 'installment';
      if (p.plan_type !== undefined && p.plan_type !== null) {
        if (typeof p.plan_type !== 'string' || !VALID_PLAN_TYPES.has(p.plan_type)) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'نوع یکی از پلن‌های بکاپ نامعتبر است.');
        }
        planType = p.plan_type as 'installment' | 'check' | 'single';
      }

      let rawInstallments: unknown[] | null = null;
      if (p.installments !== undefined && p.installments !== null) {
        if (!Array.isArray(p.installments)) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'اقساط یکی از پلن‌های بکاپ نامعتبر است.');
        }
        if (p.installments.length > 120) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'تعداد اقساط یکی از پلن‌های بکاپ نامعتبر است.');
        }
        rawInstallments = p.installments;
      }

      let count = 1;
      if (p.installment_count !== undefined && p.installment_count !== null) {
        if (!isStrictInt(p.installment_count) || p.installment_count < 1 || p.installment_count > 120) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'تعداد اقساط یکی از پلن‌های بکاپ نامعتبر است.');
        }
        count = p.installment_count;
      } else if (rawInstallments && rawInstallments.length > 0) {
        count = rawInstallments.length;
      }
      if (planType !== 'installment' && count !== 1) {
        return apiError(c, 400, 'VALIDATION_ERROR', 'تعداد اقساط یکی از پلن‌های بکاپ نامعتبر است.');
      }

      let interval = 1;
      if (p.interval_months !== undefined && p.interval_months !== null) {
        if (!isStrictInt(p.interval_months) || p.interval_months < 1 || p.interval_months > 12) {
          return apiError(c, 400, 'VALIDATION_ERROR', 'فاصله اقساط یکی از پلن‌های بکاپ نامعتبر است.');
        }
        interval = p.interval_months;
      }

      let archived = 0;
      if (p.archived !== undefined && p.archived !== null) {
        if (typeof p.archived !== 'boolean') {
          return apiError(c, 400, 'VALIDATION_ERROR', 'وضعیت بایگانی یکی از پلن‌های بکاپ نامعتبر است.');
        }
        archived = p.archived ? 1 : 0;
      }

      const installments: ValidatedInstallment[] = [];
      if (rawInstallments === null) {
        for (const due of generateInstallmentDates(firstDate, count, interval)) {
          installments.push({
            due_date: due,
            amount: rawAmount,
            paid_at: null,
            receipt_note: '',
            receipt_file_id: null,
          });
        }
      } else {
        for (const rawInst of rawInstallments) {
          if (rawInst === null || typeof rawInst !== 'object' || Array.isArray(rawInst)) {
            return apiError(c, 400, 'VALIDATION_ERROR', 'اطلاعات یکی از اقساط بکاپ نامعتبر است.');
          }
          const i = rawInst as Record<string, unknown>;
          if (typeof i.due_date !== 'string' || !isValidIsoDate(i.due_date)) {
            return apiError(c, 400, 'VALIDATION_ERROR', 'تاریخ یکی از اقساط بکاپ نامعتبر است.');
          }
          if (!isStrictInt(i.amount) || i.amount <= 0) {
            return apiError(c, 400, 'VALIDATION_ERROR', 'مبلغ یکی از اقساط بکاپ نامعتبر است.');
          }
          const paidAt = normalizeTimestampField(i.paid_at);
          if (!paidAt.ok) {
            return apiError(c, 400, 'VALIDATION_ERROR', 'تاریخ پرداخت یکی از اقساط بکاپ نامعتبر است.');
          }
          let receiptNote = '';
          if (i.receipt_note !== undefined && i.receipt_note !== null) {
            if (typeof i.receipt_note !== 'string') {
              return apiError(c, 400, 'VALIDATION_ERROR', 'یادداشت رسید یکی از اقساط بکاپ نامعتبر است.');
            }
            receiptNote = i.receipt_note.trim().slice(0, 500);
          }
          let receiptFileId: string | null = null;
          if (i.receipt_file_id !== undefined && i.receipt_file_id !== null) {
            if (typeof i.receipt_file_id !== 'string') {
              return apiError(c, 400, 'VALIDATION_ERROR', 'شناسه فایل رسید یکی از اقساط بکاپ نامعتبر است.');
            }
            const trimmed = i.receipt_file_id.trim().slice(0, 256);
            receiptFileId = trimmed || null;
          }
          installments.push({
            due_date: i.due_date,
            amount: i.amount,
            paid_at: paidAt.value,
            receipt_note: receiptNote,
            receipt_file_id: receiptFileId,
          });
        }
      }

      validatedPlans.push({
        title,
        provider,
        plan_type: planType,
        sayadi_id: trimText(p.sayadi_id, 32),
        recipient_name: trimText(p.recipient_name, 120),
        payment_info: trimText(p.payment_info, 500),
        installment_count: count,
        first_due_date: firstDate,
        interval_months: interval,
        default_amount: rawAmount,
        note: typeof p.note === 'string' ? p.note.trim().slice(0, 500) : '',
        archived,
        installments,
      });
    }

    // Pass 2: persist validated plans; compensating cleanup keeps the import all-or-none on write failure.
    const insertedPlanIds: number[] = [];
    try {
      for (const plan of validatedPlans) {
        const planRes = await c.env.DB.prepare(
          `INSERT INTO plans (user_id, title, provider, plan_type, sayadi_id, recipient_name, payment_info,
                              installment_count, first_due_date, interval_months, default_amount, note, archived)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            user.id,
            plan.title,
            plan.provider,
            plan.plan_type,
            plan.sayadi_id,
            plan.recipient_name,
            plan.payment_info,
            plan.installment_count,
            plan.first_due_date,
            plan.interval_months,
            plan.default_amount,
            plan.note,
            plan.archived
          )
          .run();
        const planId = Number(planRes.meta.last_row_id);
        insertedPlanIds.push(planId);
        if (plan.installments.length > 0) {
          await c.env.DB.batch(
            plan.installments.map((inst) =>
              c.env.DB.prepare(
                `INSERT INTO installments (plan_id, due_date, amount, paid_at, receipt_note, receipt_file_id)
                 VALUES (?, ?, ?, ?, ?, ?)`
              ).bind(planId, inst.due_date, inst.amount, inst.paid_at, inst.receipt_note, inst.receipt_file_id)
            )
          );
        }
      }
    } catch (err) {
      if (insertedPlanIds.length > 0) {
        try {
          const placeholders = insertedPlanIds.map(() => '?').join(', ');
          await c.env.DB.prepare(`DELETE FROM plans WHERE user_id = ? AND id IN (${placeholders})`)
            .bind(user.id, ...insertedPlanIds)
            .run();
        } catch (cleanupErr) {
          console.error('Backup import cleanup failed:', cleanupErr instanceof Error ? cleanupErr.name : 'unknown');
        }
      }
      throw err;
    }

    const data = await loadPlansAndInstallments(c.env.DB, user.id);
    return c.json({ importedCount: validatedPlans.length, ...data });
  });

  // JSON fallback for all unmatched /api/* paths or unsupported methods (M-R1 / contract §1.1).
  app.all('/api/*', (c) => apiError(c, 404, 'NOT_FOUND', 'مسیر مورد نظر پیدا نشد.'));

  app.all('*', async (c) => {
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(c.req.raw);
    }
    return c.text('Not Found', 404);
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const tg = createTelegramClient(env.BOT_TOKEN, fetch, env.DEV_MOCK_TELEGRAM === 'true');
    const now = controller.scheduledTime ? new Date(controller.scheduledTime) : new Date();
    ctx.waitUntil(runHourlyReminders(env.DB, tg, now));
  },
} satisfies ExportedHandler<Env>;
