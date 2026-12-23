/**
 * Create / edit plan sheet. The create form exposes every field accepted by
 * POST /api/plans; the edit form exposes only the fields PATCH /api/plans/:id
 * supports (title, provider, plan_type, note, sayadi_id, recipient_name,
 * payment_info) and shows the rest as read-only summary.
 */

import type { Plan, PlanType } from '../../shared/types';
import { PROVIDER_LIST } from '../../shared/persian';
import { formatJalaliDate } from '../../shared/jalali';
import { PLAN_TYPE_LABELS, faNum, money, todayIso } from '../format';
import { esc } from '../dom';
import { icon } from '../icons';
import { planById, state } from '../store';
import { jalaliFieldHtml } from '../jalali-field';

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

export function planSheetView(): string {
  if (!state.sheet) return '';
  if (state.sheet.kind === 'create') return createSheet();
  const plan = planById(state.sheet.planId);
  return plan ? editSheet(plan) : '';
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
