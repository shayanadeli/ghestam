import type { Installment } from '../../shared/types';
import { money, faNum, dueLabel, jalaliMonthKey, jalaliMonthLabel, todayIso } from '../format';
import { esc } from '../dom';
import { icon } from '../icons';
import { canEditPlan, planById, state } from '../store';
import { receiptIndicator } from './plan-shared';

function sumAmounts(items: Installment[]): number {
  return items.reduce((total, item) => total + item.amount, 0);
}

function upcomingRow(item: Installment): string {
  const overdue = item.due_date < todayIso();
  const canEdit = canEditPlan(planById(item.plan_id));
  const checkControl = canEdit
    ? `<button
        class="inst-check"
        data-action="toggle-paid"
        data-id="${item.id}"
        data-paid="0"
        aria-label="ثبت پرداخت ${esc(item.plan_title)}"
        title="ثبت پرداخت"
      >${icon('check')}</button>`
    : `<span class="inst-check is-static" aria-hidden="true">${icon('check')}</span>`;
  return `
    <div class="list-row">
      ${checkControl}
      <div class="list-row-main">
        <div class="list-row-title">${esc(item.plan_title)}</div>
        <div class="list-row-sub">
          <span${overdue ? ' style="color:var(--danger);font-weight:700"' : ''}>${esc(dueLabel(item.due_date))}</span>
          ${overdue ? '<span class="badge badge--danger">سررسید گذشته</span>' : ''}
        </div>
        ${receiptIndicator(item)}
      </div>
      <div class="list-row-amount">${esc(money(item.amount))}</div>
    </div>`;
}

function countdownCard(): string {
  const analytics = state.analytics;
  const link = `<button type="button" class="btn btn-sm btn-soft" data-action="tab" data-tab="analytics">تحلیل ${icon('chevronLeft')}</button>`;

  if (!analytics) {
    if (state.analyticsError) {
      return `
        <section class="card countdown-card" aria-label="روز آزادی از قسط">
          <div class="row-between">
            <div class="row" style="gap:8px">
              <span class="countdown-icon">${icon('flag')}</span>
              <div>
                <div class="section-title">روز آزادی از قسط</div>
                <div class="section-sub">تحلیل فعلاً در دسترس نیست</div>
              </div>
            </div>
            ${link}
          </div>
          <div class="countdown-degrade">
            <span class="tiny">${esc(state.analyticsError)}</span>
            <button type="button" class="btn btn-sm" data-action="retry-analytics">${icon('refresh')} تلاش دوباره</button>
          </div>
        </section>`;
    }
    return `
      <section class="card countdown-card" aria-label="روز آزادی از قسط">
        <div class="row-between">
          <div class="row" style="gap:8px">
            <span class="countdown-icon">${icon('flag')}</span>
            <div>
              <div class="section-title">روز آزادی از قسط</div>
              <div class="section-sub">در حال محاسبه شمارش معکوس…</div>
            </div>
          </div>
          ${link}
        </div>
      </section>`;
  }

  const freedom = analytics.freedom;
  const next = freedom.next_relief;
  const progress = Math.min(100, Math.max(0, freedom.progress_percent));

  return `
    <section class="card countdown-card" aria-label="روز آزادی از قسط">
      <div class="row-between">
        <div class="row" style="gap:8px">
          <span class="countdown-icon">${icon('flag')}</span>
          <div>
            <div class="section-title">روز آزادی از قسط</div>
            <div class="section-sub">${freedom.is_debt_free ? 'بدهی اقساطی فعالی نداری' : 'شمارش معکوس تا پرداخت آخرین قسط'}</div>
          </div>
        </div>
        ${link}
      </div>

      ${
        freedom.is_debt_free
          ? `<div class="countdown-free">
              <span class="countdown-free-mark">${icon('spark')}</span>
              <div>
                <strong>تبریک! از قسط‌ها آزاد شدی.</strong>
                <div class="tiny">هیچ قسط پرداخت‌نشده‌ای برای طرح‌های فعال باقی نمانده است.</div>
              </div>
            </div>`
          : ''
      }

      <div class="countdown-stats">
        <div class="countdown-stat">
          <span class="countdown-stat-label">${freedom.is_debt_free ? 'وضعیت' : 'روز آزادی'}</span>
          ${
            freedom.is_debt_free
              ? '<strong class="countdown-stat-value is-success">آزاد از قسط</strong>'
              : `<strong class="countdown-days">${faNum(freedom.days_remaining)} روز</strong>`
          }
          <span class="tiny">${esc(freedom.is_debt_free ? 'همه اقساط پرداخت شده' : (freedom.debt_free_jalali ?? '—'))}</span>
        </div>
        <div class="countdown-stat">
          <span class="countdown-stat-label">بدهی باقی‌مانده</span>
          <strong class="countdown-stat-value mono">${esc(money(freedom.total_remaining_debt))}</strong>
          <span class="tiny">${faNum(progress)}٪ پیشرفت پرداخت</span>
        </div>
      </div>

      <div class="progress${freedom.is_debt_free || progress >= 100 ? ' is-success' : ''}" role="progressbar" aria-label="پیشرفت پرداخت بدهی" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}">
        <i style="width:${progress}%"></i>
      </div>

      ${
        next
          ? `<div class="relief-next">
              <div class="row-between">
                <span class="relief-next-label">نقطه تنفس بعدی</span>
                <span class="badge">${esc(next.label)}</span>
              </div>
              <div class="relief-next-row">
                <span class="relief-next-amount mono">+ ${esc(money(next.freed_amount))} در ماه</span>
                <span class="tiny wrap-any">${esc(next.finished_plan_titles.join('، '))}</span>
              </div>
            </div>`
          : ''
      }

      ${
        state.analyticsError
          ? `<div class="tiny countdown-stale">به‌روزرسانی تحلیل انجام نشد. <button type="button" class="countdown-retry" data-action="retry-analytics">تلاش دوباره</button></div>`
          : ''
      }
    </section>`;
}

