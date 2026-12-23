import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  addJalaliMonths,
  diffDaysIso,
  formatJalaliDate,
  generateInProgressInstallments,
  generateInstallmentDates,
  getJalaliMonthKey,
  getJalaliMonthName,
  getTehranNow,
  gregorianToJalali,
  isValidIsoDate,
  jalaliToGregorianIso,
  pad2,
  parseIsoDate,
  shiftJalaliYearMonth,
  toIsoDate,
} from '../src/shared/jalali';
import {
  formatNumberFa,
  formatToman,
  PROVIDER_LIST,
  PROVIDER_TEMPLATES,
  THEME_LIST,
  THEME_MAP,
  toEnglishDigits,
  toPersianDigits,
} from '../src/shared/persian';

describe('Jalali calendar conversions', () => {
  it('converts known Gregorian dates to Jalali including leap Esfand 30', () => {
    expect(gregorianToJalali('2024-03-20')).toEqual({ jy: 1403, jm: 1, jd: 1 });
    // 1403 is a Jalali leap year: Esfand has 30 days -> 2025-03-20
    expect(gregorianToJalali('2025-03-20')).toEqual({ jy: 1403, jm: 12, jd: 30 });
    // 1404 is not leap: Esfand has 29 days -> 2026-03-20
    expect(gregorianToJalali('2026-03-20')).toEqual({ jy: 1404, jm: 12, jd: 29 });
    expect(gregorianToJalali('2026-03-21')).toEqual({ jy: 1405, jm: 1, jd: 1 });
    expect(gregorianToJalali('2026-12-22')).toEqual({ jy: 1405, jm: 10, jd: 1 });
  });

  it('converts Jalali dates to Gregorian ISO and clamps day to month length', () => {
    expect(jalaliToGregorianIso(1403, 12, 30)).toBe('2025-03-20');
    expect(jalaliToGregorianIso(1405, 7, 1)).toBe('2026-09-23');
    expect(jalaliToGregorianIso(1405, 10, 1)).toBe('2026-12-22');
    // 1405/12 has 29 days -> day 30 clamps to 29
    expect(jalaliToGregorianIso(1405, 12, 30)).toBe('2027-03-20');
    expect(jalaliToGregorianIso(1405, 12, 29)).toBe('2027-03-20');
  });

  it('handles month shifting across year boundaries', () => {
    expect(shiftJalaliYearMonth(1405, 12, 1)).toEqual({ jy: 1406, jm: 1 });
    expect(shiftJalaliYearMonth(1405, 1, -1)).toEqual({ jy: 1404, jm: 12 });
    expect(shiftJalaliYearMonth(1405, 5, 0)).toEqual({ jy: 1405, jm: 5 });
    expect(shiftJalaliYearMonth(1405, 5, 24)).toEqual({ jy: 1407, jm: 5 });
  });

  it('adds Jalali months with anchor-day clamping', () => {
    // Azar 1405 day 1 + 1 month = Dey 1405 day 1
    expect(addJalaliMonths('2026-12-22', 1)).toBe('2027-01-21');
    // Shahrivar 31 (1403-06-31 = 2024-09-21) + 1 month -> Mehr has 30 days -> day 30
    expect(addJalaliMonths('2024-09-21', 1)).toBe('2024-10-21');
    expect(gregorianToJalali(addJalaliMonths('2024-09-21', 1))).toEqual({ jy: 1403, jm: 7, jd: 30 });
    // Esfand 30 (leap 1403) + 1 month -> Farvardin 30
    expect(addJalaliMonths('2025-03-20', 1)).toBe('2025-04-19');
    // Esfand 30 (leap 1403) + 12 months -> Esfand 1404 only has 29 days
    expect(addJalaliMonths('2025-03-20', 12)).toBe('2026-03-20');
    expect(addJalaliMonths('2026-12-22', 0)).toBe('2026-12-22');
    // explicit anchor day overrides start day; 1405/08 has 30 days -> day 30 = 2026-11-21
    expect(addJalaliMonths('2026-09-23', 1, 31)).toBe('2026-11-21');
    expect(gregorianToJalali(addJalaliMonths('2026-09-23', 1, 31))).toEqual({ jy: 1405, jm: 8, jd: 30 });
  });

  it('generates monthly installment dates with interval support and anchor day', () => {
    expect(generateInstallmentDates('2026-09-23', 4, 1)).toEqual([
      '2026-09-23',
      '2026-10-23',
      '2026-11-22',
      '2026-12-22',
    ]);
    expect(generateInstallmentDates('2026-09-23', 4, 2)).toEqual([
      '2026-09-23',
      '2026-11-22',
      '2027-01-21',
      '2027-03-21',
    ]);
    expect(generateInstallmentDates('2026-09-23', 0, 1)).toEqual([]);
  });

  it('generates in-progress installments with paid history before next due date', () => {
    const gen = generateInProgressInstallments({
      nextDueIso: '2026-09-23',
      totalCount: 4,
      paidCount: 1,
      intervalMonths: 1,
    });
    expect(gen.firstDueDate).toBe('2026-08-23');
    expect(gen.all).toHaveLength(4);
    expect(gen.paid).toHaveLength(1);
    expect(gen.remaining).toHaveLength(3);
    expect(gen.paid[0]).toEqual({ index: 1, due_date: '2026-08-23', paid_at: '2026-08-23T12:00:00Z' });
    expect(gen.remaining).toEqual([
      { index: 2, due_date: '2026-09-23', paid_at: null },
      { index: 3, due_date: '2026-10-23', paid_at: null },
      { index: 4, due_date: '2026-11-22', paid_at: null },
    ]);
    expect(gen.all.map((s) => s.index)).toEqual([1, 2, 3, 4]);
  });

  it('supports zero paid installments and interval > 1 in progress generation', () => {
    const gen = generateInProgressInstallments({
      nextDueIso: '2026-09-23',
      totalCount: 3,
      paidCount: 0,
      intervalMonths: 2,
    });
    expect(gen.paid).toEqual([]);
    expect(gen.firstDueDate).toBe('2026-09-23');
    expect(gen.remaining.map((s) => s.due_date)).toEqual(['2026-09-23', '2026-11-22', '2027-01-21']);
  });

  it('validates ISO dates strictly (format and real calendar day)', () => {
    expect(isValidIsoDate('2026-12-22')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2023-02-29')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-00-10')).toBe(false);
    expect(isValidIsoDate('2026-04-31')).toBe(false);
    expect(isValidIsoDate('2026-12-22T00:00:00Z')).toBe(false);
    expect(isValidIsoDate('2026-1-2')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
    expect(isValidIsoDate(20261222)).toBe(false);
    expect(isValidIsoDate(null)).toBe(false);
  });

  it('formats Jalali dates in long, short and monthYear styles with Persian digits', () => {
    expect(formatJalaliDate('2026-12-22', 'long')).toBe('۱ دی ۱۴۰۵');
    expect(formatJalaliDate('2026-12-22', 'short')).toBe('۱۴۰۵/۱۰/۰۱');
    expect(formatJalaliDate('2026-12-22', 'monthYear')).toBe('دی ۱۴۰۵');
    expect(formatJalaliDate('2025-03-20', 'long')).toBe('۳۰ اسفند ۱۴۰۳');
    expect(formatJalaliDate('2026-12-22')).toBe('۱ دی ۱۴۰۵');
  });

  it('exposes month names, month keys and small date helpers', () => {
    expect(getJalaliMonthName(1)).toBe('فروردین');
    expect(getJalaliMonthName(12)).toBe('اسفند');
    expect(getJalaliMonthName(13)).toBe('');
    expect(getJalaliMonthKey(1405, 10)).toBe('1405-10');
    expect(pad2(7)).toBe('07');
    expect(parseIsoDate('2026-12-22T10:00:00Z')).toEqual({ gy: 2026, gm: 12, gd: 22 });
    expect(toIsoDate(2026, 1, 5)).toBe('2026-01-05');
    expect(diffDaysIso('2026-12-20', '2026-12-22')).toBe(2);
    expect(diffDaysIso('2026-12-22', '2026-12-20')).toBe(-2);
    expect(diffDaysIso('2026-03-20', '2026-03-21')).toBe(1);
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('computes Tehran wall-clock date/time including Friday detection', () => {
    // 2026-12-22T20:30:00Z = 2026-12-23 00:00 Asia/Tehran (UTC+03:30)
    const midnight = getTehranNow(new Date('2026-12-22T20:30:00Z'));
    expect(midnight.isoDate).toBe('2026-12-23');
    expect(midnight.hour).toBe(0);
    expect(midnight.minute).toBe(0);
    expect(midnight.weekdayShort).toBe('Wed');
    expect(midnight.isFriday).toBe(false);

    // Friday 2026-12-25 13:30 Tehran
    const friday = getTehranNow(new Date('2026-12-25T10:00:00Z'));
    expect(friday.isoDate).toBe('2026-12-25');
    expect(friday.hour).toBe(13);
    expect(friday.minute).toBe(30);
    expect(friday.isFriday).toBe(true);
  });
});

describe('Persian helpers', () => {
  it('converts ASCII digits to Persian digits', () => {
    expect(toPersianDigits('1405/10/01')).toBe('۱۴۰۵/۱۰/۰۱');
    expect(toPersianDigits(1234567890)).toBe('۱۲۳۴۵۶۷۸۹۰');
    expect(toPersianDigits('abc')).toBe('abc');
  });

  it('normalizes Persian and Arabic-Indic digits to ASCII', () => {
    expect(toEnglishDigits('۱۲۳۴۵۶۷۸۹۰')).toBe('1234567890');
    expect(toEnglishDigits('١٢٣٤٥٦٧٨٩٠')).toBe('1234567890');
    expect(toEnglishDigits('مبلغ ۲۵۰ هزار')).toBe('مبلغ 250 هزار');
    expect(toEnglishDigits('1234')).toBe('1234');
  });

  it('formats numbers and Toman with rounding and masking', () => {
    expect(formatNumberFa(1349000)).toBe('۱,۳۴۹,۰۰۰');
    expect(formatNumberFa(0)).toBe('۰');
    expect(formatToman(2500000)).toBe('۲,۵۰۰,۰۰۰ تومان');
    expect(formatToman(2500000.4)).toBe('۲,۵۰۰,۰۰۰ تومان');
    expect(formatToman(2500000, true)).toBe('•••,••• تومان');
  });

  it('keeps theme and provider metadata complete', () => {
    expect(THEME_LIST.map((t) => t.id)).toEqual(['navy', 'green', 'teal', 'graphite']);
    for (const theme of THEME_LIST) {
      expect(THEME_MAP[theme.id]).toBe(theme);
    }
    expect(PROVIDER_LIST.map((p) => p.id)).toEqual([
      'bank_loan',
      'store',
      'digipay',
      'snapppay',
      'car',
      'other',
    ]);
    for (const p of PROVIDER_LIST) {
      expect(PROVIDER_TEMPLATES[p.id]).toBe(p);
    }
  });
});
