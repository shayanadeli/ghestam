/**
 * Shared-plan access control (RBAC) and persistence helpers.
 *
 * Roles:
 * - owner:  full control, only role that can manage shares or delete the plan.
 * - editor: can read and mutate the plan and its installments, can list shares
 *           without raw tokens.
 * - viewer: read-only access to the plan and its installments.
 *
 * SECURITY: `share_token` is a bearer-like invite secret. Helpers return it for
 * internal use, but REST endpoints must strip it (and `share_url`) for every
 * non-owner response.
 */
import type { DbRow, Installment, Plan, PlanRole, PlanShare } from '../shared/types';
import { mapInstallmentRow, mapPlanRow, normalizeIsoTimestamp } from './db';

export class ShareError extends Error {
  status: number;
  code: 'VALIDATION_ERROR' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT';
  reason: string;

  constructor(
    status: 400 | 403 | 404 | 409,
    code: 'VALIDATION_ERROR' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT',
    message: string,
    reason: string = String(code)
  ) {
    super(message);
    this.name = 'ShareError';
    this.status = status;
    this.code = code;
    this.reason = reason;
  }
}

export interface PlanAccess {
  plan: Plan;
  role: PlanRole;
  share?: PlanShare;
}

export interface InstallmentAccess {
  installment: Installment;
  plan: Plan;
  role: PlanRole;
  share?: PlanShare;
}

export interface CreatePlanShareInput {
  member_label?: unknown;
  share_ratio?: unknown;
  role?: unknown;
}

/** Generates a cryptographically random URL-safe invite token (32 chars, base64url). */
export function generateShareToken(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += alphabet[(buffer >> bits) & 63];
    }
  }
  if (bits > 0) out += alphabet[(buffer << (6 - bits)) & 63];
  return out;
}

export function mapPlanShareRow(row: DbRow, includeToken = true): PlanShare {
  const share: PlanShare = {
    id: Number(row.id),
    plan_id: Number(row.plan_id),
    member_user_id:
      row.member_user_id === null || row.member_user_id === undefined
        ? null
        : Number(row.member_user_id),
    member_name:
      row.member_name === null || row.member_name === undefined ? null : String(row.member_name),
    member_label: String(row.member_label ?? ''),
    share_ratio: Number(row.share_ratio),
    role: row.role === 'editor' ? 'editor' : 'viewer',
    created_at: normalizeIsoTimestamp(row.created_at),
  };
  if (includeToken && row.share_token !== null && row.share_token !== undefined) {
    share.share_token = String(row.share_token);
  }
  return share;
}

/** Removes invite secrets before returning a share to a non-owner. */
export function stripShareToken(share: PlanShare): PlanShare {
  const { share_token: _token, share_url: _url, ...safe } = share;
  return safe;
}

/** Adds the derived `has_receipt` convenience field to REST installment payloads. */
export function withReceiptFlag(installment: Installment): Installment {
  return { ...installment, has_receipt: installment.receipt_file_id !== null };
}

export function withPlanAccess(
  plan: Plan,
  role: PlanRole,
  shareRatio?: number | null,
  ownerName?: string | null
): Plan {
  const extended: Plan = {
    ...plan,
    access_role: role,
    share_ratio: role === 'owner' ? 1 : shareRatio === undefined || shareRatio === null ? 1 : shareRatio,
  };
  if (role !== 'owner' && ownerName) {
    extended.owner_name = ownerName;
  }
  return extended;
}

/** Returns the caller's access record for a plan, or null when the plan does not exist / is unrelated. */
export async function getPlanAccess(
  db: D1Database,
  planId: number,
  userId: number
): Promise<PlanAccess | null> {
  const planRow = (await db.prepare('SELECT * FROM plans WHERE id = ?').bind(planId).first()) as DbRow | null;
  if (!planRow) return null;
  const plan = mapPlanRow(planRow);
  if (plan.user_id === userId) {
    return { plan, role: 'owner' };
  }
  const shareRow = (await db
    .prepare('SELECT * FROM plan_shares WHERE plan_id = ? AND member_user_id = ?')
    .bind(planId, userId)
    .first()) as DbRow | null;
  if (!shareRow) return null;
  const share = mapPlanShareRow(shareRow);
  return { plan, role: share.role, share };
}

