/**
 * Analytics & simulator view: 12-month Jalali load chart (pure CSS bars),
 * live what-if plan simulator using the shared `simulateNewPlan` engine, and
 * upcoming debt-relief milestones. All Toman amounts respect Quick Blur and
 * all user-controlled strings are escaped before rendering.
 */

import type {
  AnalyticsResponse,
  MonthlyLoadBucket,
  MonthlyLoadStatus,
  SimulationDraft,
  SimulationResult,
} from '../../shared/types';
import {
  RED_MONTH_THRESHOLD,
  WARNING_THRESHOLD,
  simulateNewPlan,
} from '../../shared/analytics';
import { isValidIsoDate } from '../../shared/jalali';
import { esc, fieldValue } from '../dom';
import {
  faNum,
  jalaliMonthKey,
  money,
  parseAmount,
  parseCount,
  todayIso,
} from '../format';
import { icon } from '../icons';
import { jalaliFieldHtml, readJalaliField } from '../jalali-field';
import { isBlurred } from '../prefs';
import { state } from '../store';

const SHORT_MONTH_LABELS: Record<number, string> = {
  1: 'فرو',
  2: 'ارد',
  3: 'خرد',
  4: 'تیر',
  5: 'مرد',
  6: 'شهر',
  7: 'مهر',
  8: 'آبا',
  9: 'آذر',
  10: 'دی',
  11: 'بهم',
  12: 'اسف',
};

const STATUS_LABELS: Record<MonthlyLoadStatus, string> = {
  safe: 'امن',
  warning: 'هشدار',
  danger: 'پرریسک',
};

const STATUS_BADGES: Record<MonthlyLoadStatus, string> = {
  safe: 'badge--success',
  warning: 'badge--warning',
  danger: 'badge--danger',
};

interface SimulatorEvaluation {
  error: string;
  draft: SimulationDraft | null;
  result: SimulationResult | null;
}

interface ChartRow {
  base: MonthlyLoadBucket;
  current: MonthlyLoadBucket;
  deltaAmount: number;
}

interface AnalyticsContext {
  analytics: AnalyticsResponse;
  evaluation: SimulatorEvaluation;
  rows: ChartRow[];
  hasIncome: boolean;
  thresholdRatio: number;
  chartMax: number;
  thresholdPct: number | null;
  peakAmount: number;
  selectedKey: string | null;
  selectedRow: ChartRow | null;
}

function failEvaluation(message: string): SimulatorEvaluation {
  return { error: message, draft: null, result: null };
}

export function evaluateSimulator(
  analytics: AnalyticsResponse,
  form: typeof state.simulator,
): SimulatorEvaluation {
  const title = form.title.trim();
  if (title.length > 120) return failEvaluation('عنوان طرح نمی‌تواند بیشتر از ۱۲۰ کاراکتر باشد.');

  const rawAmount = form.amount.trim();
  if (rawAmount === '') return failEvaluation('مبلغ هر قسط را وارد کنید.');
  const amount = parseAmount(rawAmount);
  if (amount === null) return failEvaluation('مبلغ هر قسط باید عددی صحیح و مثبت (به تومان) باشد.');

  const rawCount = form.count.trim();
  if (rawCount === '') return failEvaluation('تعداد اقساط را وارد کنید.');
  const count = parseCount(rawCount, null);
  if (count === null) return failEvaluation('تعداد اقساط باید عدد صحیح باشد.');
  if (count < 1 || count > 120) return failEvaluation('تعداد اقساط باید بین ۱ تا ۱۲۰ باشد.');

  const interval = parseCount(form.interval.trim(), 1);
  if (interval === null || interval < 1 || interval > 12) {
    return failEvaluation('فاصله اقساط باید بین ۱ تا ۱۲ ماه باشد.');
  }

  const firstDueDate = form.firstDueDate.trim();
  if (!isValidIsoDate(firstDueDate)) {
    return failEvaluation('تاریخ نخستین سررسید را انتخاب کنید.');
  }

  const draft: SimulationDraft = {
    amount,
    installment_count: count,
    first_due_date: firstDueDate,
    interval_months: interval,
  };
  if (title) draft.title = title;

  try {
    const result = simulateNewPlan(analytics.months, analytics.monthly_income, draft);
    return { error: '', draft, result };
  } catch {
    return failEvaluation('محاسبه شبیه‌سازی با این مشخصات ممکن نشد.');
  }
}

