/**
 * Create / edit plan sheet. The create form exposes every field accepted by
 * POST /api/plans; the edit form exposes only the fields PATCH /api/plans/:id
 * supports (title, provider, plan_type, note, sayadi_id, recipient_name,
 * payment_info) and shows the rest as read-only summary.
 */

import type { Plan, PlanShare, PlanType } from '../../shared/types';
import { PROVIDER_LIST } from '../../shared/persian';
import { formatJalaliDate } from '../../shared/jalali';
import { PLAN_TYPE_LABELS, faNum, money, todayIso } from '../format';
import { esc } from '../dom';
import { icon } from '../icons';
import { canManageShares, planById, planRole, state } from '../store';
import { jalaliFieldHtml } from '../jalali-field';
import { ratioPercentLabel, shareInviteLink, shareRoleBadge } from './plan-shared';

const PLAN_TYPES: PlanType[] = ['installment', 'check', 'single'];

function isPlanType(value: string): value is PlanType {
  return value === 'installment' || value === 'check' || value === 'single';
}

function providerOptions(selected: string): string {
  return PROVIDER_LIST.map((template) => {
    return `<option value="${esc(template.id)}" data-title="${esc(template.defaultTitle)}" data-count="${template.defaultCount}" data-amount="${template.defaultAmount}" data-interval="${template.defaultInterval}"${
      template.id === selected ? ' selected' : ''
    }>${esc(template.label)}</option>`;
  }).join('');
}

function planTypeOptions(selected: PlanType): string {
  return PLAN_TYPES.map(
    (type) =>
      `<option value="${type}"${type === selected ? ' selected' : ''}>${esc(PLAN_TYPE_LABELS[type])}</option>`,
  ).join('');
}

function intervalOptions(selected: number): string {
  let html = '';
  for (let i = 1; i <= 12; i++) {
    html += `<option value="${i}"${i === selected ? ' selected' : ''}>هر ${faNum(i)} ماه</option>`;
  }
  return html;
}

function visibilityClass(type: PlanType, tokens: string): string {
  return tokens.split(' ').includes(type) ? '' : ' hidden';
}

function createSheet(): string {
  const type = state.newPlanType;
  const defaultDue = todayIso();
  // Defaults mirror PROVIDER_TEMPLATES.other so the blank form is valid on submit.
  const provider = 'other';
  const defaultAmount = 1_500_000;
  const defaultCount = 6;
  const defaultInterval = 1;

  return `
    <div class="sheet-backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-head">
          <div>
            <h2 class="sheet-title" id="sheet-title">طرح جدید</h2>
            <div class="tiny">اقساط، چک صیادی یا تعهد یک‌جا را ثبت کنید.</div>
          </div>
          <button type="button" class="icon-btn icon-btn--plain" data-action="close-sheet" aria-label="بستن">${icon('x')}</button>
        </div>
        <form class="sheet-form" data-form="plan" novalidate>
          <div class="sheet-body stack-sm">
            <div class="form-grid">
              <div class="field field--full">
                <label class="label" for="plan-title">عنوان طرح <span class="req">*</span></label>
                <input class="input" id="plan-title" name="title" maxlength="120" value="قسط جدید" placeholder="مثلاً گوشی موبایل" autocomplete="off" required />
              </div>
              <div class="field">
                <label class="label" for="plan-provider">ارائه‌دهنده</label>
                <select class="select" id="plan-provider" name="provider" data-provider-select data-prev="${provider}">
                  ${providerOptions(provider)}
                </select>
              </div>
              <div class="field">
                <label class="label" for="plan-type">نوع طرح <span class="req">*</span></label>
                <select class="select" id="plan-type" name="plan_type" data-plan-type-select>
                  ${planTypeOptions(type)}
                </select>
              </div>
              <div class="field field--full${visibilityClass(type, 'installment check single')}" data-type-visibility="installment check single">
                <label class="label">سررسید <span class="req">*</span></label>
                ${jalaliFieldHtml('first_due_date', defaultDue, 'سررسید')}
                <span class="hint">برای طرح اقساطی، تاریخ نخستین قسط پرداخت‌نشده؛ برای چک و تعهد یک‌جا، تاریخ سررسید است.</span>
              </div>
              <div class="field">
                <label class="label" for="plan-amount">مبلغ (تومان) <span class="req">*</span></label>
                <input class="input mono" id="plan-amount" name="default_amount" inputmode="numeric" value="${faNum(defaultAmount)}" required />
              </div>
              <div class="field${visibilityClass(type, 'installment')}" data-type-visibility="installment">
                <label class="label" for="plan-interval">فاصله اقساط</label>
                <select class="select" id="plan-interval" name="interval_months">
                  ${intervalOptions(defaultInterval)}
                </select>
              </div>
              <div class="field${visibilityClass(type, 'installment')}" data-type-visibility="installment">
                <label class="label" for="plan-count">تعداد اقساط <span class="req">*</span></label>
                <input class="input mono" id="plan-count" name="installment_count" inputmode="numeric" value="${faNum(defaultCount)}" />
              </div>
              <div class="field${visibilityClass(type, 'installment')}" data-type-visibility="installment">
                <label class="label" for="plan-paid-count">اقساط پرداخت‌شده</label>
                <input class="input mono" id="plan-paid-count" name="paid_count" inputmode="numeric" value="۰" />
                <span class="hint">تعداد اقساطی که پیش از سررسید اول پرداخت شده‌اند.</span>
              </div>
              <div class="field field--full${visibilityClass(type, 'check')}" data-type-visibility="check">
                <label class="label" for="plan-sayadi">شناسه صیادی</label>
                <input class="input mono" id="plan-sayadi" name="sayadi_id" maxlength="32" dir="auto" placeholder="مثلاً ۱۲۳۴۵۶۷۸۹۰ (اختیاری)" />
              </div>
              <div class="field field--full${visibilityClass(type, 'check single')}" data-type-visibility="check single">
                <label class="label" for="plan-recipient">در وجه / گیرنده</label>
                <input class="input" id="plan-recipient" name="recipient_name" maxlength="120" dir="auto" placeholder="نام کسی که چک یا تعهد به نام اوست (اختیاری)" />
              </div>
              <div class="field field--full">
                <label class="label" for="plan-payment-info">اطلاعات پرداخت</label>
                <textarea class="textarea" id="plan-payment-info" name="payment_info" maxlength="500" dir="auto" placeholder="شماره کارت، شبا یا نام صاحب حساب (اختیاری)"></textarea>
              </div>
              <div class="field field--full">
                <label class="label" for="plan-note">یادداشت</label>
                <textarea class="textarea" id="plan-note" name="note" maxlength="500" dir="auto" placeholder="توضیح کوتاه (اختیاری)"></textarea>
              </div>
            </div>
            <p class="error-text hidden" data-error role="alert"></p>
          </div>
          <div class="sheet-foot">
            <button type="submit" class="btn btn-primary grow">ثبت طرح</button>
            <button type="button" class="btn btn-ghost" data-action="close-sheet">انصراف</button>
          </div>
        </form>
      </div>
    </div>`;
}