/** Resolves an installment's parent plan and the caller's role on that plan. */
export async function getInstallmentAccess(
  db: D1Database,
  installmentId: number,
  userId: number
): Promise<InstallmentAccess | null> {
  const row = (await db
    .prepare(
      `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
              i.receipt_note, i.receipt_file_id,
              p.title AS plan_title, p.provider, p.archived
       FROM installments i
       INNER JOIN plans p ON p.id = i.plan_id
       WHERE i.id = ?`
    )
    .bind(installmentId)
    .first()) as DbRow | null;
  if (!row) return null;
  const access = await getPlanAccess(db, Number(row.plan_id), userId);
  if (!access) return null;
  return {
    installment: withReceiptFlag(mapInstallmentRow(row)),
    plan: access.plan,
    role: access.role,
    ...(access.share ? { share: access.share } : {}),
  };
}

/** Validates and normalizes the share input; throws ShareError(400) on invalid data. */
export function normalizeCreatePlanShareInput(input: CreatePlanShareInput): {
  member_label: string;
  share_ratio: number;
  role: 'viewer' | 'editor';
} {
  const rawLabel = input.member_label === undefined ? '' : input.member_label;
  if (typeof rawLabel !== 'string') {
    throw new ShareError(400, 'VALIDATION_ERROR', 'برچسب عضو نامعتبر است.', 'INVALID_MEMBER_LABEL');
  }
  const member_label = rawLabel.trim().slice(0, 120);

  const rawRatio = input.share_ratio === undefined ? 0.5 : input.share_ratio;
  if (typeof rawRatio !== 'number' || !Number.isFinite(rawRatio) || rawRatio < 0 || rawRatio > 1) {
    throw new ShareError(400, 'VALIDATION_ERROR', 'سهم باید عددی بین ۰ و ۱ باشد.', 'INVALID_SHARE_RATIO');
  }

  const rawRole = input.role === undefined ? 'viewer' : input.role;
  if (rawRole !== 'viewer' && rawRole !== 'editor') {
    throw new ShareError(400, 'VALIDATION_ERROR', 'نقش عضو نامعتبر است.', 'INVALID_ROLE');
  }

  return { member_label, share_ratio: rawRatio, role: rawRole };
}

export async function createPlanShare(
  db: D1Database,
  planId: number,
  input: CreatePlanShareInput
): Promise<PlanShare> {
  const { member_label, share_ratio, role } = normalizeCreatePlanShareInput(input);
  const share_token = generateShareToken();
  const res = await db
    .prepare(
      `INSERT INTO plan_shares (plan_id, share_token, member_user_id, member_label, share_ratio, role)
       VALUES (?, ?, NULL, ?, ?, ?)`
    )
    .bind(planId, share_token, member_label, share_ratio, role)
    .run();
  const shareId = Number(res.meta.last_row_id);
  const row = (await db
    .prepare(
      `SELECT s.*, u.name AS member_name
       FROM plan_shares s
       LEFT JOIN users u ON u.id = s.member_user_id
       WHERE s.id = ? AND s.plan_id = ?`
    )
    .bind(shareId, planId)
    .first()) as DbRow | null;
  if (row) return mapPlanShareRow(row);
  return {
    id: shareId,
    plan_id: planId,
    share_token,
    member_user_id: null,
    member_name: null,
    member_label,
    share_ratio,
    role,
    created_at: new Date().toISOString(),
  };
}

export async function listPlanShares(db: D1Database, planId: number): Promise<PlanShare[]> {
  const { results } = await db
    .prepare(
      `SELECT s.*, u.name AS member_name
       FROM plan_shares s
       LEFT JOIN users u ON u.id = s.member_user_id
       WHERE s.plan_id = ?
       ORDER BY s.created_at ASC, s.id ASC`
    )
    .bind(planId)
    .all();
  return ((results ?? []) as DbRow[]).map((row) => mapPlanShareRow(row));
}

export async function deletePlanShare(db: D1Database, planId: number, shareId: number): Promise<boolean> {
  const res = await db
    .prepare('DELETE FROM plan_shares WHERE id = ? AND plan_id = ?')
    .bind(shareId, planId)
    .run();
  return Number(res.meta.changes ?? 0) > 0;
}

export interface AcceptPlanShareResult {
  share: PlanShare;
  plan: Plan;
  already_member: boolean;
}

/**
 * Binds an invite token to the authenticated user.
 * - Unknown token -> 404 NOT_FOUND.
 * - Owner of the plan -> 409 CONFLICT (cannot join own share).
 * - Claimed by another user -> 409 CONFLICT.
 * - User already member of the same plan via another share -> 409 CONFLICT.
 * - Already claimed by the same user -> idempotent success.
 */
