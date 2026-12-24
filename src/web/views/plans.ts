import type { Installment, Plan } from '../../shared/types';
import { PROVIDER_TEMPLATES } from '../../shared/persian';
import { formatJalaliDate } from '../../shared/jalali';
import {
  PLAN_TYPE_BADGE,
  PLAN_TYPE_LABELS,
  dueLabel,
  faNum,
  money,
  todayIso,
} from '../format';
import { esc } from '../dom';
import { icon } from '../icons';
import { isBlurred } from '../prefs';
import {
  canEditPlan,
  canManageShares,
  installmentsOf,
  planRole,
  state,
} from '../store';
import { jalaliFieldHtml } from '../jalali-field';
import { receiptIndicator, sharedPlanBanner } from './plan-shared';

function providerLabel(provider: string): string {
  const template = PROVIDER_TEMPLATES[provider as keyof typeof PROVIDER_TEMPLATES];
  return template ? template.label : 'سایر';
}

function installmentRow(item: Installment, canEdit: boolean): string {
  const paid = item.paid_at !== null;
  const overdue = !paid && item.due_date < todayIso();
  const isEditing = canEdit && state.editingInstallmentId === item.id;
  const isReceiptEditing = canEdit && state.editingReceiptId === item.id;
  const checkControl = canEdit
    ? `<button
        class="inst-check${paid ? ' is-paid' : ''}"
        data-action="toggle-paid"
        data-id="${item.id}"
        data-paid="${paid ? '1' : '0'}"
        aria-pressed="${paid ? 'true' : 'false'}"
        aria-label="${paid ? 'برگرداندن به پرداخت‌نشده' : 'ثبت پرداخت'}"
      >${icon('check')}</button>`
    : `<span class="inst-check${paid ? ' is-paid' : ''} is-static" aria-hidden="true">${icon('check')}</span>`;

  return `
    <div class="inst-row${paid ? ' is-paid' : ''}${overdue ? ' is-overdue' : ''}">
      ${checkControl}
      <div class="inst-main">
        <div class="inst-main-top">
          <span class="inst-date">${esc(formatJalaliDate(item.due_date, 'long'))}</span>
          <span class="inst-amount mono">${esc(money(item.amount))}</span>
        </div>
        ${receiptIndicator(item)}
      </div>
      ${
        canEdit
          ? `<button
              class="icon-btn icon-btn--plain"
              data-action="edit-receipt"
              data-id="${item.id}"
              aria-label="ثبت یا ویرایش یادداشت رسید"
              title="یادداشت رسید"
            >${icon('receipt')}</button>
            <button
              class="icon-btn icon-btn--plain"
              data-action="${isEditing ? 'close-inst-edit' : 'edit-inst'}"
              data-id="${item.id}"
              aria-label="ویرایش قسط"
              title="ویرایش قسط"
            >${icon(isEditing ? 'x' : 'pencil')}</button>`
          : ''
      }
    </div>
    ${isReceiptEditing ? receiptEditor(item) : ''}
    ${isEditing ? installmentEditor(item) : ''}`;
}

function receiptEditor(item: Installment): string {
  const hasReceipt =
    item.has_receipt === true || (item.receipt_file_id !== null && item.receipt_file_id !== undefined);
  return `
    <form class="inst-edit receipt-edit" data-form="receipt" data-id="${item.id}" novalidate>
      <div class="field">
        <label class="label" for="inst-receipt-${item.id}">یادداشت رسید / کد پیگیری</label>
        <input
          class="input"
          id="inst-receipt-${item.id}"
          name="receipt_note"
          value="${esc(item.receipt_note)}"
          maxlength="500"
          dir="auto"
          placeholder="مثلاً کد پیگیری یا شماره مرجع"
          autocomplete="off"
        />
        <span class="hint">
          ${
            hasReceipt
              ? 'رسید تصویری تلگرام برای این قسط پیوست شده است.'
              : 'برای پیوست عکس رسید، عکس را در ربات تلگرام ارسال کنید.'
          }
          خالی گذاشتن و ذخیره، یادداشت رسید را پاک می‌کند.
        </span>
      </div>
      <p class="error-text hidden" data-error></p>
      <div class="row" style="margin-top:10px">
        <button type="submit" class="btn btn-primary btn-sm">ذخیره رسید</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="close-receipt-edit" data-id="${item.id}">
          انصراف
        </button>
      </div>
    </form>`;
}

