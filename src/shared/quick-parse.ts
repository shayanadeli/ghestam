/**
 * Deterministic Persian quick-add / bank-SMS parser and strict draft validator.
 * Pure helpers — safe to use from both the Worker and the browser.
 */
import {
  JALALI_MONTH_NAMES,
  addDaysIso,
  addJalaliMonths,
  gregorianToJalali,
  isValidIsoDate,
  jalaliToGregorianIso,
  shiftJalaliYearMonth,
} from './jalali';
import { toEnglishDigits } from './persian';
import type { PlanType, ProviderId } from './types';

export interface ExtractedPlanDraft {
  title: string;
  plan_type: PlanType;
  provider: ProviderId;
  amount: number;
  installment_count: number;
  first_due_date: string;
  interval_months: number;
  sayadi_id?: string;
  recipient_name?: string;
}

export const VALID_PROVIDER_IDS: readonly ProviderId[] = [
  'bank_loan',
  'store',
  'digipay',
  'snapppay',
  'car',
  'other',
];

export const VALID_PLAN_TYPES: readonly PlanType[] = ['installment', 'check', 'single'];

const MAX_TITLE_LENGTH = 120;
const MAX_RECIPIENT_LENGTH = 120;
const MAX_SAYADI_LENGTH = 32;
const MAX_INSTALLMENTS = 120;
const MAX_INTERVAL_MONTHS = 12;

const BOUNDARY_L = '(?<![\\u0600-\\u06FF])';
const BOUNDARY_R = '(?![\\u0600-\\u06FF])';

function normalizeDigits(input: string): string {
  return toEnglishDigits(String(input ?? ''))
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/٫/g, '.');
}

/** Removes ZWNJ and normalizes whitespace for hint matching. */
function compactForHints(input: string): string {
  return input.replace(/[\u200c\u200f\u200e]/g, '').replace(/\s+/g, ' ');
}

function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function monthNameRegex(name: string): RegExp {
  return new RegExp(`${BOUNDARY_L}${name}${BOUNDARY_R}`);
}

function isValidJalali(jy: number, jm: number, jd: number): boolean {
  if (!Number.isInteger(jy) || !Number.isInteger(jm) || !Number.isInteger(jd)) return false;
  if (jy < 1200 || jy > 1600 || jm < 1 || jm > 12 || jd < 1 || jd > 31) return false;
  try {
    const iso = jalaliToGregorianIso(jy, jm, jd);
    const back = gregorianToJalali(iso);
    return back.jy === jy && back.jm === jm && back.jd === jd;
  } catch {
    return false;
  }
}

function lastDayOfJalaliMonth(jy: number, jm: number): number {
  const iso = jalaliToGregorianIso(jy, jm, 31);
  return gregorianToJalali(iso).jd;
}

