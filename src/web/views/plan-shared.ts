/**
 * Shared presentation helpers for plan roles, shared-plan banners, invite
 * links and payment receipt indicators. All user-controlled text is escaped
 * and every Toman amount goes through the Quick Blur aware `money()` helper.
 */

import type { Installment, Plan, PlanRole, PlanShare } from '../../shared/types';
import { toEnglishDigits } from '../../shared/persian';
import { esc } from '../dom';
import { faNum, money } from '../format';
import { planRole } from '../store';

export const SHARE_ROLE_LABELS = {
  viewer: 'مشاهده‌گر',
  editor: 'ویرایشگر',
  owner: 'مالک',
} as const;

export function shareRoleLabel(role: PlanRole): string {
  return SHARE_ROLE_LABELS[role] ?? SHARE_ROLE_LABELS.viewer;
}

/** `0.5` -> `۵۰٪`, `0.3333` -> `۳۳٫۳۳٪`. */
export function ratioPercentLabel(ratio: number): string {
  const safe = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  const value = Number((safe * 100).toFixed(2));
  return `${faNum(String(value).replace('.', '٫'))}٪`;
}

/** Parses a 0–100 percentage (Persian or ASCII digits) into a 0..1 share ratio. */
export function parseSharePercent(raw: string): number | null {
  const normalized = toEnglishDigits(raw).trim().replace(/٫/g, '.');
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0 || value > 100) return null;
  return Math.round(value * 100) / 10000;
}

export function shareRoleBadge(role: 'viewer' | 'editor'): string {
  return `<span class="badge badge--role-${role}">${esc(SHARE_ROLE_LABELS[role])}</span>`;
}

/** Owner-facing invite link; derived from token when only `share_token` is present. */
export function shareInviteLink(share: PlanShare): string {
  if (share.share_url) return share.share_url;
  if (!share.share_token) return '';
  return `${window.location.origin}/share/${encodeURIComponent(share.share_token)}`;
}

/** Banner on shared plans: role, owner name, percentage share and Toman share of the remainder. */
export function sharedPlanBanner(plan: Plan, remainingAmount: number): string {
  const role = planRole(plan);
  if (role === 'owner') return '';
  const rawRatio = plan.share_ratio;
  const ratio =
    typeof rawRatio === 'number' && Number.isFinite(rawRatio)
      ? Math.min(1, Math.max(0, rawRatio))
      : 1;
  const ownerName = plan.owner_name?.trim() || 'مالک طرح';
  const shareAmount = Math.round(remainingAmount * ratio);
  return `
    <div class="share-banner">
      <div class="share-banner-main">
        ${shareRoleBadge(role)}
        <span class="share-owner">طرح مشترک از طرف <strong>${esc(ownerName)}</strong></span>
      </div>
      <div class="share-figures">
        <span>سهم شما: <strong class="mono">${esc(ratioPercentLabel(ratio))}</strong></span>
        <span>سهم شما از مانده: <strong class="mono">${esc(money(shareAmount))}</strong></span>
      </div>
    </div>`;
}

/** Receipt badge and/or escaped tracking note for an installment. */
export function receiptIndicator(item: Installment): string {
  const hasReceipt =
    item.has_receipt === true || (item.receipt_file_id !== null && item.receipt_file_id !== undefined);
  const note = (item.receipt_note ?? '').trim();
  if (!hasReceipt && !note) return '';
  return `
    <div class="receipt-line">
      ${hasReceipt ? '<span class="badge badge--receipt">📎 رسید تلگرام</span>' : ''}
      ${note ? `<span class="receipt-note" dir="auto">${esc(note)}</span>` : ''}
    </div>`;
}
