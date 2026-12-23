/**
 * Pure financial intelligence engine shared by the Worker and future clients.
 * All money values are integer Toman; dates are ISO-8601 calendar dates.
 * Month bucketing and installment stepping reuse the Jalali calendar helpers.
 */
import {
  diffDaysIso,
  formatJalaliDate,
  generateInstallmentDates,
  getJalaliMonthKey,
  getJalaliMonthName,
  gregorianToJalali,
  shiftJalaliYearMonth,
} from './jalali';
import { toPersianDigits } from './persian';
import type {
  DebtFreedomSummary,
  MonthlyLoadBucket,
  MonthlyLoadStatus,
  ReliefMilestone,
  SimulationDraft,
  SimulationResult,
} from './types';

export const RED_MONTH_THRESHOLD = 0.5;
export const WARNING_THRESHOLD = 0.35;
export const DEFAULT_MONTH_WINDOW = 12;

export interface AnalyticsInstallmentInput {
  plan_id?: number;
  due_date: string;
  amount: number;
  paid_at: string | null;
  archived?: boolean;
}

export interface AnalyticsPlanInput {
  id: number;
  title: string;
  default_amount: number;
  archived?: boolean;
}

function roundRatio(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function formatMonthLabel(jy: number, jm: number): string {
  return `${getJalaliMonthName(jm)} ${toPersianDigits(jy)}`;
}

function classifyRatio(ratio: number | null): MonthlyLoadStatus {
  if (ratio === null) return 'safe';
  if (ratio < WARNING_THRESHOLD) return 'safe';
  if (ratio <= RED_MONTH_THRESHOLD) return 'warning';
  return 'danger';
}

function applyFinancialFields(bucket: MonthlyLoadBucket, monthlyIncome: number | null): void {
  bucket.unpaid_amount = bucket.total_amount - bucket.paid_amount;
  if (monthlyIncome !== null && monthlyIncome > 0) {
    bucket.income_ratio = roundRatio(bucket.total_amount / monthlyIncome);
  } else {
    bucket.income_ratio = null;
  }
  bucket.status = classifyRatio(bucket.income_ratio);
  bucket.is_red_month = bucket.income_ratio !== null && bucket.income_ratio > RED_MONTH_THRESHOLD;
}

/**
 * Builds `monthCount` consecutive Jalali monthly load buckets starting at the
 * current Jalali month of `todayIso`, grouping installments by due-date month.
 */
export function buildMonthlyLoad(
  installments: readonly Pick<AnalyticsInstallmentInput, 'due_date' | 'amount' | 'paid_at'>[],
  monthlyIncome: number | null,
  todayIso: string,
  monthCount: number = DEFAULT_MONTH_WINDOW
): MonthlyLoadBucket[] {
  const today = gregorianToJalali(todayIso);
  const months: MonthlyLoadBucket[] = [];
  const byKey = new Map<string, MonthlyLoadBucket>();

  for (let i = 0; i < monthCount; i++) {
    const { jy, jm } = shiftJalaliYearMonth(today.jy, today.jm, i);
    const monthKey = getJalaliMonthKey(jy, jm);
    const bucket: MonthlyLoadBucket = {
      month_key: monthKey,
      label: formatMonthLabel(jy, jm),
      jalali_year: jy,
      jalali_month: jm,
      total_amount: 0,
      paid_amount: 0,
      unpaid_amount: 0,
      installment_count: 0,
      income_ratio: null,
      status: 'safe',
      is_red_month: false,
    };
    months.push(bucket);
    byKey.set(monthKey, bucket);
  }

  for (const inst of installments) {
    const due = gregorianToJalali(inst.due_date);
    const key = getJalaliMonthKey(due.jy, due.jm);
    const bucket = byKey.get(key);
    if (!bucket) continue;
    const amount = Number(inst.amount) || 0;
    bucket.total_amount += amount;
    if (inst.paid_at) bucket.paid_amount += amount;
    bucket.installment_count += 1;
  }

  for (const bucket of months) {
    applyFinancialFields(bucket, monthlyIncome);
  }
  return months;
}

/**
 * Summarizes debt freedom for active (non-archived) plans:
 * latest unpaid due date, countdown, progress and monthly relief milestones.
 */
export function calculateDebtFreedom(
  plans: readonly AnalyticsPlanInput[],
  installments: readonly AnalyticsInstallmentInput[],
  todayIso: string
): DebtFreedomSummary {
  const activePlans = plans.filter((p) => !p.archived);
  const activeIds = new Set(activePlans.map((p) => p.id));
  const scoped = installments.filter(
    (i) => i.plan_id !== undefined && activeIds.has(i.plan_id) && i.archived !== true
  );

  let totalPaid = 0;
  let totalRemaining = 0;
  let debtFreeDate: string | null = null;
  for (const inst of scoped) {
    const amount = Number(inst.amount) || 0;
    if (inst.paid_at) {
      totalPaid += amount;
    } else {
      totalRemaining += amount;
      if (debtFreeDate === null || inst.due_date > debtFreeDate) {
        debtFreeDate = inst.due_date;
      }
    }
  }

  const isDebtFree = debtFreeDate === null;
  const totalDebt = totalPaid + totalRemaining;
  const progressPercent =
    totalDebt > 0
      ? Math.min(100, Math.max(0, Math.round((totalPaid / totalDebt) * 100)))
      : 100;

  // Group plans by the Jalali month AFTER each plan's final unpaid installment.
  const milestoneMap = new Map<
    string,
    { jy: number; jm: number; freed_amount: number; finished_plan_titles: string[] }
  >();
  for (const plan of activePlans) {
    const planInstallments = scoped.filter((i) => i.plan_id === plan.id);
    let finalUnpaidDue: string | null = null;
    for (const inst of planInstallments) {
      if (inst.paid_at) continue;
      if (finalUnpaidDue === null || inst.due_date > finalUnpaidDue) {
        finalUnpaidDue = inst.due_date;
      }
    }
    if (finalUnpaidDue === null) continue;
    const finalMonth = gregorianToJalali(finalUnpaidDue);
    const relief = shiftJalaliYearMonth(finalMonth.jy, finalMonth.jm, 1);
    const key = getJalaliMonthKey(relief.jy, relief.jm);
    const existing = milestoneMap.get(key);
    const freed = Number(plan.default_amount) || 0;
    if (existing) {
      existing.freed_amount += freed;
      existing.finished_plan_titles.push(plan.title);
    } else {
      milestoneMap.set(key, {
        jy: relief.jy,
        jm: relief.jm,
        freed_amount: freed,
        finished_plan_titles: [plan.title],
      });
    }
  }

  const reliefMilestones: ReliefMilestone[] = Array.from(milestoneMap.entries())
    .map(([month_key, group]) => ({
      month_key,
      label: formatMonthLabel(group.jy, group.jm),
      freed_amount: group.freed_amount,
      finished_plan_titles: group.finished_plan_titles,
    }))
    .sort((a, b) => a.month_key.localeCompare(b.month_key));

  const todayJalali = gregorianToJalali(todayIso);
  const todayMonthKey = getJalaliMonthKey(todayJalali.jy, todayJalali.jm);
  const nextRelief = reliefMilestones.find((m) => m.month_key >= todayMonthKey) ?? null;

  const daysRemaining = debtFreeDate ? Math.max(0, diffDaysIso(todayIso, debtFreeDate)) : 0;

  return {
    is_debt_free: isDebtFree,
    debt_free_date: debtFreeDate,
    debt_free_jalali: debtFreeDate ? formatJalaliDate(debtFreeDate, 'long') : null,
    days_remaining: daysRemaining,
    total_remaining_debt: totalRemaining,
    total_paid_debt: totalPaid,
    progress_percent: progressPercent,
    next_relief: nextRelief,
    relief_milestones: reliefMilestones,
  };
}

/**
 * Simulates adding a hypothetical plan on top of current monthly buckets.
 * Uses the same Jalali date stepping as real plan creation.
 */
export function simulateNewPlan(
  currentMonths: readonly MonthlyLoadBucket[],
  monthlyIncome: number | null,
  draft: SimulationDraft
): SimulationResult {
  const months: MonthlyLoadBucket[] = currentMonths.map((m) => ({ ...m }));
  const byKey = new Map(months.map((m) => [m.month_key, m]));

  const dueDates = generateInstallmentDates(
    draft.first_due_date,
    draft.installment_count,
    draft.interval_months
  );
  const amount = Number(draft.amount) || 0;
  for (const dueDate of dueDates) {
    const due = gregorianToJalali(dueDate);
    const key = getJalaliMonthKey(due.jy, due.jm);
    const bucket = byKey.get(key);
    if (!bucket) continue;
    bucket.total_amount += amount;
    bucket.installment_count += 1;
  }

  for (const bucket of months) {
    applyFinancialFields(bucket, monthlyIncome);
  }

  const redMonthsCount = months.reduce((n, m) => n + (m.is_red_month ? 1 : 0), 0);
  let newRedMonthsCount = 0;
  for (let i = 0; i < months.length; i++) {
    if (months[i].is_red_month && !currentMonths[i].is_red_month) {
      newRedMonthsCount += 1;
    }
  }
  let maxRatio: number | null = null;
  for (const month of months) {
    if (month.income_ratio === null) continue;
    if (maxRatio === null || month.income_ratio > maxRatio) {
      maxRatio = month.income_ratio;
    }
  }

  let verdict: SimulationResult['verdict'];
  if (monthlyIncome === null || monthlyIncome <= 0) {
    verdict = 'caution';
  } else if (redMonthsCount > 0) {
    verdict = 'risky';
  } else if (maxRatio !== null && maxRatio >= WARNING_THRESHOLD) {
    verdict = 'caution';
  } else {
    verdict = 'safe';
  }

  return {
    months,
    red_months_count: redMonthsCount,
    new_red_months_count: newRedMonthsCount,
    max_ratio: maxRatio,
    verdict,
  };
}
