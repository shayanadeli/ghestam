import { describe, expect, it } from 'vitest';
import {
  buildMonthlyLoad,
  calculateDebtFreedom,
  RED_MONTH_THRESHOLD,
  simulateNewPlan,
  WARNING_THRESHOLD,
} from '../src/shared/analytics';
import {
  formatJalaliDate,
  generateInstallmentDates,
  getJalaliMonthKey,
  gregorianToJalali,
  jalaliToGregorianIso,
} from '../src/shared/jalali';

const INCOME = 10_000_000;

function monthKeyOf(iso: string): string {
  const j = gregorianToJalali(iso);
  return getJalaliMonthKey(j.jy, j.jm);
}

describe('buildMonthlyLoad', () => {
  it('builds 12 consecutive Jalali months across a year rollover and groups installments', () => {
    const todayIso = '2026-12-22'; // 1405-10-01
    const months = buildMonthlyLoad(
      [
        { due_date: '2026-12-22', amount: 3_000_000, paid_at: '2026-12-22T10:00:00.000Z' },
        { due_date: '2026-12-23', amount: 3_000_000, paid_at: null },
        { due_date: '2027-03-21', amount: 5_000_000, paid_at: null }, // 1406-01-01
        { due_date: '2026-09-23', amount: 9_000_000, paid_at: null }, // outside forward window
      ],
      20_000_000,
      todayIso
    );

    expect(months).toHaveLength(12);
    expect(months[0]).toMatchObject({
      month_key: '1405-10',
      label: 'دی ۱۴۰۵',
      jalali_year: 1405,
      jalali_month: 10,
      total_amount: 6_000_000,
      paid_amount: 3_000_000,
      unpaid_amount: 3_000_000,
      installment_count: 2,
      income_ratio: 0.3,
      status: 'safe',
      is_red_month: false,
    });
    expect(months.map((m) => m.month_key)).toEqual([
      '1405-10',
      '1405-11',
      '1405-12',
      '1406-01',
      '1406-02',
      '1406-03',
      '1406-04',
      '1406-05',
      '1406-06',
      '1406-07',
      '1406-08',
      '1406-09',
    ]);
    expect(months[3]).toMatchObject({
      month_key: '1406-01',
      jalali_year: 1406,
      jalali_month: 1,
      total_amount: 5_000_000,
      unpaid_amount: 5_000_000,
      installment_count: 1,
      income_ratio: 0.25,
      status: 'safe',
    });
    expect(months.reduce((sum, m) => sum + m.total_amount, 0)).toBe(11_000_000);
  });

  it('groups leap Esfand 30 and non-leap Esfand 29 into their correct Jalali months', () => {
    // 1403 is leap (Esfand has 30 days): 2025-03-20 is 1403-12-30.
    const leap = buildMonthlyLoad(
      [
        { due_date: '2025-03-19', amount: 500_000, paid_at: null }, // 1403-12-29
        { due_date: '2025-03-20', amount: 1_000_000, paid_at: null }, // 1403-12-30
        { due_date: '2025-03-21', amount: 2_000_000, paid_at: null }, // 1404-01-01
      ],
      INCOME,
      '2025-03-01',
      4
    );
    expect(leap[0].month_key).toBe('1403-12');
    expect(leap[0]).toMatchObject({ total_amount: 1_500_000, installment_count: 2 });
    expect(leap[1].month_key).toBe('1404-01');
    expect(leap[1]).toMatchObject({ total_amount: 2_000_000, installment_count: 1 });

    // 1404 is not leap (Esfand has 29 days): 2026-03-20 is 1404-12-29.
    const nonLeap = buildMonthlyLoad(
      [
        { due_date: '2026-03-19', amount: 700_000, paid_at: null }, // 1404-12-28
        { due_date: '2026-03-20', amount: 800_000, paid_at: null }, // 1404-12-29
        { due_date: '2026-03-21', amount: 900_000, paid_at: null }, // 1405-01-01
      ],
      INCOME,
      '2026-02-20',
      4
    );
    expect(nonLeap[0].month_key).toBe('1404-12');
    expect(nonLeap[0]).toMatchObject({ total_amount: 1_500_000, installment_count: 2 });
    expect(nonLeap[1].month_key).toBe('1405-01');
    expect(nonLeap[1]).toMatchObject({ total_amount: 900_000, installment_count: 1 });
  });

  it('classifies income ratio thresholds and red months', () => {
    const months = buildMonthlyLoad(
      [
        { due_date: jalaliToGregorianIso(1405, 10, 1), amount: 3_499_000, paid_at: null }, // 0.3499 safe
        { due_date: jalaliToGregorianIso(1405, 11, 1), amount: 3_500_000, paid_at: null }, // 0.35 warning
        { due_date: jalaliToGregorianIso(1405, 12, 1), amount: 5_000_000, paid_at: null }, // 0.50 warning
        { due_date: jalaliToGregorianIso(1406, 1, 1), amount: 5_001_000, paid_at: null }, // 0.5001 danger/red
      ],
      INCOME,
      jalaliToGregorianIso(1405, 10, 1),
      4
    );

    expect(WARNING_THRESHOLD).toBe(0.35);
    expect(RED_MONTH_THRESHOLD).toBe(0.5);
    expect(months[0]).toMatchObject({ income_ratio: 0.3499, status: 'safe', is_red_month: false });
    expect(months[1]).toMatchObject({ income_ratio: 0.35, status: 'warning', is_red_month: false });
    expect(months[2]).toMatchObject({ income_ratio: 0.5, status: 'warning', is_red_month: false });
    expect(months[3]).toMatchObject({ income_ratio: 0.5001, status: 'danger', is_red_month: true });
  });

  it('rounds income_ratio to 4 decimals', () => {
    const months = buildMonthlyLoad(
      [{ due_date: '2026-12-22', amount: 1_000_000, paid_at: null }],
      3_000_000,
      '2026-12-22',
      1
    );
    expect(months[0].income_ratio).toBe(0.3333);
    expect(months[0].status).toBe('safe');
  });

  it('handles null and non-positive monthly income without ratios or red months', () => {
    for (const income of [null, 0, -100]) {
      const months = buildMonthlyLoad(
        [{ due_date: '2026-12-22', amount: 50_000_000, paid_at: null }],
        income,
        '2026-12-22',
        2
      );
      expect(months[0]).toMatchObject({
        total_amount: 50_000_000,
        income_ratio: null,
        status: 'safe',
        is_red_month: false,
      });
      expect(months[1]).toMatchObject({
        total_amount: 0,
        income_ratio: null,
        status: 'safe',
        is_red_month: false,
      });
    }
  });
});