function buildContext(analytics: AnalyticsResponse): AnalyticsContext {
  const evaluation = evaluateSimulator(analytics, state.simulator);
  const simMonths = evaluation.result?.months ?? null;
  const rows: ChartRow[] = analytics.months.map((base, index) => {
    const current = simMonths?.[index] ?? base;
    return {
      base,
      current,
      deltaAmount: Math.max(0, current.total_amount - base.total_amount),
    };
  });

  const income = analytics.monthly_income;
  const hasIncome = income !== null && income > 0;
  const thresholdRatio =
    analytics.red_month_threshold > 0 ? analytics.red_month_threshold : RED_MONTH_THRESHOLD;
  const thresholdAmount = hasIncome && income !== null ? income * thresholdRatio : 0;

  let chartMax = Math.max(1, thresholdAmount);
  for (const row of rows) {
    chartMax = Math.max(chartMax, row.base.total_amount, row.current.total_amount);
  }

  const thresholdPct = hasIncome
    ? Math.min(100, Math.max(0, (thresholdAmount / chartMax) * 100))
    : null;

  let peakAmount = 0;
  for (const row of rows) peakAmount = Math.max(peakAmount, row.current.total_amount);

  const requestedKey = state.analyticsSelectedMonth;
  const selectedRow = requestedKey
    ? (rows.find((row) => row.current.month_key === requestedKey) ?? null)
    : null;

  return {
    analytics,
    evaluation,
    rows,
    hasIncome,
    thresholdRatio,
    chartMax,
    thresholdPct,
    peakAmount,
    selectedKey: selectedRow ? selectedRow.current.month_key : null,
    selectedRow,
  };
}

function thresholdLabel(ratio: number): string {
  return `${faNum(Math.round(ratio * 100))}٪`;
}

function chartBodyHtml(ctx: AnalyticsContext): string {
  if (ctx.rows.length === 0) {
    return '<div class="empty">داده‌ای برای نمایش بار ماهانه موجود نیست.</div>';
  }

  const thresholdLine =
    ctx.thresholdPct !== null
      ? `<div class="chart-threshold" style="bottom:${ctx.thresholdPct.toFixed(1)}%">
          <span class="chart-threshold-label">${thresholdLabel(ctx.thresholdRatio)} درآمد</span>
        </div>`
      : '';

  const cols = ctx.rows
    .map((row) => {
      const total = row.current.total_amount;
      const selected = row.current.month_key === ctx.selectedKey;
      const totalPct = total > 0 ? Math.min(100, Math.max(1.5, (total / ctx.chartMax) * 100)) : 0;
      const baseShare =
        total > 0 ? Math.min(100, Math.max(0, (row.base.total_amount / total) * 100)) : 0;
      const deltaShare = row.deltaAmount > 0 && total > 0 ? Math.max(0, 100 - baseShare) : 0;
      const label = `${row.current.label} — ${money(total)}`;

      const stack =
        total > 0
          ? `<span class="bar-stack" style="height:${totalPct.toFixed(1)}%">
              ${
                baseShare > 0 && row.base.total_amount > 0
                  ? `<span class="bar-seg bar-base is-${row.base.status}" style="height:${baseShare.toFixed(1)}%"></span>`
                  : ''
              }
              ${
                deltaShare > 0
                  ? `<span class="bar-seg bar-delta" style="height:${deltaShare.toFixed(1)}%"></span>`
                  : ''
              }
            </span>`
          : '<span class="bar-empty"></span>';

      return `<button
        type="button"
        class="chart-col${selected ? ' is-selected' : ''}"
        data-action="select-month"
        data-month="${esc(row.current.month_key)}"
        aria-label="${esc(label)}"
        aria-pressed="${selected ? 'true' : 'false'}"
        title="${esc(row.current.label)}"
      >${stack}</button>`;
    })
    .join('');

  const labels = ctx.rows
    .map((row) => {
      const short = SHORT_MONTH_LABELS[row.current.jalali_month] ?? row.current.label;
      const selected = row.current.month_key === ctx.selectedKey;
      return `<span class="chart-x-label${selected ? ' is-selected' : ''}">${esc(short)}</span>`;
    })
    .join('');

  return `
    <div class="chart-wrap">
      <div class="chart-area">
        ${thresholdLine}
        <div class="chart-cols">${cols}</div>
      </div>
      <div class="chart-labels" aria-hidden="true">${labels}</div>
    </div>
    <div class="chart-legend">
      <span class="legend-item"><i class="legend-dot legend-safe"></i>امن</span>
      <span class="legend-item"><i class="legend-dot legend-warning"></i>هشدار</span>
      <span class="legend-item"><i class="legend-dot legend-danger"></i>پرریسک</span>
      ${
        ctx.rows.some((row) => row.deltaAmount > 0)
          ? '<span class="legend-item"><i class="legend-dot legend-sim"></i>افزوده شبیه‌سازی</span>'
          : ''
      }
    </div>
    <div class="chart-foot">
      <span class="tiny">اوج بار ماهانه: <strong class="mono">${esc(money(ctx.peakAmount))}</strong></span>
      ${
        ctx.hasIncome
          ? `<span class="tiny">آستانه هشدار: ${thresholdLabel(ctx.thresholdRatio)} درآمد</span>`
          : '<span class="tiny">خط ۵۰٪ درآمد غیرفعال است</span>'
      }
    </div>`;
}

