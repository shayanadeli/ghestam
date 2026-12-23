/**
 * D1 row mappers and user/plan/installment queries.
 */
import type { ColorMode, DbRow, Installment, Plan, PlanType, ThemeId, User } from '../shared/types';

export const VALID_THEMES: ReadonlySet<string> = new Set(['green', 'teal', 'graphite', 'navy']);
export const VALID_COLOR_MODES: ReadonlySet<string> = new Set(['auto', 'light', 'dark']);
export const VALID_PLAN_TYPES: ReadonlySet<string> = new Set(['installment', 'check', 'single']);

/** Normalizes SQLite `datetime('now')` values ("YYYY-MM-DD HH:MM:SS", UTC) to ISO-8601 UTC. */
export function normalizeIsoTimestamp(value: unknown): string {
  const s = String(value ?? '');
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d+)?$/.exec(s);
  if (m) {
    return `${m[1]}T${m[2]}${m[3] ?? '.000'}Z`;
  }
  return s;
}

/**
 * Maps a `users` row to the public API shape.
 * SECURITY: `pin_hash` is intentionally never copied into the returned object.
 */
export function mapUserRow(row: DbRow): User {
  let remindDays = [3, 1, 0];
  try {
    const parsed: unknown = JSON.parse(String(row.remind_days ?? ''));
    if (Array.isArray(parsed)) {
      remindDays = parsed.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 30);
    }
  } catch {
    remindDays = [3, 1, 0];
  }
  const theme = (VALID_THEMES.has(String(row.theme)) ? String(row.theme) : 'navy') as ThemeId;
  const colorMode = (VALID_COLOR_MODES.has(String(row.color_mode)) ? String(row.color_mode) : 'auto') as ColorMode;
  return {
    id: Number(row.id),
    telegram_id: Number(row.telegram_id),
    chat_id: Number(row.chat_id),
    name: String(row.name),
    monthly_income: row.monthly_income === null || row.monthly_income === undefined ? null : Number(row.monthly_income),
    remind_days: remindDays,
    remind_hour: Number(row.remind_hour),
    weekly_summary: Number(row.weekly_summary) === 1,
    theme,
    color_mode: colorMode,
    ics_token: String(row.ics_token),
    login_token: row.login_token ? String(row.login_token) : '',
    overdue_reminder: Number(row.overdue_reminder ?? 1) === 1,
    pin_enabled: Boolean(row.pin_hash),
    created_at: normalizeIsoTimestamp(row.created_at),
  };
}

export function mapPlanRow(row: DbRow): Plan {
  const rawType = String(row.plan_type ?? 'installment');
  const planType = (VALID_PLAN_TYPES.has(rawType) ? rawType : 'installment') as PlanType;
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    title: String(row.title),
    provider: String(row.provider),
    plan_type: planType,
    sayadi_id: String(row.sayadi_id ?? ''),
    recipient_name: String(row.recipient_name ?? ''),
    payment_info: String(row.payment_info ?? ''),
    installment_count: Number(row.installment_count),
    first_due_date: String(row.first_due_date),
    interval_months: Number(row.interval_months),
    default_amount: Number(row.default_amount),
    note: String(row.note ?? ''),
    archived: Number(row.archived) === 1,
    created_at: normalizeIsoTimestamp(row.created_at),
  };
}

export function mapInstallmentRow(r: DbRow): Installment {
  return {
    id: Number(r.id),
    plan_id: Number(r.plan_id),
    due_date: String(r.due_date),
    amount: Number(r.amount),
    paid_at: r.paid_at ? String(r.paid_at) : null,
    snoozed_until: r.snoozed_until ? String(r.snoozed_until) : null,
    plan_title: String(r.plan_title),
    provider: String(r.provider),
    archived: Number(r.archived) === 1,
    receipt_note: String(r.receipt_note ?? ''),
    receipt_file_id: r.receipt_file_id ? String(r.receipt_file_id) : null,
  };
}

export function randomToken(bytes = 24): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function getUserById(db: D1Database, userId: number): Promise<User | null> {
  const row = (await db.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first()) as DbRow | null;
  return row ? mapUserRow(row) : null;
}

export async function getUserByTelegramId(db: D1Database, telegramId: number): Promise<User | null> {
  const row = (await db.prepare('SELECT * FROM users WHERE telegram_id = ?').bind(telegramId).first()) as DbRow | null;
  return row ? mapUserRow(row) : null;
}