describe('calculateDebtFreedom', () => {
  it('summarizes active debt countdown, progress and grouped relief milestones', () => {
    const plans = [
      { id: 1, title: 'A', default_amount: 3_000_000, archived: false },
      { id: 2, title: 'B', default_amount: 2_000_000, archived: false },
      { id: 3, title: 'C', default_amount: 1_000_000, archived: false },
      { id: 4, title: 'Archived', default_amount: 9_000_000, archived: true },
    ];
    const installments = [
      { plan_id: 1, due_date: '2026-11-22', amount: 1_000_000, paid_at: '2026-11-22T08:00:00.000Z' },
      { plan_id: 1, due_date: '2027-01-21', amount: 1_000_000, paid_at: null },
      { plan_id: 1, due_date: '2027-02-20', amount: 1_000_000, paid_at: null }, // final: 1405-12
      { plan_id: 2, due_date: '2026-12-22', amount: 500_000, paid_at: '2026-12-22T08:00:00.000Z' },
      { plan_id: 2, due_date: '2027-02-20', amount: 500_000, paid_at: null }, // final: 1405-12
      { plan_id: 3, due_date: '2027-03-21', amount: 1_000_000, paid_at: null }, // final: 1406-01
      { plan_id: 4, due_date: '2027-03-21', amount: 9_000_000, paid_at: null },
    ];

    const freedom = calculateDebtFreedom(plans, installments, '2026-12-22');

    expect(freedom.is_debt_free).toBe(false);
    expect(freedom.debt_free_date).toBe('2027-03-21');
    expect(freedom.debt_free_jalali).toBe(formatJalaliDate('2027-03-21', 'long'));
    expect(freedom.debt_free_jalali).toBe('۱ فروردین ۱۴۰۶');
    expect(freedom.days_remaining).toBe(89);
    expect(freedom.total_paid_debt).toBe(1_500_000);
    expect(freedom.total_remaining_debt).toBe(3_500_000);
    expect(freedom.progress_percent).toBe(30);
    expect(freedom.relief_milestones).toEqual([
      {
        month_key: '1406-01',
        label: 'فروردین ۱۴۰۶',
        freed_amount: 5_000_000,
        finished_plan_titles: ['A', 'B'],
      },
      {
        month_key: '1406-02',
        label: 'اردیبهشت ۱۴۰۶',
        freed_amount: 1_000_000,
        finished_plan_titles: ['C'],
      },
    ]);
    expect(freedom.next_relief).toEqual(freedom.relief_milestones[0]);
  });

  it('reports debt-free state when no active plan has unpaid installments', () => {
    const plans = [{ id: 1, title: 'Paid off', default_amount: 2_000_000, archived: false }];
    const installments = [
      { plan_id: 1, due_date: '2026-11-22', amount: 2_000_000, paid_at: '2026-11-22T08:00:00.000Z' },
    ];
    const freedom = calculateDebtFreedom(plans, installments, '2026-12-22');
    expect(freedom).toEqual({
      is_debt_free: true,
      debt_free_date: null,
      debt_free_jalali: null,
      days_remaining: 0,
      total_remaining_debt: 0,
      total_paid_debt: 2_000_000,
      progress_percent: 100,
      next_relief: null,
      relief_milestones: [],
    });

    const empty = calculateDebtFreedom([], [], '2026-12-22');
    expect(empty.is_debt_free).toBe(true);
    expect(empty.total_remaining_debt).toBe(0);
    expect(empty.progress_percent).toBe(100);
  });

  it('clamps overdue unpaid debt countdown to zero days remaining', () => {
    const plans = [{ id: 1, title: 'Overdue', default_amount: 1_000_000, archived: false }];
    const installments = [{ plan_id: 1, due_date: '2026-12-01', amount: 1_000_000, paid_at: null }];
    const freedom = calculateDebtFreedom(plans, installments, '2026-12-22');
    expect(freedom.is_debt_free).toBe(false);
    expect(freedom.days_remaining).toBe(0);
    // Relief month (1405-10) is not before the current month, so it remains upcoming.
    expect(freedom.next_relief?.month_key).toBe('1405-10');
  });
});