function detailHtml(ctx: AnalyticsContext): string {
  const row = ctx.selectedRow;
  if (!row) {
    return '<div class="month-detail-empty tiny">برای دیدن جزئیات هر ماه، ستون آن را در نمودار انتخاب کنید.</div>';
  }

  const current = row.current;
  const ratioLabel =
    current.income_ratio !== null
      ? `${faNum(Math.round(current.income_ratio * 100))}٪`
      : ctx.hasIncome
        ? '—'
        : 'درآمد ثبت نشده';

  return `
    <div class="month-detail">
      <div class="row-between">
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <strong>${esc(current.label)}</strong>
          ${row.deltaAmount > 0 ? '<span class="badge badge--info">با شبیه‌سازی</span>' : ''}
        </div>
        <span class="badge ${STATUS_BADGES[current.status]}">${esc(STATUS_LABELS[current.status])}</span>
      </div>
      <div class="month-detail-grid">
        <div>
          <span>کل بار ماه</span>
          <strong class="mono">${esc(money(current.total_amount))}</strong>
        </div>
        <div>
          <span>پرداخت‌شده</span>
          <strong class="mono">${esc(money(current.paid_amount))}</strong>
        </div>
        <div>
          <span>پرداخت‌نشده</span>
          <strong class="mono">${esc(money(current.unpaid_amount))}</strong>
        </div>
        <div>
          <span>تعداد اقساط</span>
          <strong class="mono">${faNum(current.installment_count)}</strong>
        </div>
        <div>
          <span>نسبت به درآمد</span>
          <strong class="mono">${esc(ratioLabel)}</strong>
        </div>
      </div>
      ${
        row.deltaAmount > 0
          ? `<div class="tiny month-detail-delta">از این مبلغ، ${esc(money(row.deltaAmount))} مربوط به طرح شبیه‌سازی‌شده است.</div>`
          : ''
      }
    </div>`;
}

function simulatorResultHtml(ctx: AnalyticsContext): string {
  const evaluation = ctx.evaluation;
  if (!evaluation.result) {
    return `
      <div class="sim-result sim-result--invalid">
        <p class="error-text" role="alert">${esc(evaluation.error)}</p>
        <p class="hint">مبلغ قسط، تعداد اقساط و نخستین سررسید را کامل کنید تا نتیجه شبیه‌سازی نمایش داده شود.</p>
      </div>`;
  }

  const result = evaluation.result;
  const verdict = result.verdict;
  const verdictLabel =
    verdict === 'safe' ? 'قابل‌تحمل / امن' : verdict === 'caution' ? 'احتیاط' : 'پرریسک';
  const verdictBadge =
    verdict === 'safe'
      ? 'badge--success'
      : verdict === 'caution'
        ? 'badge--warning'
        : 'badge--danger';

  let note =
    verdict === 'safe'
      ? `بار ماهانه در محدوده امن (زیر ${thresholdLabel(WARNING_THRESHOLD)} درآمد) باقی می‌ماند.`
      : verdict === 'caution'
        ? `بار ماهانه به محدوده هشدار (${thresholdLabel(WARNING_THRESHOLD)} تا ${thresholdLabel(RED_MONTH_THRESHOLD)} درآمد) رسیده است.`
        : `دست‌کم یک ماه از ${thresholdLabel(ctx.thresholdRatio)} درآمد ماهانه عبور می‌کند و فشار بالایی ایجاد می‌شود.`;
  if (verdict === 'caution' && !ctx.hasIncome) {
    note =
      'درآمد ماهانه ثبت نشده است؛ تا زمانی که درآمد ماهانه را در تنظیمات وارد کنید، ارزیابی محافظه‌کارانه «احتیاط» نمایش داده می‌شود.';
  }

  const maxRatioLabel =
    result.max_ratio !== null ? `${faNum(Math.round(result.max_ratio * 100))}٪` : '—';
  const threshold = thresholdLabel(ctx.thresholdRatio);

  return `
    <div class="sim-result sim-result--${verdict}">
      <div class="row-between">
        <span class="badge ${verdictBadge}">${esc(verdictLabel)}</span>
        <span class="tiny">نتیجه شبیه‌سازی</span>
      </div>
      <div class="sim-metrics">
        <div>
          <span>ماه‌های بالای ${threshold}</span>
          <strong class="mono">${faNum(result.red_months_count)}</strong>
        </div>
        <div>
          <span>ماه‌های بحرانی جدید</span>
          <strong class="mono">${faNum(result.new_red_months_count)}</strong>
        </div>
        <div>
          <span>بیشترین سهم از درآمد</span>
          <strong class="mono">${esc(maxRatioLabel)}</strong>
        </div>
      </div>
      <p class="hint">${esc(note)}</p>
    </div>`;
}