function editSheet(plan: Plan): string {
  const type: PlanType = isPlanType(plan.plan_type) ? plan.plan_type : 'installment';
  return `
    <div class="sheet-backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-head">
          <div>
            <h2 class="sheet-title" id="sheet-title">ویرایش طرح</h2>
            <div class="tiny">${esc(plan.title)}</div>
          </div>
          <button type="button" class="icon-btn icon-btn--plain" data-action="close-sheet" aria-label="بستن">${icon('x')}</button>
        </div>
        <form class="sheet-form" data-form="plan" data-id="${plan.id}" novalidate>
          <div class="sheet-body stack-sm">
            <div class="readonly-grid">
              <div><span>سررسید</span><strong>${esc(formatJalaliDate(plan.first_due_date, 'long'))}</strong></div>
              <div><span>مبلغ</span><strong class="mono">${esc(money(plan.default_amount))}</strong></div>
              <div><span>تعداد اقساط</span><strong>${faNum(plan.installment_count)}</strong></div>
              <div><span>فاصله اقساط</span><strong>هر ${faNum(plan.interval_months)} ماه</strong></div>
            </div>
            <p class="hint">برای تغییر مبلغ، تاریخ یا وضعیت پرداخت هر قسط، از فهرست اقساط همان طرح استفاده کنید.</p>
            <div class="form-grid">
              <div class="field field--full">
                <label class="label" for="plan-title">عنوان طرح <span class="req">*</span></label>
                <input class="input" id="plan-title" name="title" maxlength="120" value="${esc(plan.title)}" autocomplete="off" required />
              </div>
              <div class="field">
                <label class="label" for="plan-provider">ارائه‌دهنده</label>
                <select class="select" id="plan-provider" name="provider" data-provider-select data-edit="true">
                  ${providerOptions(plan.provider)}
                </select>
              </div>
              <div class="field">
                <label class="label" for="plan-type">نوع طرح <span class="req">*</span></label>
                <select class="select" id="plan-type" name="plan_type" data-plan-type-select>
                  ${planTypeOptions(type)}
                </select>
              </div>
              <div class="field field--full${visibilityClass(type, 'check')}" data-type-visibility="check">
                <label class="label" for="plan-sayadi">شناسه صیادی</label>
                <input class="input mono" id="plan-sayadi" name="sayadi_id" maxlength="32" dir="auto" value="${esc(plan.sayadi_id)}" placeholder="اختیاری" />
              </div>
              <div class="field field--full${visibilityClass(type, 'check single')}" data-type-visibility="check single">
                <label class="label" for="plan-recipient">در وجه / گیرنده</label>
                <input class="input" id="plan-recipient" name="recipient_name" maxlength="120" dir="auto" value="${esc(plan.recipient_name)}" placeholder="اختیاری" />
              </div>
              <div class="field field--full">
                <label class="label" for="plan-payment-info">اطلاعات پرداخت</label>
                <textarea class="textarea" id="plan-payment-info" name="payment_info" maxlength="500" dir="auto" placeholder="شماره کارت، شبا یا نام صاحب حساب (اختیاری)">${esc(plan.payment_info)}</textarea>
              </div>
              <div class="field field--full">
                <label class="label" for="plan-note">یادداشت</label>
                <textarea class="textarea" id="plan-note" name="note" maxlength="500" dir="auto" placeholder="اختیاری">${esc(plan.note)}</textarea>
              </div>
            </div>
            <p class="error-text hidden" data-error role="alert"></p>
          </div>
          <div class="sheet-foot">
            <button type="submit" class="btn btn-primary grow">ذخیره تغییرات</button>
            <button type="button" class="btn btn-ghost" data-action="close-sheet">انصراف</button>
          </div>
        </form>
      </div>
    </div>`;
}