function parsePersianDate(norm: string, todayIso: string): string | null {
  const todayJ = gregorianToJalali(todayIso);

  // 1. Explicit numeric Jalali date: 1405/10/15 or 1405-10-15
  const fullJalali = norm.match(/(?<!\d)(1[234]\d{2})\s*[\/\-.]\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?!\d)/);
  if (fullJalali) {
    const jy = Number(fullJalali[1]);
    const jm = Number(fullJalali[2]);
    const jd = Number(fullJalali[3]);
    if (isValidJalali(jy, jm, jd)) {
      return jalaliToGregorianIso(jy, jm, jd);
    }
  }

  // 2. Explicit Gregorian ISO date
  const fullGregorian = norm.match(/(?<!\d)(20\d{2})-(\d{2})-(\d{2})(?!\d)/);
  if (fullGregorian && isValidIsoDate(fullGregorian[0])) {
    return fullGregorian[0];
  }

  // 3. Relative cues
  if (/پس[\s]*فردا/.test(norm)) return addDaysIso(todayIso, 2);
  if (/فردا/.test(norm)) return addDaysIso(todayIso, 1);
  if (/امروز/.test(norm)) return todayIso;

  const dayOffset = norm.match(/(\d{1,3})\s*روز\s*(?:بعد|دیگه|دیگر|آینده)/);
  if (dayOffset) {
    const days = Number(dayOffset[1]);
    if (days >= 0 && days <= 3650) return addDaysIso(todayIso, days);
  }

  if (/هفته\s*(?:بعد|آینده|دیگه|دیگر)/.test(norm)) {
    return addDaysIso(todayIso, 7);
  }

  if (/ماه\s*(?:بعد|آینده|دیگه|دیگر)/.test(norm)) {
    if (/(?:^|\s)اول\s+ماه/.test(norm)) {
      const next = shiftJalaliYearMonth(todayJ.jy, todayJ.jm, 1);
      return jalaliToGregorianIso(next.jy, next.jm, 1);
    }
    return addJalaliMonths(todayIso, 1);
  }

  // 4. Jalali month name with optional day / year
  for (let i = 0; i < JALALI_MONTH_NAMES.length; i++) {
    const name = JALALI_MONTH_NAMES[i];
    if (!monthNameRegex(name).test(norm)) continue;
    const jm = i + 1;
    let jd = todayJ.jd;

    const before = norm.match(new RegExp(`(\\d{1,2})\\s*${name}`));
    const after = norm.match(new RegExp(`${name}\\s*(\\d{1,2})`));
    if (before) {
      jd = Number(before[1]);
    } else if (after) {
      jd = Number(after[1]);
    } else if (/(?:^|\s)اول(?:\s|$)/.test(norm)) {
      jd = 1;
    } else if (/(?:وسط|نیمه)/.test(norm)) {
      jd = 15;
    } else if (/(?:آخر|پایان)/.test(norm)) {
      jd = 31;
    }

    const yearMatch = norm.match(/(?<!\d)(1[234]\d{2})(?!\d)/);
    let jy = todayJ.jy;
    if (yearMatch) {
      const candidate = Number(yearMatch[1]);
      if (candidate >= 1200 && candidate <= 1600) jy = candidate;
    }
    if (jd > 31) jd = 31;
    if (jd < 1) jd = 1;
    if (jd > lastDayOfJalaliMonth(jy, jm)) jd = lastDayOfJalaliMonth(jy, jm);

    let iso = jalaliToGregorianIso(jy, jm, jd);
    if (!yearMatch && iso < todayIso) {
      jy += 1;
      iso = jalaliToGregorianIso(jy, jm, Math.min(jd, lastDayOfJalaliMonth(jy, jm)));
    }
    return iso;
  }

  return null;
}