export async function acceptPlanShare(
  db: D1Database,
  shareToken: string,
  userId: number
): Promise<AcceptPlanShareResult> {
  const token = typeof shareToken === 'string' ? shareToken.trim() : '';
  if (!token) {
    throw new ShareError(404, 'NOT_FOUND', 'لینک اشتراک پیدا نشد.', 'SHARE_NOT_FOUND');
  }
  const row = (await db
    .prepare(
      `SELECT s.*, p.user_id AS plan_user_id, u.name AS member_name
       FROM plan_shares s
       INNER JOIN plans p ON p.id = s.plan_id
       LEFT JOIN users u ON u.id = s.member_user_id
       WHERE s.share_token = ?`
    )
    .bind(token)
    .first()) as DbRow | null;
  if (!row) {
    throw new ShareError(404, 'NOT_FOUND', 'لینک اشتراک پیدا نشد.', 'SHARE_NOT_FOUND');
  }

  const planId = Number(row.plan_id);
  const planOwnerId = Number(row.plan_user_id);
  if (planOwnerId === userId) {
    throw new ShareError(
      409,
      'CONFLICT',
      'مالک پلن نمی‌تواند از لینک اشتراک خودش استفاده کند.',
      'OWNER_CANNOT_JOIN_OWN_SHARE'
    );
  }

  const existingMemberId =
    row.member_user_id === null || row.member_user_id === undefined ? null : Number(row.member_user_id);
  if (existingMemberId !== null) {
    if (existingMemberId === userId) {
      const planRow = (await db.prepare('SELECT * FROM plans WHERE id = ?').bind(planId).first()) as DbRow | null;
      if (!planRow) {
        throw new ShareError(404, 'NOT_FOUND', 'پلن پیدا نشد.', 'PLAN_NOT_FOUND');
      }
      return {
        share: mapPlanShareRow(row),
        plan: mapPlanRow(planRow),
        already_member: true,
      };
    }
    throw new ShareError(409, 'CONFLICT', 'این لینک اشتراک قبلاً توسط کاربر دیگری استفاده شده است.', 'SHARE_ALREADY_CLAIMED');
  }

  const duplicate = (await db
    .prepare('SELECT id FROM plan_shares WHERE plan_id = ? AND member_user_id = ? AND id != ?')
    .bind(planId, userId, Number(row.id))
    .first()) as DbRow | null;
  if (duplicate) {
    throw new ShareError(409, 'CONFLICT', 'شما از قبل به این پلن دسترسی دارید.', 'ALREADY_MEMBER');
  }

  let changes = 0;
  try {
    const res = await db
      .prepare('UPDATE plan_shares SET member_user_id = ? WHERE id = ? AND member_user_id IS NULL')
      .bind(userId, Number(row.id))
      .run();
    changes = Number(res.meta.changes ?? 0);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    if (/UNIQUE|constraint/i.test(message)) {
      throw new ShareError(409, 'CONFLICT', 'شما از قبل به این پلن دسترسی دارید.', 'ALREADY_MEMBER');
    }
    throw err;
  }

  if (changes === 0) {
    const fresh = (await db
      .prepare('SELECT member_user_id FROM plan_shares WHERE id = ?')
      .bind(Number(row.id))
      .first()) as DbRow | null;
    if (fresh && Number(fresh.member_user_id) === userId) {
      const planRow = (await db.prepare('SELECT * FROM plans WHERE id = ?').bind(planId).first()) as DbRow | null;
      if (!planRow) {
        throw new ShareError(404, 'NOT_FOUND', 'پلن پیدا نشد.', 'PLAN_NOT_FOUND');
      }
      return {
        share: mapPlanShareRow({ ...row, member_user_id: userId }),
        plan: mapPlanRow(planRow),
        already_member: true,
      };
    }
    throw new ShareError(409, 'CONFLICT', 'این لینک اشتراک قبلاً توسط کاربر دیگری استفاده شده است.', 'SHARE_ALREADY_CLAIMED');
  }

  const acceptedRow = (await db
    .prepare(
      `SELECT s.*, u.name AS member_name
       FROM plan_shares s
       LEFT JOIN users u ON u.id = s.member_user_id
       WHERE s.id = ? AND s.plan_id = ?`
    )
    .bind(Number(row.id), planId)
    .first()) as DbRow | null;
  const planRow = (await db.prepare('SELECT * FROM plans WHERE id = ?').bind(planId).first()) as DbRow | null;
  if (!acceptedRow || !planRow) {
    throw new ShareError(404, 'NOT_FOUND', 'پلن پیدا نشد.', 'PLAN_NOT_FOUND');
  }
  return {
    share: mapPlanShareRow(acceptedRow),
    plan: mapPlanRow(planRow),
    already_member: false,
  };
}