describe('simulateNewPlan', () => {
  const todayIso = '2026-12-22';

  it('overlays hypothetical installments using the shared Jalali stepping logic', () => {
    const current = buildMonthlyLoad([], INCOME, todayIso, 12);
    const draft = {
      title: 'Phone',
      amount: 1_000_000,
      installment_count: 3,
      first_due_date: '2026-12-22',
      interval_months: 2,
    };
    const result = simulateNewPlan(current, INCOME, draft);

    expect(result.verdict).toBe('safe');
    expect(result.red_months_count).toBe(0);
    expect(result.new_red_months_count).toBe(0);
    expect(result.max_ratio).toBe(0.1);

    const expectedKeys = generateInstallmentDates(draft.first_due_date, draft.installment_count, draft.interval_months).map(
      monthKeyOf
    );
    const affected = result.months.filter((m) => m.total_amount > 0);
    expect(affected.map((m) => m.month_key)).toEqual(expectedKeys);
    for (const month of affected) {
      expect(month).toMatchObject({
        total_amount: 1_000_000,
        unpaid_amount: 1_000_000,
        installment_count: 1,
        income_ratio: 0.1,
        status: 'safe',
        is_red_month: false,
      });
    }
    // Input buckets are never mutated.
    expect(current.every((m) => m.total_amount === 0 && m.installment_count === 0)).toBe(true);
  });

  it('returns safe, caution and risky verdicts at the documented thresholds', () => {
    const current = buildMonthlyLoad([], INCOME, todayIso, 12);

    const safe = simulateNewPlan(current, INCOME, {
      amount: 3_499_000,
      installment_count: 1,
      first_due_date: '2026-12-22',
      interval_months: 1,
    });
    expect(safe.max_ratio).toBe(0.3499);
    expect(safe.verdict).toBe('safe');
    expect(safe.red_months_count).toBe(0);

    const caution = simulateNewPlan(current, INCOME, {
      amount: 3_500_000,
      installment_count: 1,
      first_due_date: '2026-12-22',
      interval_months: 1,
    });
    expect(caution.max_ratio).toBe(0.35);
    expect(caution.verdict).toBe('caution');
    expect(caution.red_months_count).toBe(0);

    const cautionAtHalf = simulateNewPlan(current, INCOME, {
      amount: 5_000_000,
      installment_count: 1,
      first_due_date: '2026-12-22',
      interval_months: 1,
    });
    expect(cautionAtHalf.max_ratio).toBe(0.5);
    expect(cautionAtHalf.verdict).toBe('caution');
    expect(cautionAtHalf.red_months_count).toBe(0);

    const risky = simulateNewPlan(current, INCOME, {
      amount: 5_001_000,
      installment_count: 1,
      first_due_date: '2026-12-22',
      interval_months: 1,
    });
    expect(risky.max_ratio).toBe(0.5001);
    expect(risky.verdict).toBe('risky');
    expect(risky.red_months_count).toBe(1);
    expect(risky.new_red_months_count).toBe(1);
    expect(risky.months[0]).toMatchObject({
      total_amount: 5_001_000,
      income_ratio: 0.5001,
      status: 'danger',
      is_red_month: true,
    });
  });

  it('counts only newly created red months when some months were already red', () => {
    const current = buildMonthlyLoad(
      [{ due_date: '2026-12-22', amount: 6_000_000, paid_at: null }],
      INCOME,
      todayIso,
      12
    );
    expect(current[0].is_red_month).toBe(true);

    const result = simulateNewPlan(current, INCOME, {
      amount: 6_000_000,
      installment_count: 1,
      first_due_date: jalaliToGregorianIso(1405, 12, 1),
      interval_months: 1,
    });
    expect(result.red_months_count).toBe(2);
    expect(result.new_red_months_count).toBe(1);
    expect(result.verdict).toBe('risky');
    expect(result.months.find((m) => m.month_key === '1405-12')?.is_red_month).toBe(true);
  });

  it('returns caution when monthly income is null or non-positive', () => {
    for (const income of [null, 0]) {
      const current = buildMonthlyLoad([], income, todayIso, 12);
      const result = simulateNewPlan(current, income, {
        amount: 9_000_000,
        installment_count: 2,
        first_due_date: '2026-12-22',
        interval_months: 1,
      });
      expect(result.verdict).toBe('caution');
      expect(result.max_ratio).toBeNull();
      expect(result.red_months_count).toBe(0);
      expect(result.new_red_months_count).toBe(0);
      expect(result.months.every((m) => m.income_ratio === null && m.status === 'safe')).toBe(true);
    }
  });
});