export async function getUserByLoginToken(db: D1Database, loginToken: string): Promise<User | null> {
  const row = (await db.prepare('SELECT * FROM users WHERE login_token = ?').bind(loginToken).first()) as DbRow | null;
  return row ? mapUserRow(row) : null;
}

/** Returns the stored PBKDF2 PIN hash for a user, or null when no PIN is set. Never expose to clients. */
export async function getUserPinHash(db: D1Database, userId: number): Promise<string | null> {
  const row = (await db.prepare('SELECT pin_hash FROM users WHERE id = ?').bind(userId).first()) as DbRow | null;
  return row && row.pin_hash ? String(row.pin_hash) : null;
}

export interface UpsertTelegramUserParams {
  telegramId: number;
  chatId: number;
  name: string;
}

export async function upsertTelegramUser(db: D1Database, params: UpsertTelegramUserParams): Promise<User> {
  const existing = await getUserByTelegramId(db, params.telegramId);
  if (existing) {
    let nextLoginToken = existing.login_token;
    if (!nextLoginToken) {
      nextLoginToken = randomToken(24);
      await db.prepare('UPDATE users SET login_token = ? WHERE id = ?').bind(nextLoginToken, existing.id).run();
    }
    if (existing.chat_id !== params.chatId || existing.name !== params.name) {
      await db
        .prepare('UPDATE users SET chat_id = ?, name = ? WHERE id = ?')
        .bind(params.chatId, params.name, existing.id)
        .run();
      return {
        ...existing,
        chat_id: params.chatId,
        name: params.name,
        login_token: nextLoginToken,
      };
    }
    return { ...existing, login_token: nextLoginToken };
  }
  const icsToken = randomToken(16);
  const loginToken = randomToken(24);
  const res = await db
    .prepare(
      `INSERT INTO users (telegram_id, chat_id, name, ics_token, login_token)
       VALUES (?, ?, ?, ?, ?)`
    )
    .bind(params.telegramId, params.chatId, params.name, icsToken, loginToken)
    .run();
  const insertedId = Number(res.meta.last_row_id);
  const created = await getUserById(db, insertedId);
  if (!created) {
    throw new Error('Failed to create user');
  }
  return created;
}

export async function getPlansForUser(db: D1Database, userId: number): Promise<Plan[]> {
  const { results } = await db
    .prepare('SELECT * FROM plans WHERE user_id = ? ORDER BY archived ASC, created_at DESC, id DESC')
    .bind(userId)
    .all();
  return (results ?? []).map((r) => mapPlanRow(r as DbRow));
}

export interface ActiveAnalyticsData {
  plans: Plan[];
  installments: Installment[];
}

/** Fetches non-archived plans and their installments, strictly scoped to one user. */
export async function getActivePlansAndInstallments(
  db: D1Database,
  userId: number
): Promise<ActiveAnalyticsData> {
  const [plansRes, installmentsRes] = await Promise.all([
    db
      .prepare('SELECT * FROM plans WHERE user_id = ? AND archived = 0 ORDER BY created_at DESC, id DESC')
      .bind(userId)
      .all(),
    db
      .prepare(
        `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
                i.receipt_note, i.receipt_file_id,
                p.title AS plan_title, p.provider, p.archived
         FROM installments i
         INNER JOIN plans p ON p.id = i.plan_id
         WHERE p.user_id = ? AND p.archived = 0
         ORDER BY i.due_date ASC, i.id ASC`
      )
      .bind(userId)
      .all(),
  ]);
  return {
    plans: (plansRes.results ?? []).map((r) => mapPlanRow(r as DbRow)),
    installments: (installmentsRes.results ?? []).map((r) => mapInstallmentRow(r as DbRow)),
  };
}

export async function getInstallmentsForUser(db: D1Database, userId: number): Promise<Installment[]> {
  const { results } = await db
    .prepare(
      `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
              i.receipt_note, i.receipt_file_id,
              p.title AS plan_title, p.provider, p.archived
       FROM installments i
       INNER JOIN plans p ON p.id = i.plan_id
       WHERE p.user_id = ?
       ORDER BY i.due_date ASC, i.id ASC`
    )
    .bind(userId)
    .all();
  return (results ?? []).map((r) => mapInstallmentRow(r as DbRow));
}