function installmentEditor(item: Installment): string {
  return `
    <form class="inst-edit" data-form="installment" data-id="${item.id}" novalidate>
      <div class="form-grid">
        <div class="field">
          <label class="label" for="inst-amount-${item.id}">مبلغ (تومان)</label>
          <input
            class="input mono"
            id="inst-amount-${item.id}"
            name="amount"
            type="${isBlurred() ? 'password' : 'text'}"
            inputmode="numeric"
            value="${esc(String(item.amount))}"
            required
          />
        </div>
        <div class="field">
          <label class="label">سررسید</label>
          ${jalaliFieldHtml('due_date', item.due_date)}
        </div>
        <div class="field field--full">
          <label class="label" for="inst-note-${item.id}">یادداشت رسید</label>
          <input
            class="input"
            id="inst-note-${item.id}"
            name="receipt_note"
            value="${esc(item.receipt_note)}"
            maxlength="500"
            placeholder="مثلاً شماره پیگیری یا چهار رقم آخر کارت"
          />
        </div>
      </div>
      <p class="error-text hidden" data-error></p>
      <div class="row" style="margin-top:10px">
        <button type="submit" class="btn btn-primary btn-sm">ذخیره</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="close-inst-edit" data-id="${item.id}">
          انصراف
        </button>
      </div>
    </form>`;
}

function planCard(plan: Plan): string {
  const items = installmentsOf(plan.id);
  const paidItems = items.filter((item) => item.paid_at !== null);
  const unpaidItems = items.filter((item) => item.paid_at === null);
  const paidAmount = paidItems.reduce((total, item) => total + item.amount, 0);
  const remainingAmount = unpaidItems.reduce((total, item) => total + item.amount, 0);
  const totalAmount = paidAmount + remainingAmount;
  const nextDue = unpaidItems[0];
  const progress = totalAmount > 0 ? Math.round((paidAmount / totalAmount) * 100) : 0;
  const expanded = state.expandedPlanId === plan.id;
  const isCheck = plan.plan_type === 'check';
  const isSingle = plan.plan_type === 'single';
  const showExtra = isCheck || isSingle || Boolean(plan.sayadi_id || plan.recipient_name);
  const role = planRole(plan);
  const canEdit = canEditPlan(plan);
  const isOwner = canManageShares(plan);
  const isEditor = role === 'editor';

  const actions: string[] = [];
  if (canEdit) {
    actions.push(`
      <button class="btn btn-sm" data-action="open-edit" data-id="${plan.id}">
        ${icon('pencil')} ویرایش
      </button>`);
  }
  if (canEdit) {
    actions.push(`
      <button class="btn btn-sm" data-action="archive-plan" data-id="${plan.id}" data-archived="${plan.archived ? '1' : '0'}">
        ${icon(plan.archived ? 'restore' : 'archive')} ${plan.archived ? 'بازگردانی' : 'بایگانی'}
      </button>`);
  }
  if (isOwner) {
    actions.push(`
      <button class="btn btn-sm" data-action="open-share" data-id="${plan.id}">
        ${icon('link')} اشتراک‌گذاری
      </button>`);
  } else if (isEditor) {
    actions.push(`
      <button class="btn btn-sm" data-action="open-share" data-id="${plan.id}">
        ${icon('user')} اعضای طرح
      </button>`);
  }
  if (isOwner) {
    actions.push(`
      <button class="btn btn-sm btn-danger" data-action="delete-plan" data-id="${plan.id}">
        ${icon('trash')} حذف
      </button>`);
  }

  return `
    <article class="plan-card" data-plan-id="${plan.id}">
      <div class="plan-head">
        <div class="plan-head-main">
          <h3 class="plan-title">${esc(plan.title)}</h3>
          <div class="plan-tags">
            <span class="badge ${PLAN_TYPE_BADGE[plan.plan_type]}">${esc(PLAN_TYPE_LABELS[plan.plan_type])}</span>
            <span class="badge">${esc(providerLabel(plan.provider))}</span>
            ${plan.archived ? '<span class="badge">بایگانی</span>' : ''}
            ${
              nextDue
                ? `<span class="badge${nextDue.due_date < todayIso() ? ' badge--danger' : ' badge--accent'}">${esc(
                    dueLabel(nextDue.due_date),
                  )}</span>`
                : '<span class="badge badge--success">تسویه‌شده</span>'
            }
          </div>
        </div>
        ${
          canEdit
            ? `<button
                class="icon-btn icon-btn--plain"
                data-action="open-edit"
                data-id="${plan.id}"
                aria-label="ویرایش طرح"
                title="ویرایش طرح"
              >${icon('pencil')}</button>`
            : ''
        }
      </div>

      <div class="plan-figures">
        <span>مانده: <strong class="mono">${esc(money(remainingAmount))}</strong></span>
        <span class="tiny">${faNum(paidItems.length)} از ${faNum(items.length)} قسط</span>
      </div>

      ${sharedPlanBanner(plan, remainingAmount)}

      <div class="plan-progress">
        <div class="plan-progress-head">
          <span>پیشرفت پرداخت</span>
          <span class="mono">${faNum(progress)}٪</span>
        </div>
        <div class="progress${progress >= 100 ? ' is-success' : ''}">
          <i style="width:${progress}%"></i>
        </div>
      </div>

      ${
        showExtra
          ? `<div class="plan-details">
              ${
                plan.sayadi_id
                  ? `<div class="detail-row"><span class="detail-key">شناسه صیادی</span><span class="detail-val mono" dir="auto">${esc(plan.sayadi_id)}</span></div>`
                  : ''
              }
              ${
                plan.recipient_name
                  ? `<div class="detail-row"><span class="detail-key">در وجه</span><span class="detail-val" dir="auto">${esc(plan.recipient_name)}</span></div>`
                  : ''
              }
              <div class="detail-row"><span class="detail-key">سررسید</span><span class="detail-val">${esc(
                formatJalaliDate(plan.first_due_date, 'long'),
              )}</span></div>
            </div>`
          : ''
      }

      ${
        plan.payment_info
          ? `<div class="plan-details">
              <div class="pay-info">
                <div class="pay-info-body" dir="auto">${esc(plan.payment_info)}</div>
                <button
                  type="button"
                  class="copy-mini"
                  data-action="copy"
                  data-copy="${esc(encodeURIComponent(plan.payment_info))}"
                  data-copy-encoded="true"
                  aria-label="کپی اطلاعات پرداخت"
                >${icon('copy')} کپی</button>
              </div>
            </div>`
          : ''
      }

      ${
        plan.note
          ? `<div class="plan-details"><div class="detail-row"><span class="detail-key">یادداشت</span><span class="detail-val" dir="auto">${esc(plan.note)}</span></div></div>`
          : ''
      }

      <button
        class="plan-toggle${expanded ? ' is-open' : ''}"
        data-action="toggle-plan"
        data-id="${plan.id}"
        aria-expanded="${expanded ? 'true' : 'false'}"
      >
        <span>${expanded ? 'بستن اقساط' : `نمایش ${faNum(items.length)} قسط`}</span>
        ${icon('chevronDown')}
      </button>

      ${
        expanded
          ? `<div class="inst-list">${
              items.length > 0
                ? items.map((item) => installmentRow(item, canEdit)).join('')
                : '<div class="empty">قسطی برای این طرح ثبت نشده است.</div>'
            }</div>`
          : ''
      }

      ${actions.length > 0 ? `<div class="plan-actions">${actions.join('')}</div>` : ''}
    </article>`;
}