function incomeNotice(): string {
  return `
    <div class="income-notice">
      <span class="income-notice-icon">${icon('info')}</span>
      <div class="grow">
        <div class="income-notice-title">درآمد ماهانه ثبت نشده است</div>
        <div class="tiny">برای نمایش خط ۵۰٪ درآمد و ارزیابی دقیق فشار اقساط، درآمد ماهانه را در تنظیمات وارد کنید.</div>
      </div>
      <button type="button" class="btn btn-sm btn-soft" data-action="tab" data-tab="settings">
        تنظیمات
      </button>
    </div>`;
}

function intervalOptions(selectedRaw: string): string {
  const parsed = parseCount(selectedRaw, 1);
  const selected = parsed !== null && parsed >= 1 && parsed <= 12 ? parsed : 1;
  let html = '';
  for (let i = 1; i <= 12; i++) {
    html += `<option value="${i}"${i === selected ? ' selected' : ''}>هر ${faNum(i)} ماه</option>`;
  }
  return html;
}

function simulatorSectionHtml(ctx: AnalyticsContext): string {
  const sim = state.simulator;
  return `
    <section class="card stack" aria-label="شبیه‌ساز قسط جدید">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <div class="section-title">این قسط جدید رو بردارم؟</div>
          <div class="section-sub">اثر یک طرح فرضی را روی ۱۲ ماه آینده بسنجید</div>
        </div>
      </div>
      <form data-form="simulator" novalidate>
        <div class="form-grid">
          <div class="field field--full">
            <label class="label" for="sim-title">عنوان (اختیاری)</label>
            <input
              class="input"
              id="sim-title"
              name="title"
              maxlength="120"
              value="${esc(sim.title)}"
              placeholder="مثلاً گوشی موبایل"
              autocomplete="off"
            />
          </div>
          <div class="field">
            <label class="label" for="sim-amount">مبلغ هر قسط (تومان) <span class="req">*</span></label>
            <input
              class="input mono"
              id="sim-amount"
              name="amount"
              inputmode="numeric"
              type="${isBlurred() ? 'password' : 'text'}"
              value="${esc(sim.amount)}"
              placeholder="مثلاً ۲٬۰۰۰٬۰۰۰"
              autocomplete="off"
            />
          </div>
          <div class="field">
            <label class="label" for="sim-count">تعداد اقساط <span class="req">*</span></label>
            <input
              class="input mono"
              id="sim-count"
              name="installment_count"
              inputmode="numeric"
              value="${esc(sim.count)}"
              autocomplete="off"
            />
          </div>
          <div class="field field--full">
            <label class="label">نخستین سررسید <span class="req">*</span></label>
            ${jalaliFieldHtml('sim_first_due_date', sim.firstDueDate || todayIso(), 'نخستین سررسید')}
          </div>
          <div class="field">
            <label class="label" for="sim-interval">فاصله اقساط</label>
            <select class="select" id="sim-interval" name="interval_months">
              ${intervalOptions(sim.interval)}
            </select>
          </div>
          <div class="field sim-reset-field">
            <button type="button" class="btn btn-ghost btn-sm" data-action="reset-simulator">
              ${icon('x')} پاک کردن
            </button>
          </div>
        </div>
        <div id="sim-result" aria-live="polite">${simulatorResultHtml(ctx)}</div>
      </form>
    </section>`;
}