export function dashboardView(): string {
  const today = todayIso();
  const active = state.installments.filter((item) => !item.archived);
  const monthKey = jalaliMonthKey(today);
  const monthItems = active.filter((item) => jalaliMonthKey(item.due_date) === monthKey);
  const monthTotal = sumAmounts(monthItems);
  const monthPaid = sumAmounts(monthItems.filter((item) => item.paid_at !== null));
  const monthRemaining = Math.max(0, monthTotal - monthPaid);

  const unpaid = active.filter((item) => item.paid_at === null);
  const totalDebt = sumAmounts(unpaid);
  const overdue = unpaid.filter((item) => item.due_date < today);
  const upcoming = unpaid
    .filter((item) => item.due_date >= today)
    .sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : a.id - b.id))
    .slice(0, 6);

  const monthProgress = monthTotal > 0 ? Math.round((monthPaid / monthTotal) * 100) : 0;
  const paidThisMonth = monthItems.filter((item) => item.paid_at !== null).length;
  const name = state.user?.name?.trim() || 'دوست عزیز';

  return `
    <div class="main">
      <section class="hero" aria-label="خلاصه ماه جاری">
        <div class="hero-label">مانده پرداخت ${esc(jalaliMonthLabel(today))}</div>
        <div class="hero-value mono">${esc(money(monthRemaining))}</div>
        <div class="hero-meta">
          <span>${icon('receipt')} ${faNum(paidThisMonth)} از ${faNum(monthItems.length)} قسط پرداخت شده</span>
          <span>${icon('wallet')} کل بدهی: ${esc(money(totalDebt))}</span>
        </div>
        <div class="hero-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${monthProgress}">
          <i style="width:${monthProgress}%"></i>
        </div>
      </section>

      ${countdownCard()}

      <div class="kpi-grid">
        <div class="kpi">
          <div class="kpi-label">کل این ماه</div>
          <div class="kpi-value mono">${esc(money(monthTotal))}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">پرداخت‌شده</div>
          <div class="kpi-value is-success mono">${esc(money(monthPaid))}</div>
        </div>
        <div class="kpi">
          <div class="kpi-label">مانده</div>
          <div class="kpi-value ${monthRemaining > 0 ? 'is-danger' : 'is-success'} mono">${esc(money(monthRemaining))}</div>
        </div>
      </div>

      ${
        overdue.length > 0
          ? `<div class="card" style="border-color:color-mix(in srgb, var(--danger) 40%, var(--border));background:var(--danger-soft)">
              <div class="row" style="gap:10px;align-items:flex-start">
                <span style="color:var(--danger);flex:none">${icon('alert')}</span>
                <div class="grow">
                  <div style="font-weight:800;font-size:13px;color:var(--danger)">
                    ${faNum(overdue.length)} قسط سررسید گذشته دارید
                  </div>
                  <div class="tiny" style="color:var(--danger);opacity:.85">
                    مجموع ${esc(money(sumAmounts(overdue)))} — ${
                      overdue.some((item) => canEditPlan(planById(item.plan_id)))
                        ? 'با زدن دکمه تیک، پرداخت را ثبت کنید.'
                        : 'برای پیگیری، به بخش اقساط بروید.'
                    }
                  </div>
                </div>
              </div>
            </div>`
          : ''
      }

      <section class="card card--flush" aria-label="اقساط پیش رو">
        <div class="section-head" style="padding:14px 14px 0;margin-bottom:10px">
          <div>
            <div class="section-title">اقساط پیش رو</div>
            <div class="section-sub">نزدیک‌ترین پرداخت‌های پرداخت‌نشده</div>
          </div>
          <button class="btn btn-sm btn-soft" data-action="tab" data-tab="plans">
            همه ${icon('chevronLeft')}
          </button>
        </div>
        <div class="list">
          ${
            upcoming.length > 0
              ? upcoming.map(upcomingRow).join('')
              : `<div class="empty">
                  <strong>قسطی در پیش نیست</strong>
                  ${unpaid.length === 0 ? 'همه اقساط پرداخت شده‌اند. آفرین!' : 'برای دیدن همه اقساط به تب «اقساط» بروید.'}
                </div>`
          }
        </div>
      </section>

      <p class="tiny" style="text-align:center;padding:0 8px">
        ${esc(name)}، اعداد این صفحه بر اساس تاریخ امروز به وقت تهران محاسبه شده است.
      </p>
    </div>`;
}