export function plansView(): string {
  const list = state.plans.filter((plan) =>
    state.plansFilter === 'active' ? !plan.archived : plan.archived,
  );

  return `
    <div class="main">
      <div class="row-between">
        <div class="segmented" role="tablist" aria-label="فیلتر طرح‌ها">
          <button
            class="${state.plansFilter === 'active' ? 'is-active' : ''}"
            data-action="filter-plans"
            data-filter="active"
            role="tab"
            aria-selected="${state.plansFilter === 'active' ? 'true' : 'false'}"
          >جاری</button>
          <button
            class="${state.plansFilter === 'archived' ? 'is-active' : ''}"
            data-action="filter-plans"
            data-filter="archived"
            role="tab"
            aria-selected="${state.plansFilter === 'archived' ? 'true' : 'false'}"
          >بایگانی</button>
        </div>
        <button class="btn btn-primary btn-sm" data-action="open-create">
          ${icon('plus')} طرح جدید
        </button>
      </div>

      ${
        list.length > 0
          ? `<div class="stack">${list.map(planCard).join('')}</div>`
          : `<div class="card empty">
              <strong>${state.plansFilter === 'active' ? 'هنوز طرحی ثبت نکرده‌اید' : 'طرح بایگانی‌شده‌ای نیست'}</strong>
              ${
                state.plansFilter === 'active'
                  ? 'اولین قسط، وام یا چک صیادی خود را اضافه کنید تا سررسیدها را پیگیری کنیم.'
                  : 'طرح‌های تسویه‌شده را می‌توانید از اینجا ببینید.'
              }
              ${
                state.plansFilter === 'active'
                  ? '<div style="margin-top:14px"><button class="btn btn-primary" data-action="open-create">افزودن طرح</button></div>'
                  : ''
              }
            </div>`
      }
    </div>`;
}
