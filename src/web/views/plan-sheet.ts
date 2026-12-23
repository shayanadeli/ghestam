/**
 * Create / edit plan bottom sheet. Renders as a pure function of state.
 */
import type { PlanType } from '../../shared/types';
import { PROVIDER_LIST, PROVIDER_TEMPLATES } from '../../shared/persian';
import { esc } from '../dom';
import { icon } from '../icons';
import { jalaliFieldHtml } from '../jalali-field';
import { planById, state } from '../store';
import { todayIso } from '../format';

function providerOptions(selected: string): string {
  return PROVIDER_LIST.map(
    (p) =>
      `<option value="${esc(p.id)}"${p.id === selected ? ' selected' : ''}>${esc(p.label)}</option>`,
  ).join('');
}

function planTypeOptions(selected: PlanType): string {
  const labels: Record<PlanType, string> = {
    installment: 'اقساطی',
    check: 'چک صیادی',
    single: 'تعهد یک‌جا',
  };
  return (['installment', 'check', 'single'] as PlanType[])
    .map(
      (t) =>
        `<option value="${t}"${t === selected ? ' selected' : ''}>${labels[t]}</option>`,
    )
    .join('');
}

function typeBlocks(type: PlanType): string {
  const template = PROVIDER_TEMPLATES.other;
  return `
    <div class="field field--full" data-type-block="installment"${type === 'installment' ? '' : ' hidden'}>
      <div class="form-grid">
        <div class="field">
          <label class="label" for="plan-count">تعداد کل اقساط</label>
          <input class="input mono" id="plan-count" name="installment_count" inputmode="numeric" value="${template.defaultCount}" />
        </div>
        <div class="field">
          <label class="label" for="plan-paid">پرداخت‌شده</label>
          <input class="input mono" id="plan-paid" name="paid_count" inputmode="numeric" value="0" />
        </div>
        <div class="field">
          <label class="label" for="plan-interval">فاصله (ماه)</label>
          <input class="input mono" id="plan-interval" name="interval_months" inputmode="numeric" value="1" />
        </div>
      </div>
    </div>
    <div class="field field--full" data-type-block="check"${type === 'check' ? '' : ' hidden'}>
      <div class="form-grid">
        <div class="field field--full">
          <label class="label" for="plan-sayadi">شناسه صیادی</label>
          <input class="input mono" id="plan-sayadi" name="sayadi_id" maxlength="32" dir="auto" placeholder="مثلاً ۱۲۳۴۵۶۷۸" />
        </div>
        <div class="field field--full">
          <label class="label" for="plan-recipient">در وجه (نام گیرنده)</label>
          <input class="input" id="plan-recipient" name="recipient_name" maxlength="120" dir="auto" />
        </div>
      </div>
    </div>
    <div class="field field--full" data-type-block="single"${type === 'single' ? '' : ' hidden'}>
      <div class="form-grid">
        <div class="field field--full">
          <label class="label" for="plan-recipient-single">بستانکار / گیرنده</label>
          <input class="input" id="plan-recipient-single" name="recipient_name" maxlength="120" dir="auto" />
        </div>
      </div>
    </div>`;
}

function createSheet(): string {
  const type = state.newPlanType;
  return `
    <div class="sheet-backdrop" data-action="sheet-backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="طرح جدید">
        <form data-form="plan-create" novalidate>
          <div class="sheet-head">
            <div class="sheet-title">طرح جدید</div>
            <button type="button" class="icon-btn icon-btn--plain" data-action="close-sheet" aria-label="بستن">
              ${icon('x')}
            </button>
          </div>
          <div class="sheet-body">
            <div class="form-grid">
              <div class="field field--full">
                <label class="label" for="plan-title">عنوان</label>
                <input class="input" id="plan-title" name="title" maxlength="120" required placeholder="مثلاً گوشی موبایل" />
              </div>
              <div class="field">
                <label class="label" for="plan-provider">نوع منبع / فروشنده</label>
                <select class="select" id="plan-provider" name="provider">
                  ${providerOptions('other')}
                </select>
              </div>
              <div class="field">
                <label class="label" for="plan-type">نوع طرح</label>
                <select class="select" id="plan-type" name="plan_type">
                  ${planTypeOptions(type)}
                </select>
              </div>
              <div class="field">
                <label class="label">اولین سررسید</label>
                ${jalaliFieldHtml('first_due_date', todayIso())}
              </div>
              <div class="field">
                <label class="label" for="plan-amount">مبلغ هر قسط (تومان)</label>
                <input class="input mono" id="plan-amount" name="default_amount" inputmode="numeric" required />
              </div>
              ${typeBlocks(type)}
              <div class="field field--full">
                <label class="label" for="plan-payment">اطلاعات پرداخت / کارت</label>
                <textarea class="textarea" id="plan-payment" name="payment_info" maxlength="500" dir="auto" placeholder="شماره کارت، شبا یا نام صاحب حساب"></textarea>
              </div>
              <div class="field field--full">
                <label class="label" for="plan-note">یادداشت</label>
                <textarea class="textarea" id="plan-note" name="note" maxlength="500" dir="auto"></textarea>
              </div>
            </div>
            <p class="error-text hidden" data-error></p>
          </div>
          <div class="sheet-foot">
            <button type="submit" class="btn btn-primary btn-block">ثبت طرح</button>
            <button type="button" class="btn btn-ghost" data-action="close-sheet">انصراف</button>
          </div>
        </form>
      </div>
    </div>`;
}