function shareItemHtml(plan: Plan, share: PlanShare, isOwner: boolean): string {
  const claimed = share.member_user_id !== null;
  const label = share.member_label.trim();
  const memberName = share.member_name?.trim() ?? '';
  const displayName = claimed ? memberName || label || 'عضو' : label || 'دعوت‌شده';
  const link = isOwner && !claimed ? shareInviteLink(share) : '';
  return `
    <div class="share-item">
      <div class="share-item-main">
        <div class="share-item-title">
          <strong class="share-item-name">${esc(displayName)}</strong>
          ${shareRoleBadge(share.role)}
          <span class="badge">${esc(ratioPercentLabel(share.share_ratio))}</span>
        </div>
        <div class="share-item-meta">
          ${
            claimed
              ? '<span class="badge badge--success">عضو شده</span>'
              : '<span class="badge badge--warning">در انتظار عضویت</span>'
          }
          ${
            claimed && label && memberName && label !== memberName
              ? `<span class="tiny">برچسب: ${esc(label)}</span>`
              : ''
          }
        </div>
      </div>
      ${
        link || isOwner
          ? `<div class="share-item-actions">
              ${
                link
                  ? `<button type="button" class="copy-mini" data-action="copy" data-copy="${esc(link)}" data-copy-kind="invite">
                      ${icon('copy')} کپی لینک
                    </button>`
                  : ''
              }
              ${
                isOwner
                  ? `<button
                      type="button"
                      class="btn btn-sm btn-danger"
                      data-action="revoke-share"
                      data-id="${share.id}"
                      data-plan-id="${plan.id}"
                    >${icon('trash')} لغو اشتراک</button>`
                  : ''
              }
            </div>`
          : ''
      }
    </div>`;
}

