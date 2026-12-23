/**
 * Formatting helpers for the Persian UI: Toman amounts (Quick Blur aware),
 * Persian numerals and Jalali dates.
 */

import {
  formatNumberFa,
  formatToman,
  toEnglishDigits,
  toPersianDigits,
} from '../shared/persian';
import {
  diffDaysIso,
  formatJalaliDate,
  getJalaliMonthName,
  getTehranNow,
  gregorianToJalali,
} from '../shared/jalali';
import type { PlanType } from '../shared/types';
import { isBlurred } from './prefs';

/** Toman amount, masked app-wide while Quick Blur is on. */
export function money(value: number, masked: boolean = isBlurred()): string {
  return formatToman(value, masked);
}

export function faNum(value: number | string): string {
  return toPersianDigits(value);
}

/** Persian-digit number with thousands separators (no unit). */
export function faGroup(value: number): string {
  return formatNumberFa(value);
}

/** Parses a positive integer written with Persian or ASCII digits. */
export function parseAmount(raw: string): number | null {
  const normalized = toEnglishDigits(raw).replace(/[,\s٫،]/g, '');
  if (!/^\d+$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/** Parses a non-negative integer; empty input returns `fallback`. */
export function parseCount(raw: string, fallback: number | null = null): number | null {
  const normalized = toEnglishDigits(raw).trim();
  if (normalized === '') return fallback;
  if (!/^\d+$/.test(normalized)) return null;
  const value = Number(normalized);
  return Number.isSafeInteger(value) ? value : null;
}

export function todayIso(): string {
  return getTehranNow().isoDate;
}

export function jalaliMonthLabel(iso: string): string {
  const { jy, jm } = gregorianToJalali(iso);
  return `${getJalaliMonthName(jm)} ${toPersianDigits(jy)}`;
}

export function jalaliMonthKey(iso: string): string {
  const { jy, jm } = gregorianToJalali(iso);
  return `${jy}-${jm}`;
}

/** «امروز»، «فردا»، «۳ روز دیگر»، «۲ روز گذشته» or a Jalali date. */
export function dueLabel(iso: string): string {
  const diff = diffDaysIso(todayIso(), iso);
  if (diff === 0) return 'امروز';
  if (diff === 1) return 'فردا';
  if (diff === -1) return 'دیروز';
  if (diff > 1 && diff <= 14) return `${toPersianDigits(diff)} روز دیگر`;
  if (diff < -1 && diff >= -14) return `${toPersianDigits(-diff)} روز گذشته`;
  return formatJalaliDate(iso, 'long');
}

export const PLAN_TYPE_LABELS: Record<PlanType, string> = {
  installment: 'اقساطی',
  check: 'چک صیادی',
  single: 'تعهد یک‌جا',
};

export const PLAN_TYPE_BADGE: Record<PlanType, string> = {
  installment: 'badge--info',
  check: 'badge--warning',
  single: 'badge--accent',
};

export const COLOR_MODE_LABELS = {
  auto: 'خودکار',
  light: 'روشن',
  dark: 'تیره',
} as const;

export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((part / total) * 100)));
}