function editSheet(planId: number): string {
  const plan = planById(planId);
  if (!plan) return '';
  return `
    <div class="sheet-backdrop" data-action="sheet-backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="ویرایش طرح">
        <form data-form="plan-edit" data-id="${plan.id}" novalidate>
          <div class="sheet-head">
            <div class="sheet-title">ویرایش طرح</div>
            <button type="button" class="icon-btn icon-btn--plain" data-action="close-sheet" aria-label="بستن">
              ${icon('x')}
            </button>
          </div>
          <div class="sheet-body">
            <div class="form-grid">
              <div class="field field--full">
                <label class="label" for="edit-title">عنوان</label>
                <input class="input" id="edit-title" name="title" maxlength="120" value="${esc(plan.title)}" required />
              </div>
              <div class="field">
                <label class="label" for="edit-provider">منبع / فروشنده</label>
                <select class="select" id="edit-provider" name="provider">
                  ${providerOptions(plan.provider)}
                </select>
              </div>
              <div class="field">
                <label class="label" for="edit-type">نوع طرح</label>
                <select class="select" id="edit-type" name="plan_type">
                  ${planTypeOptions(plan.plan_type)}
                </select>
              </div>
              <div class="field">
                <label class="label" for="edit-sayadi">شناسه صیادی</label>
                <input class="input mono" id="edit-sayadi" name="sayadi_id" maxlength="32" dir="auto" value="${esc(plan.sayadi_id)}" />
              </div>
              <div class="field">
                <label class="label" for="edit-recipient">در وجه / بستانکار</label>
                <input class="input" id="edit-recipient" name="recipient_name" maxlength="120" dir="auto" value="${esc(plan.recipient_name)}" />
              </div>
              <div class="field field--full">
                <label class="label" for="edit-payment">اطلاعات پرداخت / کارت</label>
                <textarea class="textarea" id="edit-payment" name="payment_info" maxlength="500" dir="auto">${esc(plan.payment_info)}</textarea>
              </div>
              <div class="field field--full">
                <label class="label" for="edit-note">یادداشت</label>
                <textarea class="textarea" id="edit-note" name="note" maxlength="500" dir="auto">${esc(plan.note)}</textarea>
              </div>
            </div>
            <p class="hint" style="margin-top:10px">برای تغییر مبلغ یا سررسید هر قسط، از تب «اقساط» و دکمه ویرایش همان قسط استفاده کنید.</p>
            <p class="error-text hidden" data-error></p>
          </div>
          <div class="sheet-foot">
            <button type="submit" class="btn btn-primary btn-block">ذخیره تغییرات</button>
            <button type="button" class="btn btn-ghost" data-action="close-sheet">انصراف</button>
          </div>
        </form>
      </div>
    </div>`;
}

export function planSheetHtml(): string {
  if (!state.sheet) return '';
  if (state.sheet.kind === 'create') return createSheet();
  if (state.sheet.kind === 'edit') return editSheet(state.sheet.planId);
  return '';
}

/** Toggles the create-form field blocks when the plan type select changes. */
export function syncPlanTypeBlocks(form: HTMLFormElement): void {
  const select = form.querySelector<HTMLSelectElement>('[name="plan_type"]');
  if (!select) return;
  const type = select.value;
  form.querySelectorAll<HTMLElement>('[data-type-block]').forEach((block) => {
    const show = block.dataset.typeBlock === type;
    block.hidden = !show;
    block.classList.toggle('hidden', !show);
  });
}
