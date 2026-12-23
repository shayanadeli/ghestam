/**
 * Jalali (Solar Hijri) calendar helpers built on jalaali-js.
 * Shared by the Telegram bot, reminders, ICS feed and REST API.
 */
import { toJalaali, toGregorian, jalaaliMonthLength } from 'jalaali-js';
import { toPersianDigits } from './persian';
import type { IsoDateParts, JalaliDate, TehranNow } from './types';

export const JALALI_MONTH_NAMES: string[] = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseIsoDate(iso: string): IsoDateParts {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return { gy: y, gm: m, gd: d };
}

export function isValidIsoDate(iso: unknown): iso is string {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const { gy, gm, gd } = parseIsoDate(iso);
  if (gm < 1 || gm > 12 || gd < 1 || gd > 31) return false;
  const d = new Date(Date.UTC(gy, gm - 1, gd));
  return d.getUTCFullYear() === gy && d.getUTCMonth() + 1 === gm && d.getUTCDate() === gd;
}

export function toIsoDate(gy: number, gm: number, gd: number): string {
  return `${gy}-${pad2(gm)}-${pad2(gd)}`;
}

export function gregorianToJalali(iso: string): JalaliDate {
  const { gy, gm, gd } = parseIsoDate(iso);
  const j = toJalaali(gy, gm, gd);
  return { jy: j.jy, jm: j.jm, jd: j.jd };
}

export function jalaliToGregorianIso(jy: number, jm: number, jd: number): string {
  const maxDay = jalaaliMonthLength(jy, jm);
  const clampedDay = Math.min(Math.max(1, jd), maxDay);
  const { gy, gm, gd } = toGregorian(jy, jm, clampedDay);
  return toIsoDate(gy, gm, gd);
}

export function shiftJalaliYearMonth(jy: number, jm: number, deltaMonths: number): { jy: number; jm: number } {
  const totalMonths = jy * 12 + (jm - 1) + deltaMonths;
  const nextJy = Math.floor(totalMonths / 12);
  const nextJm = (((totalMonths % 12) + 12) % 12) + 1;
  return { jy: nextJy, jm: nextJm };
}

/** Adds Jalali months while keeping the original day-of-month when possible (clamped to month length). */
export function addJalaliMonths(startIso: string, monthsToAdd: number, anchorDay?: number): string {
  const start = gregorianToJalali(startIso);
  const desiredDay = anchorDay ?? start.jd;
  const { jy, jm } = shiftJalaliYearMonth(start.jy, start.jm, monthsToAdd);
  const maxDay = jalaaliMonthLength(jy, jm);
  const clampedDay = Math.min(Math.max(1, desiredDay), maxDay);
  return jalaliToGregorianIso(jy, jm, clampedDay);
}

export function generateInstallmentDates(firstDueIso: string, count: number, intervalMonths = 1): string[] {
  const anchor = gregorianToJalali(firstDueIso);
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    dates.push(addJalaliMonths(firstDueIso, i * intervalMonths, anchor.jd));
  }
  return dates;
}

export interface GeneratedSlot {
  index: number;
  due_date: string;
  paid_at: string | null;
}

export interface GenerateInProgressParams {
  nextDueIso: string;
  totalCount: number;
  paidCount: number;
  intervalMonths?: number;
}

export interface GeneratedInstallments {
  firstDueDate: string;
  paid: GeneratedSlot[];
  remaining: GeneratedSlot[];
  all: GeneratedSlot[];
}

/**
 * Generates installments for a plan that is already in progress.
 * `nextDueIso` is the next unpaid installment date; previous (already paid) ones are placed before it.
 */
export function generateInProgressInstallments(params: GenerateInProgressParams): GeneratedInstallments {
  const interval = params.intervalMonths ?? 1;
  const anchor = gregorianToJalali(params.nextDueIso);
  const paid: GeneratedSlot[] = [];
  const remaining: GeneratedSlot[] = [];

  for (let i = -params.paidCount; i < 0; i++) {
    const dueDate = addJalaliMonths(params.nextDueIso, i * interval, anchor.jd);
    paid.push({
      index: i + params.paidCount + 1,
      due_date: dueDate,
      paid_at: `${dueDate}T12:00:00Z`,
    });
  }

  const remainingCount = params.totalCount - params.paidCount;
  for (let i = 0; i < remainingCount; i++) {
    const dueDate = addJalaliMonths(params.nextDueIso, i * interval, anchor.jd);
    remaining.push({
      index: params.paidCount + i + 1,
      due_date: dueDate,
      paid_at: null,
    });
  }

  const all = [...paid, ...remaining];
  return {
    firstDueDate: all[0]?.due_date ?? params.nextDueIso,
    paid,
    remaining,
    all,
  };
}

export function getJalaliMonthKey(jy: number, jm: number): string {
  return `${jy}-${pad2(jm)}`;
}

export function getJalaliMonthName(jm: number): string {
  return JALALI_MONTH_NAMES[jm - 1] ?? '';
}

export type JalaliDateFormat = 'long' | 'short' | 'monthYear';

export function formatJalaliDate(iso: string, style: JalaliDateFormat = 'long'): string {
  const { jy, jm, jd } = gregorianToJalali(iso);
  const monthName = getJalaliMonthName(jm);
  if (style === 'short') {
    return toPersianDigits(`${jy}/${pad2(jm)}/${pad2(jd)}`);
  }
  if (style === 'monthYear') {
    return `${monthName} ${toPersianDigits(jy)}`;
  }
  return `${toPersianDigits(jd)} ${monthName} ${toPersianDigits(jy)}`;
}

/** Whole days from `fromIso` to `toIso` (positive when `toIso` is later). */
export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  const msA = Date.UTC(a.gy, a.gm - 1, a.gd);
  const msB = Date.UTC(b.gy, b.gm - 1, b.gd);
  return Math.round((msB - msA) / 86_400_000);
}

export function addDaysIso(iso: string, days: number): string {
  const { gy, gm, gd } = parseIsoDate(iso);
  const d = new Date(Date.UTC(gy, gm - 1, gd + days));
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Current wall-clock date/time in Asia/Tehran (used by cron reminders and Telegram commands). */
export function getTehranNow(now: Date = new Date()): TehranNow {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = p.value;
    }
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  const minute = Number(map.minute);
  const weekdayShort = map.weekday ?? '';
  return {
    isoDate: toIsoDate(year, month, day),
    hour,
    minute,
    weekdayShort,
    isFriday: weekdayShort === 'Fri',
  };
}
