/**
 * Authentication: Telegram Mini App initData, Bearer session tokens, session cookies,
 * one-time auth tokens and (local-only) dev bypass.
 */
import type { MiddlewareHandler } from 'hono';
import type { AppEnv, DbRow, User } from '../shared/types';
import { getUserById, upsertTelegramUser } from './db';
import { apiError } from './errors';

export const SESSION_COOKIE_NAME = 'ghestam_session';
export const MAX_INIT_DATA_AGE_SECONDS = 24 * 60 * 60;
export const DEFAULT_SESSION_TTL_SECONDS = 365 * 24 * 60 * 60;

export async function hmacSha256Raw(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', cryptoKey, enc.encode(data));
}

export function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface TelegramInitUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  [key: string]: unknown;
}

export interface VerifiedInitData {
  authDate: number;
  user: TelegramInitUser;
  displayName: string;
}

/** Verifies Telegram WebApp initData per https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app */
export async function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowSec: number = Math.floor(Date.now() / 1000)
): Promise<VerifiedInitData | null> {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  const authDateRaw = params.get('auth_date');
  const userRaw = params.get('user');
  if (!hash || !authDateRaw || !userRaw) return null;
  const authDate = Number(authDateRaw);
  if (!Number.isFinite(authDate) || authDate <= 0) return null;
  if (nowSec - authDate > MAX_INIT_DATA_AGE_SECONDS || authDate - nowSec > 300) {
    return null;
  }
  const pairs: string[] = [];
  for (const [k, v] of params.entries()) {
    if (k === 'hash') continue;
    pairs.push(`${k}=${v}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join('\n');
  const enc = new TextEncoder();
  const secretKey = await hmacSha256Raw(enc.encode('WebAppData'), botToken);
  const calculated = toHex(await hmacSha256Raw(secretKey, dataCheckString));
  if (!timingSafeEqualHex(calculated.toLowerCase(), hash.toLowerCase())) {
    return null;
  }
  try {
    const parsedUser = JSON.parse(userRaw) as TelegramInitUser;
    if (!parsedUser || typeof parsedUser.id !== 'number') return null;
    const displayName =
      [parsedUser.first_name, parsedUser.last_name].filter(Boolean).join(' ').trim() ||
      parsedUser.username ||
      'کاربر قسطم';
    return { authDate, user: parsedUser, displayName };
  } catch {
    return null;
  }
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

/** Extracts the token from an `Authorization: Bearer <token>` header (case-insensitive scheme). */
export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header.trim());
  if (!match) return null;
  return match[1] || null;
}

export async function createSession(
  db: D1Database,
  userId: number,
  ttlSeconds: number = DEFAULT_SESSION_TTL_SECONDS
): Promise<string> {
  const sessionId = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  await db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').bind(sessionId, userId, expiresAt).run();
  return sessionId;
}

export async function getUserIdFromSession(db: D1Database, sessionId: string): Promise<number | null> {
  const nowIso = new Date().toISOString();
  const row = (await db
    .prepare('SELECT user_id FROM sessions WHERE id = ? AND expires_at > ?')
    .bind(sessionId, nowIso)
    .first()) as DbRow | null;
  return row ? Number(row.user_id) : null;
}

/** Resolves a Bearer token or session cookie to a user without failing the request. */
export async function resolveSessionUser(
  db: D1Database,
  bearerToken: string | null,
  cookieSessionId: string | null
): Promise<{ user: User; method: 'bearer' | 'cookie'; sessionId: string } | null> {
  if (bearerToken) {
    const userId = await getUserIdFromSession(db, bearerToken);
    if (userId) {
      const user = await getUserById(db, userId);
      if (user) return { user, method: 'bearer', sessionId: bearerToken };
    }
  }
  if (cookieSessionId) {
    const userId = await getUserIdFromSession(db, cookieSessionId);
    if (userId) {
      const user = await getUserById(db, userId);
      if (user) return { user, method: 'cookie', sessionId: cookieSessionId };
    }
  }
  return null;
}

export async function peekAuthToken(db: D1Database, token: string): Promise<boolean> {
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare('SELECT 1 AS ok FROM auth_tokens WHERE token = ? AND used_at IS NULL AND expires_at > ?')
    .bind(token, nowIso)
    .first();
  return Boolean(row);
}

export async function consumeAuthToken(db: D1Database, token: string): Promise<number | null> {
  const nowIso = new Date().toISOString();
  const row = (await db
    .prepare(
      `UPDATE auth_tokens
       SET used_at = ?
       WHERE token = ? AND used_at IS NULL AND expires_at > ?
       RETURNING user_id`
    )
    .bind(nowIso, token, nowIso)
    .first()) as DbRow | null;
  return row ? Number(row.user_id) : null;
}

/**
 * Auth evaluation order (docs/API_CONTRACT.md §2):
 * 1) X-Telegram-Init-Data (when present and BOT_TOKEN is configured — invalid ⇒ hard 401, no fallthrough)
 * 2) Authorization: Bearer <session_token>
 * 3) ghestam_session cookie
 * 4) DEV_AUTH_BYPASS (local dev only; optional X-Dev-User-Id, default 1)
 */
export const authMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const db = c.env.DB;

  const initData = c.req.header('X-Telegram-Init-Data');
  if (initData && c.env.BOT_TOKEN) {
    const verified = await verifyTelegramInitData(initData, c.env.BOT_TOKEN);
    if (!verified) {
      return apiError(c, 401, 'INVALID_TELEGRAM_AUTH', 'اعتبارسنجی تلگرام نامعتبر یا منقضی شده است.');
    }
    const user = await upsertTelegramUser(db, {
      telegramId: verified.user.id,
      chatId: verified.user.id,
      name: verified.displayName,
    });
    c.set('user', user);
    c.set('authMethod', 'telegram');
    c.set('sessionId', null);
    return next();
  }

  const bearerToken = extractBearerToken(c.req.header('Authorization'));
  const cookieSessionId = parseCookie(c.req.header('Cookie'), SESSION_COOKIE_NAME);
  const resolved = await resolveSessionUser(db, bearerToken, cookieSessionId);
  if (resolved) {
    c.set('user', resolved.user);
    c.set('authMethod', resolved.method);
    c.set('sessionId', resolved.sessionId);
    return next();
  }

  if (c.env.DEV_AUTH_BYPASS === 'true') {
    const devUserHeader = c.req.header('X-Dev-User-Id');
    const targetUserId = devUserHeader ? Number(devUserHeader) : 1;
    if (Number.isInteger(targetUserId) && targetUserId > 0) {
      const user = await getUserById(db, targetUserId);
      if (user) {
        c.set('user', user);
        c.set('authMethod', 'dev');
        c.set('sessionId', null);
        return next();
      }
    }
  }

  return apiError(c, 401, 'UNAUTHORIZED', 'لطفاً از طریق ربات تلگرام یا لینک ورود وارد شوید.');
};