/** Plans visible to the caller: owned plans plus accepted shared plans, with access metadata. */
export async function getAccessiblePlansForUser(db: D1Database, userId: number): Promise<Plan[]> {
  const [ownedRes, sharedRes] = await Promise.all([
    db
      .prepare('SELECT * FROM plans WHERE user_id = ? ORDER BY archived ASC, created_at DESC, id DESC')
      .bind(userId)
      .all(),
    db
      .prepare(
        `SELECT p.*, ps.share_ratio AS share_ratio, ps.role AS share_role, u.name AS owner_name
         FROM plans p
         INNER JOIN plan_shares ps ON ps.plan_id = p.id AND ps.member_user_id = ?
         LEFT JOIN users u ON u.id = p.user_id
         WHERE p.user_id != ?
         ORDER BY p.archived ASC, p.created_at DESC, p.id DESC`
      )
      .bind(userId, userId)
      .all(),
  ]);
  const seen = new Set<number>();
  const plans: Plan[] = [];
  for (const raw of (ownedRes.results ?? []) as DbRow[]) {
    const plan = mapPlanRow(raw);
    if (seen.has(plan.id)) continue;
    seen.add(plan.id);
    plans.push(withPlanAccess(plan, 'owner'));
  }
  for (const raw of (sharedRes.results ?? []) as DbRow[]) {
    const plan = mapPlanRow(raw);
    if (seen.has(plan.id)) continue;
    seen.add(plan.id);
    const role: PlanRole = raw.share_role === 'editor' ? 'editor' : 'viewer';
    plans.push(
      withPlanAccess(
        plan,
        role,
        raw.share_ratio === null || raw.share_ratio === undefined ? 1 : Number(raw.share_ratio),
        raw.owner_name === null || raw.owner_name === undefined ? null : String(raw.owner_name)
      )
    );
  }
  plans.sort((a, b) => {
    const aArchived = a.archived ? 1 : 0;
    const bArchived = b.archived ? 1 : 0;
    if (aArchived !== bArchived) return aArchived - bArchived;
    const byCreated = b.created_at.localeCompare(a.created_at);
    if (byCreated !== 0) return byCreated;
    return b.id - a.id;
  });
  return plans;
}

/** Installments belonging to owned or accepted shared plans (read access). */
export async function getAccessibleInstallmentsForUser(
  db: D1Database,
  userId: number
): Promise<Installment[]> {
  const { results } = await db
    .prepare(
      `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
              i.receipt_note, i.receipt_file_id,
              p.title AS plan_title, p.provider, p.archived
       FROM installments i
       INNER JOIN plans p ON p.id = i.plan_id
       WHERE p.user_id = ?
          OR EXISTS (
            SELECT 1 FROM plan_shares ps
            WHERE ps.plan_id = p.id AND ps.member_user_id = ?
          )
       ORDER BY i.due_date ASC, i.id ASC`
    )
    .bind(userId, userId)
    .all();
  return ((results ?? []) as DbRow[]).map((row) => withReceiptFlag(mapInstallmentRow(row)));
}

/** Active installments the user can mutate (owned plans or editor-shared plans). */
export async function getEditableInstallmentsForUser(
  db: D1Database,
  userId: number
): Promise<Installment[]> {
  const { results } = await db
    .prepare(
      `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
              i.receipt_note, i.receipt_file_id,
              p.title AS plan_title, p.provider, p.archived
       FROM installments i
       INNER JOIN plans p ON p.id = i.plan_id
       WHERE p.archived = 0
         AND (
           p.user_id = ?
           OR EXISTS (
             SELECT 1 FROM plan_shares ps
             WHERE ps.plan_id = p.id AND ps.member_user_id = ? AND ps.role = 'editor'
           )
         )
       ORDER BY i.due_date ASC, i.id ASC`
    )
    .bind(userId, userId)
    .all();
  return ((results ?? []) as DbRow[]).map((row) => withReceiptFlag(mapInstallmentRow(row)));
}

/** Installments of a single plan (caller must verify access first). */
export async function getInstallmentsForPlan(db: D1Database, planId: number): Promise<Installment[]> {
  const { results } = await db
    .prepare(
      `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
              i.receipt_note, i.receipt_file_id,
              p.title AS plan_title, p.provider, p.archived
       FROM installments i
       INNER JOIN plans p ON p.id = i.plan_id
       WHERE i.plan_id = ?
       ORDER BY i.due_date ASC, i.id ASC`
    )
    .bind(planId)
    .all();
  return ((results ?? []) as DbRow[]).map((row) => withReceiptFlag(mapInstallmentRow(row)));
}

/** Returns the display name of a plan's owner, or null when missing. */
export async function getPlanOwnerName(db: D1Database, plan: Plan): Promise<string | null> {
  if (plan.owner_name) return plan.owner_name;
  const row = (await db.prepare('SELECT name FROM users WHERE id = ?').bind(plan.user_id).first()) as DbRow | null;
  return row && row.name !== null && row.name !== undefined ? String(row.name) : null;
}