function shareSheet(plan: Plan): string {
  const role = planRole(plan);
  if (role !== 'owner' && role !== 'editor') return '';
  const isOwner = canManageShares(plan);
  const created = isOwner ? state.shareCreated : null;
  const createdLink = created ? shareInviteLink(created) : '';

  const ownerForm = isOwner
    ? `
      <form class="share-form" data-form="share" data-id="${plan.id}" novalidate>
        <div class="form-grid">
          <div class="field field--full">
            <label class="label" for="share-label">برچسب عضو</label>
            <input
              class="input"
              id="share-label"
              name="member_label"
              maxlength="120"
              dir="auto"
              placeholder="مثلاً همسر یا برادر"
              autocomplete="off"
            />
          </div>
          <div class="field">
            <label class="label" for="share-percent">سهم عضو (درصد)</label>
            <input
              class="input mono"
              id="share-percent"
              name="share_ratio"
              inputmode="decimal"
              value="۵۰"
              placeholder="۵۰"
              autocomplete="off"
            />
          </div>
          <div class="field">
            <label class="label" for="share-role">نقش دسترسی</label>
            <select class="select" id="share-role" name="role">
              <option value="viewer" selected>مشاهده‌گر</option>
              <option value="editor">ویرایشگر</option>
            </select>
          </div>
        </div>
        <p class="hint" style="margin-bottom:10px">
          مشاهده‌گر فقط می‌تواند طرح را ببیند؛ ویرایشگر می‌تواند طرح و اقساط را ویرایش کند اما نمی‌تواند طرح را حذف یا عضو اضافه کند.
        </p>
        <p class="error-text hidden" data-error role="alert"></p>
        <div class="row" style="margin-top:10px">
          <button type="submit" class="btn btn-primary btn-sm">${icon('link')} ساخت لینک دعوت</button>
        </div>
      </form>`
    : '';

  const createdBox = created
    ? `<div class="share-created" aria-live="polite">
        <div class="row-between" style="flex-wrap:wrap">
          <span class="badge badge--success">لینک دعوت ساخته شد</span>
          <span class="tiny">${
            created.member_label.trim()
              ? `برای ${esc(created.member_label.trim())}`
              : 'این لینک را برای عضو موردنظر بفرستید'
          }</span>
        </div>
        ${
          createdLink
            ? `<div class="link-box">
                <input
                  class="input mono"
                  dir="ltr"
                  readonly
                  value="${esc(createdLink)}"
                  aria-label="لینک دعوت"
                />
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  data-action="copy"
                  data-copy="${esc(createdLink)}"
                  data-copy-kind="invite"
                >${icon('copy')} کپی لینک دعوت</button>
              </div>`
            : ''
        }
        <p class="hint">لینک دعوت محرمانه است و فقط یک بار قابل استفاده است؛ آن را فقط به عضو موردنظر بدهید.</p>
      </div>`
    : '';

  let listBody: string;
  if (state.sharesLoading) {
    listBody = '<div class="empty" style="padding:16px">در حال دریافت اعضا…</div>';
  } else if (state.sharesError) {
    listBody = `
      <div class="empty" style="padding:16px">
        <strong>دریافت اعضا انجام نشد</strong>
        ${esc(state.sharesError)}
        <div style="margin-top:10px">
          <button type="button" class="btn btn-sm" data-action="retry-shares" data-id="${plan.id}">
            ${icon('refresh')} تلاش دوباره
          </button>
        </div>
      </div>`;
  } else if (state.shares.length === 0) {
    listBody = `<div class="empty" style="padding:16px">${
      isOwner ? 'هنوز لینک دعوتی ساخته نشده است.' : 'هنوز عضو دیگری به این طرح اضافه نشده است.'
    }</div>`;
  } else {
    listBody = `<div class="share-list">${state.shares
      .map((share) => shareItemHtml(plan, share, isOwner))
      .join('')}</div>`;
  }

  return `
    <div class="sheet-backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-head">
          <div>
            <h2 class="sheet-title" id="sheet-title">${isOwner ? 'اشتراک‌گذاری طرح' : 'اعضای طرح'}</h2>
            <div class="tiny">${esc(plan.title)}</div>
          </div>
          <button type="button" class="icon-btn icon-btn--plain" data-action="close-sheet" aria-label="بستن">${icon('x')}</button>
        </div>
        <div class="sheet-body stack-sm">
          ${ownerForm}
          ${createdBox}
          <div class="row-between">
            <strong class="section-title" style="font-size:13px">${isOwner ? 'اعضای فعلی' : 'فهرست اعضا'}</strong>
            ${isOwner ? '' : '<span class="badge">فقط‌خواندنی</span>'}
          </div>
          ${listBody}
          ${
            isOwner
              ? '<p class="hint">با لغو اشتراک، دسترسی عضو فوراً قطع می‌شود و لینک دعوت او از کار می‌افتد.</p>'
              : '<p class="hint">فقط مالک طرح می‌تواند عضو جدید اضافه یا اشتراک را لغو کند.</p>'
          }
        </div>
        <div class="sheet-foot">
          <button type="button" class="btn btn-ghost grow" data-action="close-sheet">بستن</button>
        </div>
      </div>
    </div>`;
}

export function planSheetView(): string {
  if (!state.sheet) return '';
  if (state.sheet.kind === 'create') return createSheet();
  const plan = planById(state.sheet.planId);
  if (!plan) return '';
  if (state.sheet.kind === 'share') return shareSheet(plan);
  return editSheet(plan);
}

/** Shows/hides per-plan-type fields inside the plan form. */
export function applyPlanTypeVisibility(form: HTMLElement): void {
  const select = form.querySelector<HTMLSelectElement>('[data-plan-type-select]');
  if (!select) return;
  const type = select.value;
  form.querySelectorAll<HTMLElement>('[data-type-visibility]').forEach((node) => {
    const tokens = (node.dataset.typeVisibility ?? '').split(' ').filter(Boolean);
    node.classList.toggle('hidden', !tokens.includes(type));
  });
}