function parseNumberToken(token: string, allowDecimalComma: boolean): number | null {
  let t = token.replace(/٬/g, ',').trim();
  if (!t) return null;
  if (t.includes('.') && !t.includes(',')) {
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  if (t.includes(',')) {
    if (/^\d{1,3}(,\d{3})+$/.test(t)) {
      const n = Number(t.replace(/,/g, ''));
      return Number.isFinite(n) ? n : null;
    }
    if (allowDecimalComma && /^\d+,\d{1,2}$/.test(t)) {
      const n = Number(t.replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    }
    const n = Number(t.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

interface AmountCandidate {
  amount: number;
  score: number;
  index: number;
}

function parseAmount(norm: string): number | null {
  const hasRial = /ریال/.test(norm);
  const hasToman = /(تومان|تومن)/.test(norm);
  const candidates: AmountCandidate[] = [];

  const addCandidate = (rawValue: number, unit: string, index: number, tail: string, prefix: string) => {
    if (!Number.isFinite(rawValue) || rawValue <= 0) return;
    let value = rawValue;
    if (unit === 'میلیون' || unit === 'ملیون') value = rawValue * 1_000_000;
    else if (unit === 'هزار') value = rawValue * 1_000;

    let isRial = unit === 'ریال';
    if (!isRial && !(unit === 'تومان' || unit === 'تومن')) {
      if (/^\s*ریال/.test(tail)) isRial = true;
      else if (hasRial && !hasToman) isRial = true;
    }
    if (isRial) value = value / 10;
    value = Math.round(value);
    if (!Number.isSafeInteger(value) || value <= 0) return;

    let score = 10;
    if (unit === 'میلیون' || unit === 'ملیون') score += 30;
    else if (unit === 'هزار') score += 25;
    else if (unit === 'ریال') score += 20;
    else if (unit === 'تومان' || unit === 'تومن') score += 20;
    if (/(?:مبلغ|ماهی|هر\s*قسط|بدهی|قسط|ظر|چک|وام|خرید)/.test(prefix.slice(-30))) score += 25;
    if (value >= 10_000) score += 5;
    if (rawValue < 120 && !unit) score -= 40;
    candidates.push({ amount: value, score, index });
  };

  const unitRegex = /(\d[\d,٬]*(?:[.٫]\d+)?)\s*(میلیون|ملیون|هزار|تومان|تومن|ریال)/g;
  for (const m of norm.matchAll(unitRegex)) {
    const token = m[1];
    const unit = m[2];
    const allowDecimalComma = unit === 'میلیون' || unit === 'ملیون' || unit === 'هزار';
    const raw = parseNumberToken(token, allowDecimalComma);
    if (raw === null) continue;
    const idx = m.index ?? 0;
    const tail = norm.slice(idx + m[0].length);
    const prefix = norm.slice(Math.max(0, idx - 30), idx);
    addCandidate(raw, unit, idx, tail, prefix);
  }

  if (candidates.length === 0) {
    // Bank SMS: "مبلغ: 25,000,000" (currency word may be in another clause)
    const labelRegex = /(?:مبلغ|بدهی|مانده|قسط|واریز|برداشت|سررسید)\s*[:：]?\s*(\d[\d,٬]{3,})/g;
    for (const m of norm.matchAll(labelRegex)) {
      const raw = parseNumberToken(m[1], false);
      if (raw === null) continue;
      const idx = m.index ?? 0;
      const prefix = norm.slice(Math.max(0, idx - 20), idx);
      addCandidate(raw, '', idx, '', prefix);
    }
  }

  if (candidates.length === 0) {
    // Standalone large amount (avoid Sayadi 16-digit IDs and dates)
    const bareRegex = /(?<![\d\/-])(\d{5,15})(?![\d\/-])/g;
    for (const m of norm.matchAll(bareRegex)) {
      const raw = parseNumberToken(m[1], false);
      if (raw === null || raw <= 0) continue;
      const idx = m.index ?? 0;
      const prefix = norm.slice(Math.max(0, idx - 30), idx);
      if (/صیادی|شناسه/.test(prefix.slice(-20))) continue;
      addCandidate(raw, '', idx, '', prefix);
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  return candidates[0].amount;
}

function detectPlanType(compact: string): PlanType {
  if (/چک|صیادی|سفته/.test(compact)) return 'check';
  if (/(?:تک\s*قسط|تکقسط|یک\s*قسط|یکقسط|یکجا|یک\s*جا|تک\s*پرداخت|بلاعوض)/.test(compact)) {
    return 'single';
  }
  return 'installment';
}

function detectProvider(compact: string, planType: PlanType): ProviderId {
  if (/دیجی\s*پی|دیجیپی/.test(compact)) return 'digipay';
  if (/اسنپ\s*پی|اسنپپی/.test(compact)) return 'snapppay';
  if (/ماشین|خودرو|اتومبیل/.test(compact)) return 'car';
  if (/گوشی|موبایل|لپ\s*تاپ|لپتاپ|آیفون|تبلت|کنسول/.test(compact)) return 'store';
  if (/وام|بانک|بانکی|تسهیلات|قرض|اعتبار\s*خرد|لیزینگ/.test(compact)) return 'bank_loan';
  if (planType === 'check') return 'bank_loan';
  return 'other';
}

function parseInstallmentCount(compact: string): { present: boolean; count: number } {
  const checkValue = (raw: string): { present: boolean; count: number } => {
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 1 && n <= MAX_INSTALLMENTS) return { present: true, count: n };
    return { present: true, count: -1 };
  };

  for (const m of compact.matchAll(/(\d{1,3})\s*(?:ماهه|ماه(?!ی))/g)) {
    const idx = m.index ?? 0;
    const before = compact.slice(Math.max(0, idx - 16), idx);
    if (/(?:هر|فاصله|هر\s+)\s*$/.test(before)) continue;
    return checkValue(m[1]);
  }
  for (const m of compact.matchAll(/(\d{1,3})\s*(?:قسط|اقساط)/g)) {
    return checkValue(m[1]);
  }
  const labeled = compact.match(/(?:تعداد\s*اقساط|تعداد|اقساط|قسط)\s*[:：]?\s*(\d{1,3})/);
  if (labeled) return checkValue(labeled[1]);
  return { present: false, count: 1 };
}

function parseIntervalMonths(compact: string): number {
  const patterns = [
    /هر\s*(\d{1,2})\s*ماه/,
    /فاصله\s*(?:اقساط|پرداخت)?\s*[:：]?\s*(\d{1,2})\s*ماه/,
    /(\d{1,2})\s*ماه\s*یک\s*بار/,
  ];
  for (const re of patterns) {
    const m = compact.match(re);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isInteger(n) && n >= 1 && n <= MAX_INTERVAL_MONTHS) return n;
  }
  return 1;
}

function extractLabeledValue(norm: string, labels: RegExp): string {
  const m = norm.match(labels);
  if (!m) return '';
  let value = (m[1] ?? '').trim();
  value = value
    .split(/\s+(?=(?:مبلغ|به\s*مبلغ|تاریخ|سررسید|شناسه|شماره|از\s*حساب|برداشت|واریز|بانک)(?:\s|$|[،,.;:]))/)[0]
    .replace(/[،,;:؛]+$/g, '')
    .trim();
  return value;
}

function extractTitle(norm: string, compact: string, planType: PlanType, provider: ProviderId): string {
  const labeled = extractLabeledValue(
    norm,
    /(?:عنوان|بابت|شرح|توضیحات)\s*[:：]?\s*([^\n\r،,;]+)/i
  );
  if (labeled.length >= 2 && !/^(?:مبلغ|قسط|وام|چک)$/.test(labeled)) {
    return sanitizeText(labeled, MAX_TITLE_LENGTH);
  }
  if (planType === 'check') return 'چک صیادی';

  const cutMatch = norm.match(
    /\d{1,3}\s*(?:ماهه|ماه(?!ی)|قسط)|(?:\d[\d,٬]*(?:[.٫]\d+)?)\s*(?:میلیون|ملیون|هزار|تومان|تومن|ریال)|(?:از|سررسید|مبلغ|تاریخ)\s/
  );
  if (cutMatch && cutMatch.index && cutMatch.index > 0) {
    let prefix = norm.slice(0, cutMatch.index).trim();
    if (/مبلغ|بانک|پیامک|برداشت|واریز/.test(prefix)) {
      prefix = prefix.replace(/.*?(?:مبلغ|بانک\s*\S*|پیامک|برداشت|واریز)\s*[:：]?/g, '').trim();
    }
    prefix = prefix
      .replace(/^(?:یه|یک|برای|بابت|خرید|قسط|اقساط)\s+/g, '')
      .replace(/[،,;:؛.\-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (prefix.length >= 2 && !/^(?:مبلغ|بانک|پیامک|برداشت|واریز|از|در|با)$/.test(prefix)) {
      return sanitizeText(prefix, MAX_TITLE_LENGTH);
    }
  }

  switch (provider) {
    case 'digipay':
      return 'قسط دیجی‌پی';
    case 'snapppay':
      return 'قسط اسنپ‌پی';
    case 'bank_loan':
      return 'وام بانکی';
    case 'car':
      return 'قسط خودرو';
    case 'store':
      return 'خرید اقساطی';
    default:
      return 'قسط جدید';
  }
}

function extractSayadiId(norm: string, planType: PlanType): string | undefined {
  const labeled = norm.match(
    /(?:شناسه\s*(?:صیادی|چک)|شناسه|صیادی|sayadi)[^\d]{0,25}((?:\d[\s\-]?){16})/i
  );
  if (labeled) {
    const digits = labeled[1].replace(/\D/g, '');
    if (digits.length === 16) return digits;
  }
  if (planType === 'check' || /صیادی|چک/.test(norm)) {
    const m = norm.match(/(?<!\d)(\d{16})(?!\d)/);
    if (m) return m[1];
  }
  return undefined;
}

function extractRecipient(norm: string): string | undefined {
  const value = extractLabeledValue(
    norm,
    /(?:در\s*وجه|به\s*نام|دریافت\s*کننده|گیرنده)\s*[:：]?\s*([^\n\r،,;]+)/i
  );
  if (!value) return undefined;
  const cleaned = sanitizeText(
    value.replace(/\s+(?:مبلغ|به\s*مبلغ|تاریخ|شناسه|چک|صیادی|بانک|شماره|سررسید)(?:\s|$|[،,.;:]).*$/, ''),
    MAX_RECIPIENT_LENGTH
  );
  return cleaned.length >= 2 ? cleaned : undefined;
}

function fallbackDate(todayIso: string): string {
  return isValidIsoDate(todayIso) ? todayIso : new Date().toISOString().slice(0, 10);
}

/**
 * Deterministic parser for Persian natural-language quick-add messages and forwarded bank SMS.
 * Returns null when no amount can be extracted or the text is not plan-like.
 */
export function parsePlanFromText(text: string, todayIso: string): ExtractedPlanDraft | null {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || trimmed.startsWith('/')) return null;

  const norm = normalizeDigits(trimmed);
  const compact = compactForHints(norm);

  const amount = parseAmount(norm);
  if (amount === null) return null;

  const planType = detectPlanType(compact);
  const provider = detectProvider(compact, planType);

  let count = 1;
  if (planType === 'installment') {
    const parsedCount = parseInstallmentCount(compact);
    if (parsedCount.present && parsedCount.count < 1) return null;
    count = parsedCount.present ? parsedCount.count : 1;
  }

  const interval = planType === 'installment' ? parseIntervalMonths(compact) : 1;

  const today = fallbackDate(todayIso);
  const explicitDate = parsePersianDate(norm, today);
  const firstDueDate = explicitDate ?? today;

  const title = extractTitle(norm, compact, planType, provider);
  const sayadiId = extractSayadiId(norm, planType);
  const recipient = extractRecipient(norm);

  const draft: ExtractedPlanDraft = {
    title: title || 'قسط جدید',
    plan_type: planType,
    provider,
    amount,
    installment_count: count,
    first_due_date: firstDueDate,
    interval_months: interval,
  };
  if (sayadiId) draft.sayadi_id = sayadiId;
  if (recipient) draft.recipient_name = recipient;

  return validateExtractedDraft(draft, today);
}

function toStrictPositiveInt(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) return null;
    if (!Number.isSafeInteger(value) || value <= 0) return null;
    return value;
  }
  if (typeof value === 'string') {
    const cleaned = toEnglishDigits(value).replace(/[,٬\s]/g, '').trim();
    if (!/^\d+$/.test(cleaned)) return null;
    const n = Number(cleaned);
    if (!Number.isSafeInteger(n) || n <= 0) return null;
    return n;
  }
  return null;
}

/**
 * Strictly sanitizes/validates an extracted draft (from AI or local parser) against Phase 1 DB
 * and API constraints. Returns null when the draft is unusable.
 */
export function validateExtractedDraft(raw: unknown, todayIso: string): ExtractedPlanDraft | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.title !== 'string') return null;
  const title = sanitizeText(obj.title, MAX_TITLE_LENGTH);
  if (!title) return null;

  const amount = toStrictPositiveInt(obj.amount);
  if (amount === null) return null;

  const rawPlanType = typeof obj.plan_type === 'string' ? obj.plan_type.trim() : '';
  const planType: PlanType = (VALID_PLAN_TYPES as readonly string[]).includes(rawPlanType)
    ? (rawPlanType as PlanType)
    : 'installment';

  const rawProvider = typeof obj.provider === 'string' ? obj.provider.trim() : '';
  const provider: ProviderId = (VALID_PROVIDER_IDS as readonly string[]).includes(rawProvider)
    ? (rawProvider as ProviderId)
    : 'other';

  let count = 1;
  if (planType === 'installment') {
    if (obj.installment_count !== undefined && obj.installment_count !== null && obj.installment_count !== '') {
      count = toStrictPositiveInt(obj.installment_count) ?? -1;
    }
    if (!Number.isInteger(count) || count < 1 || count > MAX_INSTALLMENTS) return null;
  } else {
    count = 1;
  }

  let interval = 1;
  if (planType === 'installment') {
    if (obj.interval_months !== undefined && obj.interval_months !== null && obj.interval_months !== '') {
      interval = toStrictPositiveInt(obj.interval_months) ?? -1;
    }
    if (!Number.isInteger(interval) || interval < 1 || interval > MAX_INTERVAL_MONTHS) return null;
  } else {
    interval = 1;
  }

  const today = fallbackDate(todayIso);
  let firstDueDate = today;
  if (obj.first_due_date !== undefined && obj.first_due_date !== null && obj.first_due_date !== '') {
    if (typeof obj.first_due_date !== 'string' || !isValidIsoDate(obj.first_due_date.trim())) {
      return null;
    }
    firstDueDate = obj.first_due_date.trim();
  }

  let sayadiId: string | undefined;
  if (obj.sayadi_id !== undefined && obj.sayadi_id !== null && obj.sayadi_id !== '') {
    if (typeof obj.sayadi_id !== 'string') return null;
    const cleaned = sanitizeText(toEnglishDigits(obj.sayadi_id), MAX_SAYADI_LENGTH);
    if (cleaned) sayadiId = cleaned;
  }

  let recipientName: string | undefined;
  if (obj.recipient_name !== undefined && obj.recipient_name !== null && obj.recipient_name !== '') {
    if (typeof obj.recipient_name !== 'string') return null;
    const cleaned = sanitizeText(obj.recipient_name, MAX_RECIPIENT_LENGTH);
    if (cleaned) recipientName = cleaned;
  }

  const draft: ExtractedPlanDraft = {
    title,
    plan_type: planType,
    provider,
    amount,
    installment_count: count,
    first_due_date: firstDueDate,
    interval_months: interval,
  };
  if (sayadiId) draft.sayadi_id = sayadiId;
  if (recipientName) draft.recipient_name = recipientName;
  return draft;
}

/** True when deterministic parsing is missing/low-confidence and Workers AI should be consulted. */
export function shouldEscalateToAI(text: string, local: ExtractedPlanDraft | null): boolean {
  const norm = compactForHints(normalizeDigits(text));
  const hasAmountWord = /(?:ریال|تومان|تومن|میلیون|ملیون|هزار|مبلغ)/.test(norm);
  if (local === null) {
    return hasAmountWord && /\d/.test(norm);
  }
  if (/ریال|چک|صیادی|سررسید|بدهی|اقساط|بانک/.test(norm)) return true;
  if (local.provider === 'other' && hasAmountWord) return true;
  if (local.title === 'قسط جدید' && hasAmountWord) return true;
  return false;
}