function milestonesCard(analytics: AnalyticsResponse): string {
  const todayKey = jalaliMonthKey(analytics.today_iso);
  const upcoming = analytics.freedom.relief_milestones.filter(
    (milestone) => milestone.month_key >= todayKey,
  );

  const items = upcoming
    .map(
      (milestone) => `
        <div class="relief-item">
          <div class="row-between">
            <strong class="relief-month">${esc(milestone.label)}</strong>
            <span class="relief-amount mono">+ ${esc(money(milestone.freed_amount))} در ماه</span>
          </div>
          <div class="relief-plans">
            ${
              milestone.finished_plan_titles.length > 0
                ? milestone.finished_plan_titles
                    .map((title) => `<span class="badge">${esc(title)}</span>`)
                    .join('')
                : '<span class="tiny">—</span>'
            }
          </div>
        </div>`,
    )
    .join('');

  const body =
    upcoming.length > 0
      ? `<div class="relief-list">${items}</div>`
      : '<div class="empty" style="padding:14px">هنوز نقطه تنفسی برای ماه‌های آینده ثبت نشده است.</div>';

  return `
    <section class="card stack" aria-label="نقاط تنفس پیش رو">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <div class="section-title">نقاط تنفس پیش رو</div>
          <div class="section-sub">ماه‌هایی که با پایان یک طرح، قسط ماهانه آزاد می‌شود</div>
        </div>
      </div>
      ${body}
    </section>`;
}

function analyticsContentHtml(ctx: AnalyticsContext): string {
  return `
    <section class="card stack" aria-label="نمودار بار اقساط ۱۲ ماه">
      <div class="section-head" style="margin-bottom:0">
        <div>
          <div class="section-title">بار اقساط ۱۲ ماه آینده</div>
          <div class="section-sub">
            ${ctx.hasIncome ? `خط‌چین ${thresholdLabel(ctx.thresholdRatio)} درآمد ماهانه` : 'درآمد ماهانه تنظیم نشده است'}
          </div>
        </div>
        <span class="badge badge--accent">۱۲ ماه</span>
      </div>
      ${ctx.hasIncome ? '' : incomeNotice()}
      <div id="analytics-chart">${chartBodyHtml(ctx)}</div>
      <div id="analytics-detail">${detailHtml(ctx)}</div>
    </section>
    ${simulatorSectionHtml(ctx)}
    ${milestonesCard(ctx.analytics)}`;
}

export function analyticsView(): string {
  const analytics = state.analytics;
  if (!analytics) {
    const body = state.analyticsError
      ? `<div class="empty">
          <strong>تحلیل در دسترس نیست</strong>
          ${esc(state.analyticsError)}
          <div style="margin-top:12px">
            <button type="button" class="btn btn-primary btn-sm" data-action="retry-analytics">
              ${icon('refresh')} تلاش دوباره
            </button>
          </div>
        </div>`
      : `<div class="empty">
          <strong>در حال محاسبه تحلیل…</strong>
          بار اقساط ۱۲ ماه آینده و شمارش معکوس آزادی از قسط آماده می‌شود.
        </div>`;
    return `<div class="main"><section class="card" aria-label="تحلیل و شبیه‌ساز">${body}</section></div>`;
  }

  return `<div class="main">${analyticsContentHtml(buildContext(analytics))}</div>`;
}

/**
 * Reads the simulator form into the shared draft state and refreshes only the
 * chart, month detail and verdict panels so typing never loses focus.
 */
export function syncSimulatorForm(form: HTMLFormElement): void {
  if (!state.analytics) return;

  const sim = state.simulator;
  sim.title = fieldValue(form, 'title');
  sim.amount = fieldValue(form, 'amount');
  sim.count = fieldValue(form, 'installment_count');
  sim.interval = fieldValue(form, 'interval_months') || '1';
  const due = readJalaliField(form, 'sim_first_due_date');
  if (due) sim.firstDueDate = due;

  const ctx = buildContext(state.analytics);
  const chart = document.getElementById('analytics-chart');
  if (chart) chart.innerHTML = chartBodyHtml(ctx);
  const detail = document.getElementById('analytics-detail');
  if (detail) detail.innerHTML = detailHtml(ctx);
  const result = document.getElementById('sim-result');
  if (result) result.innerHTML = simulatorResultHtml(ctx);
}
