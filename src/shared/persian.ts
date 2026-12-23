/**
 * Persian digits, Toman formatting, theme metadata and provider templates.
 * Pure helpers — safe to use from both the Worker and the browser.
 */

export const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'] as const;

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

/** Converts Persian (U+06F0–U+06F9) and Arabic-Indic (U+0660–U+0669) digits to ASCII digits. */
export function toEnglishDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

export function formatNumberFa(value: number): string {
  const rounded = Math.round(value);
  const formatted = rounded.toLocaleString('en-US');
  return toPersianDigits(formatted);
}

export function formatToman(value: number, masked = false): string {
  if (masked) {
    return '•••,••• تومان';
  }
  return `${formatNumberFa(value)} تومان`;
}

export interface ThemeInfo {
  id: 'navy' | 'green' | 'teal' | 'graphite';
  label: string;
  swatch: string;
  lightBg: string;
  lightPrimary: string;
  darkBg: string;
  darkPrimary: string;
}

export const THEME_LIST: ThemeInfo[] = [
  {
    id: 'navy',
    label: 'سرمه‌ای',
    swatch: '#2A4365',
    lightBg: '#F5F3EE',
    lightPrimary: '#2A4365',
    darkBg: '#12161D',
    darkPrimary: '#7FA3D1',
  },
  {
    id: 'green',
    label: 'سبز',
    swatch: '#1F6F5C',
    lightBg: '#F5F2EC',
    lightPrimary: '#1F6F5C',
    darkBg: '#171816',
    darkPrimary: '#45A088',
  },
  {
    id: 'teal',
    label: 'فیروزه‌ای',
    swatch: '#1B6B73',
    lightBg: '#F4F2ED',
    lightPrimary: '#1B6B73',
    darkBg: '#141A1B',
    darkPrimary: '#4DB0B8',
  },
  {
    id: 'graphite',
    label: 'گرافیت',
    swatch: '#2C3033',
    lightBg: '#F3F2EF',
    lightPrimary: '#2C3033',
    darkBg: '#121314',
    darkPrimary: '#E8E6E1',
  },
];

export const THEME_MAP: Record<ThemeInfo['id'], ThemeInfo> = {
  navy: THEME_LIST[0],
  green: THEME_LIST[1],
  teal: THEME_LIST[2],
  graphite: THEME_LIST[3],
};

export interface ProviderTemplate {
  id: 'bank_loan' | 'store' | 'digipay' | 'snapppay' | 'car' | 'other';
  label: string;
  defaultTitle: string;
  defaultCount: number;
  defaultAmount: number;
  defaultInterval: number;
  badgeColor: string;
}

export const PROVIDER_TEMPLATES: Record<ProviderTemplate['id'], ProviderTemplate> = {
  bank_loan: {
    id: 'bank_loan',
    label: 'وام بانکی',
    defaultTitle: 'وام بانکی',
    defaultCount: 12,
    defaultAmount: 5_000_000,
    defaultInterval: 1,
    badgeColor: 'bg-[var(--info-soft)] text-[var(--info)] border-transparent',
  },
  store: {
    id: 'store',
    label: 'گوشی / لپ‌تاپ',
    defaultTitle: 'خرید قسطی گوشی/لپ‌تاپ',
    defaultCount: 12,
    defaultAmount: 3_500_000,
    defaultInterval: 1,
    badgeColor: 'bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]',
  },
  digipay: {
    id: 'digipay',
    label: 'دیجی‌پی',
    defaultTitle: 'قسط دیجی‌پی',
    defaultCount: 4,
    defaultAmount: 2_000_000,
    defaultInterval: 1,
    badgeColor: 'bg-[var(--danger-soft)] text-[var(--danger)] border-transparent',
  },
  snapppay: {
    id: 'snapppay',
    label: 'اسنپ‌پی',
    defaultTitle: 'قسط اسنپ‌پی',
    defaultCount: 4,
    defaultAmount: 1_000_000,
    defaultInterval: 1,
    badgeColor: 'bg-[var(--success-soft)] text-[var(--success)] border-transparent',
  },
  car: {
    id: 'car',
    label: 'ماشین',
    defaultTitle: 'قسط خودرو',
    defaultCount: 24,
    defaultAmount: 12_000_000,
    defaultInterval: 1,
    badgeColor: 'bg-[var(--accent-soft)] text-[var(--accent)] border-transparent',
  },
  other: {
    id: 'other',
    label: 'سایر',
    defaultTitle: 'قسط جدید',
    defaultCount: 6,
    defaultAmount: 1_500_000,
    defaultInterval: 1,
    badgeColor: 'bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border)]',
  },
};

export const PROVIDER_LIST: ProviderTemplate[] = [
  PROVIDER_TEMPLATES.bank_loan,
  PROVIDER_TEMPLATES.store,
  PROVIDER_TEMPLATES.digipay,
  PROVIDER_TEMPLATES.snapppay,
  PROVIDER_TEMPLATES.car,
  PROVIDER_TEMPLATES.other,
];
