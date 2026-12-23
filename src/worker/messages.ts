/**
 * Persian reminder/celebration message templates and the natural-language quick-add parser.
 */
import {
  JALALI_MONTH_NAMES,
  formatJalaliDate,
  gregorianToJalali,
  jalaliToGregorianIso,
} from '../shared/jalali';
import { formatToman, PROVIDER_TEMPLATES, toEnglishDigits, toPersianDigits } from '../shared/persian';
import type { ExtractedPlanDraft } from '../shared/quick-parse';
import { validateExtractedDraft } from '../shared/quick-parse';
import type { PlanType, ProviderId } from '../shared/types';

export const TODAY_TEMPLATES: Record<ProviderId, string[]> = {
  bank_loan: [
    'امروز نوبت «{title}» ({amount}) هست؛ یه سر به همراه بانک بزن و تیکش رو بزن!',
    'یادت نره امروز روز قسط «{title}» هست: {amount}.',
    'بانک منتظر {amount} بابت «{title}» نشسته! امروز وقتشه.',
  ],
  store: [
    'امروز قسط «{title}» سررسیده: {amount}. یه قدم دیگه به مالکیت کامل نزدیک‌تر!',
    'نوبت قسط «{title}» رسید؛ امروز {amount} رو رد کن بره.',
    'امروز روز تسویه این ماه «{title}» هست: {amount}.',
  ],
  digipay: [
    'امروز نوبت قسط دیجی‌پی («{title}») هست: {amount}.',
    'دیجی‌پی امروز {amount} بابت «{title}» می‌خواد؛ حواست باشه جریمه نخوره!',
    'یه یادآوری دوستانه: امروز قسط «{title}» به مبلغ {amount} سررسید شده.',
  ],
  snapppay: [
    'امروز نوبت قسط اسنپ‌پی («{title}») هست: {amount}.',
    'اسنپ‌پی امروز چشم‌به‌راه {amount} برای «{title}» هست!',
    'امروز وقت پرداخت «{title}» هست: {amount}. پرداخت که کردی دکمه پایین رو بزن.',
  ],
  car: [
    'امروز قسط ماشین («{title}») سررسیده: {amount}.',
    'چرخ‌های «{title}» امروز با {amount} می‌چرخن! نوبت قسط این ماهه.',
    'یادت نره امروز {amount} بابت «{title}» کنار بذاری.',
  ],
  other: [
    'امروز نوبت قسط «{title}» هست: {amount}.',
    'یه یادآوری کوچیک: امروز سررسید «{title}» به مبلغ {amount} هست.',
    'امروز وقت پرداخت «{title}» ({amount}) رسیده!',
  ],
};

export const TOMORROW_TEMPLATES: Record<ProviderId, string[]> = {
  bank_loan: [
    'فردا نوبت قسط «{title}» هست: {amount}. از الان حواست به موجودی کارت باشه.',
    'یه خبر کوچیک: فردا {amount} بابت «{title}» باید پرداخت بشه.',
    'فردا روز «{title}» هست؛ {amount} آماده باشه خیالت راحت‌تره.',
  ],
  store: [
    'فردا نوبت قسط «{title}» هست: {amount}.',
    'فردا سررسید «{title}» ({amount}) می‌رسه؛ گفتم از امشب در جریان باشی.',
    'یک روز تا قسط «{title}»: {amount}.',
  ],
  digipay: [
    'فردا نوبت قسط دیجی‌پی («{title}») هست: {amount}.',
    'فردا دیجی‌پی {amount} بابت «{title}» می‌خواد، گفتم یادت بمونه.',
    'یه یادآوری پیش‌دستانه: فردا قسط «{title}» ({amount}) سررسیده.',
  ],
  snapppay: [
    'فردا نوبت قسط اسنپ‌پی («{title}») هست: {amount}.',
    'فردا اسنپ‌پی یادش می‌افته که {amount} بابت «{title}» می‌خواد؛ تو زودتر یادت باشه!',
    'فقط یه روز مونده تا قسط «{title}»: {amount}.',
  ],
  car: [
    'فردا نوبت قسط ماشین («{title}») هست: {amount}.',
    'فردا {amount} بابت «{title}» سررسید می‌شه.',
    'یک روز مانده به قسط «{title}» ({amount}).',
  ],
  other: [
    'فردا نوبت قسط «{title}» هست: {amount}.',
    'گفتم از الان یادت باشه: فردا {amount} برای «{title}» سررسید می‌شه.',
    'فردا روز قسط «{title}» هست؛ مبلغ: {amount}.',
  ],
};

export const LATER_TEMPLATES: string[] = [
  '{days} روز دیگه نوبت قسط «{title}» هست: {amount}.',
  'یه یادآوری آروم: {days} روز مونده تا سررسید «{title}» ({amount}).',
  'حواست باشه {days} روز دیگه باید {amount} بابت «{title}» کنار بذاری.',
  'شمارش معکوس: {days} روز تا قسط «{title}» به مبلغ {amount}.',
  'فقط برای برنامه‌ریزی بهتر: {days} روز دیگه قسط «{title}» ({amount}) سررسید می‌شه.',
];

/** Escapes user-provided text for Telegram HTML parse mode (text nodes only). */
export function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export interface ReminderMessageContext {
  title: string;
  provider: string;
  amount: number;
  daysBefore: number;
  planType?: PlanType | string;
  sayadiId?: string;
  recipientName?: string;
  paymentInfo?: string;
}

function buildCheckExtraLines(planType?: string, sayadiId?: string, recipientName?: string): string[] {
  if (planType !== 'check') return [];
  const lines: string[] = [];
  const sid = (sayadiId ?? '').trim();
  const recipient = (recipientName ?? '').trim();
  if (sid) lines.push(`🆔 شناسه صیادی: ${escapeHtml(sid)}`);
  if (recipient) lines.push(`👤 دریافت‌کننده: ${escapeHtml(recipient)}`);
  return lines;
}

function buildPaymentInfoBlock(paymentInfo?: string): string[] {
  const info = (paymentInfo ?? '').trim();
  if (!info) return [];
  return ['💳 اطلاعات پرداخت:', `<code>${escapeHtml(info)}</code>`];
}

function appendExtraBlocks(base: string, blocks: string[][]): string {
  const nonEmpty = blocks.filter((b) => b.length > 0);
  if (nonEmpty.length === 0) return base;
  return `${base}\n\n${nonEmpty.map((b) => b.join('\n')).join('\n\n')}`;
}

export function pickReminderMessage(
  ctx: ReminderMessageContext,
  seed: number = Math.floor(Math.random() * 1000)
): string {
  const amountText = formatToman(ctx.amount);
  const safeTitle = escapeHtml(ctx.title);
  let template: string;
  if (ctx.daysBefore <= 0) {
    const list = TODAY_TEMPLATES[ctx.provider as ProviderId] ?? TODAY_TEMPLATES.other;
    template = list[Math.abs(seed) % list.length];
  } else if (ctx.daysBefore === 1) {
    const list = TOMORROW_TEMPLATES[ctx.provider as ProviderId] ?? TOMORROW_TEMPLATES.other;
    template = list[Math.abs(seed) % list.length];
  } else {
    template = LATER_TEMPLATES[Math.abs(seed) % LATER_TEMPLATES.length];
  }
  const message = template
    .replace(/\{title\}/g, safeTitle)
    .replace(/\{amount\}/g, amountText)
    .replace(/\{days\}/g, toPersianDigits(ctx.daysBefore));
  return appendExtraBlocks(message, [
    buildCheckExtraLines(ctx.planType, ctx.sayadiId, ctx.recipientName),
    buildPaymentInfoBlock(ctx.paymentInfo),
  ]);
}

export interface OverdueReminderContext {
  title: string;
  planType?: PlanType | string;
  sayadiId?: string;
  recipientName?: string;
  paymentInfo?: string;
  dueDate: string;
  amount: number;
  daysOverdue: number;
}

export function buildOverdueReminderMessage(ctx: OverdueReminderContext): string {
  const lines = [
    `⚠️ قسط «${escapeHtml(ctx.title)}» از موعد گذشته!`,
    '',
    `📅 سررسید: ${formatJalaliDate(ctx.dueDate, 'long')}`,
    `⏳ تأخیر: ${toPersianDigits(Math.max(0, ctx.daysOverdue))} روز`,
    `💰 مبلغ: ${formatToman(ctx.amount)}`,
  ];
  return appendExtraBlocks(lines.join('\n'), [
    buildCheckExtraLines(ctx.planType, ctx.sayadiId, ctx.recipientName),
    buildPaymentInfoBlock(ctx.paymentInfo),
  ]);
}

export interface PayInstallmentItem {
  id: number;
  dueDate: string;
  amount: number;
  title: string;
  planType?: string;
  sayadiId?: string;
  recipientName?: string;
  paymentInfo?: string;
}

export function buildPayListMessage(items: PayInstallmentItem[], todayIso: string): string {
  if (items.length === 0) {
    return '🎉 هیچ قسط پرداخت‌نشده‌ای نداری! همه‌چیز صاف و تمیزه.';
  }
  const blocks = items.map((item, idx) => {
    const overdue = item.dueDate < todayIso;
    const badge = overdue ? '⚠️ عقب‌افتاده' : item.dueDate === todayIso ? '📅 امروز' : '⏳ پیش‌رو';
    const lines = [
      `${toPersianDigits(idx + 1)}. ${escapeHtml(item.title)} — ${badge}`,
      `📅 سررسید: ${formatJalaliDate(item.dueDate, 'long')}`,
      `💰 مبلغ: ${formatToman(item.amount)}`,
    ];
    lines.push(...buildCheckExtraLines(item.planType, item.sayadiId, item.recipientName));
    const info = (item.paymentInfo ?? '').trim();
    if (info) {
      lines.push('💳 اطلاعات پرداخت:', `<code>${escapeHtml(info)}</code>`);
    }
    return lines.join('\n');
  });
  return `💳 قسط‌های پرداخت‌نشده (${toPersianDigits(items.length)} مورد):\n\n${blocks.join('\n\n')}`;
}

export function buildPayInfoMessage(ctx: {
  title: string;
  paymentInfo: string;
  dueDate?: string;
  amount?: number;
}): string {
  const info = ctx.paymentInfo.trim();
  if (!info) {
    return `برای «${escapeHtml(ctx.title)}» اطلاعات پرداختی ثبت نشده است.`;
  }
  const lines = [`💳 اطلاعات پرداخت «${escapeHtml(ctx.title)}»:`];
  if (ctx.dueDate) lines.push(`📅 سررسید: ${formatJalaliDate(ctx.dueDate, 'long')}`);
  if (typeof ctx.amount === 'number') lines.push(`💰 مبلغ: ${formatToman(ctx.amount)}`);
  lines.push('', `<code>${escapeHtml(info)}</code>`);
  return lines.join('\n');
}

export function pickCompletionCongrats(planTitle: string): string {
  const options = [
    `🎉 ایول! آخرین قسط «${planTitle}» هم پرداخت شد و پرونده‌ش برای همیشه بسته شد!`,
    `🥳 تبریک! «${planTitle}» رسماً تموم شد. نفس راحت بکش!`,
    `✨ دمت گرم! همه قسط‌های «${planTitle}» صاف شد و یه بار دیگه سبک‌تر شدی.`,
  ];
  return options[Math.floor(Math.random() * options.length)];
}

export interface ReceiptPickerItem {
  id: number;
  title: string;
  amount: number;
  dueDate: string;
  paidAt?: string | null;
}

/** Normalizes a Telegram photo caption into a safe receipt note (trim, strip control chars, ≤ 500 chars). */
export function sanitizeReceiptCaption(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, 500);
}

export const RECEIPT_NOT_EDITABLE_MESSAGE = 'قسط پیدا نشد.';
export const RECEIPT_NO_PHOTO_MESSAGE = 'عکس رسید پیدا نشد. لطفاً دوباره عکس را بفرست.';

export function buildReceiptPickerMessage(items: ReceiptPickerItem[]): string {
  if (items.length === 0) {
    return '📷 عکس رسید دریافت شد، اما قسط قابل‌ویرایشی برای پیوست رسید پیدا نشد.';
  }
  const blocks = items.map((item, idx) => {
    const status = item.paidAt ? '✅ پرداخت‌شده' : '⏳ پرداخت‌نشده';
    return `${toPersianDigits(idx + 1)}. ${item.title} — ${formatToman(item.amount)} (${formatJalaliDate(
      item.dueDate,
      'short'
    )}) ${status}`;
  });
  return `📷 عکس رسید دریافت شد. کدام قسط را پیوست کنم؟\n\n${blocks.join(
    '\n'
  )}\n\nبرای ثبت رسید روی دکمه زیر بزن.`;
}

export function buildReceiptButtonLabel(item: ReceiptPickerItem): string {
  return `📎 ${item.title} — ${formatToman(item.amount)}${item.paidAt ? ' ✅' : ''}`.slice(0, 60);
}

export function buildReceiptAttachedMessage(planTitle: string, hasNote = false): string {
  return `✅ رسید برای قسط «${planTitle}» پیوست شد${hasNote ? ' و یادداشت رسید ذخیره شد' : ''}.`;
}

export interface QuickAddResult {
  title: string;
  provider: ProviderId;
  count: number;
  paidCount: number;
  amount: number;
  nextDueDate: string;
}

/**
 * Parses a Persian natural-language message such as «گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر».
 * Returns null when the message does not describe an installment plan.
 */
export function parseQuickAddMessage(text: string, todayIso: string): QuickAddResult | null {
  const normalized = toEnglishDigits(text).trim();
  if (!normalized || normalized.startsWith('/')) return null;
  const countMatch = normalized.match(/(\d{1,2})\s*(?:ماهه|ماه|قسط)/);
  if (!countMatch) return null;
  const count = Number.parseInt(countMatch[1], 10);
  if (count < 1 || count > 120) return null;
  const amountMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*(میلیون|ملیون|هزار|تومن|تومان)/);
  if (!amountMatch) return null;
  const num = Number.parseFloat(amountMatch[1].replace(',', '.'));
  const unit = amountMatch[2];
  let amount = 0;
  if (unit === 'میلیون' || unit === 'ملیون') {
    amount = Math.round(num * 1_000_000);
  } else if (unit === 'هزار') {
    amount = Math.round(num * 1_000);
  } else {
    amount = Math.round(num);
  }
  if (amount <= 0) return null;
  let paidCount = 0;
  const paidMatch = normalized.match(
    /(\d{1,2})\s*(?:تاش|تا|قسطش|قسط)\s*(?:رو\s*)?(?:دادم|پرداخت\s*شده|پرداخت\s*کردم)/
  );
  if (paidMatch) {
    paidCount = Number.parseInt(paidMatch[1], 10);
    if (paidCount >= count) return null;
  }
  let provider: ProviderId = 'other';
  if (/وام|بانک/.test(normalized)) provider = 'bank_loan';
  else if (/گوشی|موبایل|لپ‌تاپ|لپتاپ|آیفون/.test(normalized)) provider = 'store';
  else if (/دیجی‌پی|دیجی پی|دیجیپی/.test(normalized)) provider = 'digipay';
  else if (/اسنپ‌پی|اسنپ پی|اسنپپی/.test(normalized)) provider = 'snapppay';
  else if (/ماشین|خودرو/.test(normalized)) provider = 'car';
  const todayJ = gregorianToJalali(todayIso);
  let startJy = todayJ.jy;
  let startJm = todayJ.jm;
  let startJd = todayJ.jd;
  for (let i = 0; i < JALALI_MONTH_NAMES.length; i++) {
    const mName = JALALI_MONTH_NAMES[i];
    if (normalized.includes(mName)) {
      startJm = i + 1;
      if (startJm < todayJ.jm) {
        startJy = todayJ.jy + 1;
      }
      if (/اول/.test(normalized)) {
        startJd = 1;
      } else {
        const dayMatch = normalized.match(new RegExp(`(\\d{1,2})\\s*${mName}`));
        if (dayMatch) {
          startJd = Math.min(31, Math.max(1, Number.parseInt(dayMatch[1], 10)));
        }
      }
      break;
    }
  }
  const nextDueDate = jalaliToGregorianIso(startJy, startJm, startJd);
  const titlePart = normalized.split(/\d{1,2}\s*(?:ماهه|ماه|قسط)/)[0].replace(/ماهی|قسط|از/g, '').trim();
  const title = titlePart.length >= 2 ? titlePart : 'قسط جدید';
  return {
    title,
    provider,
    count,
    paidCount,
    amount,
    nextDueDate,
  };
}

export const MAX_CALLBACK_DATA_BYTES = 64;
export const QUICK_ADD_V2_PREFIX = 'qadd:v2:';

const PLAN_TYPE_LABELS: Record<PlanType, string> = {
  installment: 'اقساطی',
  check: 'چک صیادی',
  single: 'تک‌قسطی',
};

const PROVIDER_CODES: ProviderId[] = ['bank_loan', 'store', 'digipay', 'snapppay', 'car', 'other'];
const PLAN_TYPE_CODES: PlanType[] = ['installment', 'check', 'single'];
const CALLBACK_DATE_EPOCH_MS = Date.UTC(2000, 0, 1);
const CALLBACK_BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export interface QuickAddPreviewContext {
  draft: ExtractedPlanDraft;
  transcript?: string;
  paidCount?: number;
}

/** Builds the Persian preview message shown before any plan is written to D1. */
export function buildQuickAddPreviewMessage(ctx: QuickAddPreviewContext): string {
  const { draft } = ctx;
  const paidCount = Math.max(0, Math.min(ctx.paidCount ?? 0, draft.installment_count - 1));
  const providerLabel = PROVIDER_TEMPLATES[draft.provider]?.label ?? 'سایر';
  const typeLabel = PLAN_TYPE_LABELS[draft.plan_type] ?? 'اقساطی';
  const paidLine =
    paidCount > 0
      ? `
پرداخت‌شده قبلی: ${toPersianDigits(paidCount)} قسط (${toPersianDigits(
          draft.installment_count - paidCount
        )} قسط مانده)`
      : '';

  const lines: string[] = ['✨ پیش‌نمایش ثبت سریع:', ''];
  if (ctx.transcript && ctx.transcript.trim()) {
    lines.push(`🎙️ متن ویس: ${ctx.transcript.trim().slice(0, 300)}`, '');
  }
  lines.push(
    `عنوان: ${draft.title}`,
    `نوع: ${typeLabel} — ${providerLabel}`,
    `تعداد کل: ${toPersianDigits(draft.installment_count)} قسط${paidLine}`,
    `مبلغ هر قسط: ${formatToman(draft.amount)}`,
    `${paidCount > 0 ? 'قسط بعدی' : 'اولین سررسید'}: ${formatJalaliDate(draft.first_due_date, 'long')}`
  );
  if (draft.interval_months > 1) {
    lines.push(`فاصله اقساط: هر ${toPersianDigits(draft.interval_months)} ماه`);
  }
  if (draft.sayadi_id) {
    lines.push(`🆔 شناسه صیادی: ${draft.sayadi_id}`);
  }
  if (draft.recipient_name) {
    lines.push(`👤 دریافت‌کننده: ${draft.recipient_name}`);
  }
  lines.push('', 'تایید می‌کنی؟');
  return lines.join('\n');
}

function dateToEpochDays(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - CALLBACK_DATE_EPOCH_MS) / 86_400_000);
}

function epochDaysToDate(days: number): string {
  const d = new Date(CALLBACK_DATE_EPOCH_MS + days * 86_400_000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function encodeBase64Url(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    const hasB1 = i < bytes.length;
    const b1 = hasB1 ? bytes[i++] : 0;
    const hasB2 = i < bytes.length;
    const b2 = hasB2 ? bytes[i++] : 0;
    out += CALLBACK_BASE64_ALPHABET[b0 >> 2];
    out += CALLBACK_BASE64_ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    if (hasB1) out += CALLBACK_BASE64_ALPHABET[((b1 & 15) << 2) | (b2 >> 6)];
    if (hasB2) out += CALLBACK_BASE64_ALPHABET[b2 & 63];
  }
  return out;
}

function decodeBase64Url(input: string): Uint8Array | null {
  const clean = input.replace(/=+$/, '');
  if (!/^[A-Za-z0-9_-]*$/.test(clean)) return null;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    const value = CALLBACK_BASE64_ALPHABET.indexOf(ch);
    if (value < 0) return null;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return new Uint8Array(bytes);
}

function truncateUtf8(text: string, maxBytes: number): Uint8Array {
  if (maxBytes <= 0 || !text) return new Uint8Array();
  const encoder = new TextEncoder();
  let result = '';
  let used = 0;
  for (const ch of text) {
    const size = encoder.encode(ch).length;
    if (used + size > maxBytes) break;
    result += ch;
    used += size;
  }
  return encoder.encode(result);
}

function truncateUtf8Words(text: string, maxBytes: number): Uint8Array {
  if (maxBytes <= 0 || !text.trim()) return new Uint8Array();
  const encoder = new TextEncoder();
  const words = text.trim().split(/\s+/);
  let result = '';
  for (const word of words) {
    const candidate = result ? `${result} ${word}` : word;
    if (encoder.encode(candidate).length <= maxBytes) {
      result = candidate;
    } else {
      break;
    }
  }
  if (result) return encoder.encode(result);
  return truncateUtf8(text, maxBytes);
}

function defaultDraftTitle(planType: PlanType, provider: ProviderId): string {
  if (planType === 'check') return 'چک صیادی';
  return PROVIDER_TEMPLATES[provider]?.defaultTitle ?? 'قسط جدید';
}

function writeVarint(out: number[], value: number): void {
  let v = value;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  out.push(v & 0x7f);
}

function readVarint(bytes: Uint8Array, offset: number): { value: number; offset: number } | null {
  let value = 0;
  let shift = 0;
  let pos = offset;
  while (pos < bytes.length && shift <= 35) {
    const b = bytes[pos++];
    value += (b & 0x7f) * 2 ** shift;
    if ((b & 0x80) === 0) return { value, offset: pos };
    shift += 7;
  }
  return null;
}

/**
 * Encodes a quick-add draft into a compact callback_data payload within Telegram's 64-byte limit.
 * Returns null if the payload cannot fit.
 */
export function encodeQuickAddCallbackData(draft: ExtractedPlanDraft, paidCount = 0): string | null {
  const providerCode = PROVIDER_CODES.indexOf(draft.provider);
  const typeCode = PLAN_TYPE_CODES.indexOf(draft.plan_type);
  if (providerCode < 0 || typeCode < 0) return null;
  const count = draft.installment_count;
  const paid = Math.max(0, Math.min(paidCount, count - 1));
  if (count < 1 || count > 120 || paid < 0 || paid > 119) return null;
  const interval = Math.max(1, Math.min(12, draft.interval_months));
  const days = dateToEpochDays(draft.first_due_date);
  if (!Number.isInteger(days) || days < 0 || days > 0xffff) return null;

  const maxPayloadChars = MAX_CALLBACK_DATA_BYTES - QUICK_ADD_V2_PREFIX.length;
  const maxBinaryBytes = Math.floor((maxPayloadChars * 3) / 4);

  // Base bytes: provider(1) + type(1) + flags(1) + count(1) + paid(1) + interval(1)
  // + amount varint + due days(2) + titleLen(1) + recipientLen(1).
  const amountVarint: number[] = [];
  writeVarint(amountVarint, Math.max(1, Math.round(draft.amount)));
  const sayadiDigits = (draft.sayadi_id ?? '').replace(/\D/g, '');
  const hasSayadi = sayadiDigits.length === 16;

  const baseBytes = 10 + amountVarint.length + (hasSayadi ? 8 : 0);
  const remaining = maxBinaryBytes - baseBytes;
  if (remaining < 0) return null;

  const titleText = draft.title || 'قسط جدید';
  const defaultTitle = defaultDraftTitle(draft.plan_type, draft.provider);
  // Omit titles equal to the deterministic default; the decoder reconstructs them.
  const titleOmittable = titleText === defaultTitle;
  const titleBytesAll = titleOmittable ? new Uint8Array() : truncateUtf8(titleText, 120);
  const recipientBytesAll = truncateUtf8(draft.recipient_name ?? '', 120);

  let titleBytes = titleBytesAll;
  let recipientBytes = recipientBytesAll;
  if (titleBytes.length + recipientBytes.length > remaining) {
    const remForTitle = remaining - recipientBytes.length;
    if (recipientBytes.length <= remaining && remForTitle >= 4) {
      titleBytes = truncateUtf8Words(titleText, remForTitle);
      if (titleOmittable) titleBytes = new Uint8Array();
    } else if (titleOmittable) {
      recipientBytes = truncateUtf8Words(draft.recipient_name ?? '', remaining);
    } else {
      titleBytes = truncateUtf8Words(titleText, remaining);
      recipientBytes = new Uint8Array();
    }
  }

  const flags =
    (hasSayadi ? 1 : 0) | (titleBytes.length > 0 ? 2 : 0) | (recipientBytes.length > 0 ? 4 : 0);

  const bytes: number[] = [
    providerCode,
    typeCode,
    flags,
    count,
    paid,
    interval,
    ...amountVarint,
    (days >> 8) & 0xff,
    days & 0xff,
  ];
  if (hasSayadi) {
    for (let i = 0; i < 16; i += 2) {
      bytes.push(Number(sayadiDigits.slice(i, i + 2)));
    }
  }
  bytes.push(titleBytes.length, ...titleBytes);
  bytes.push(recipientBytes.length, ...recipientBytes);

  if (bytes.length > maxBinaryBytes) return null;
  const encoded = `${QUICK_ADD_V2_PREFIX}${encodeBase64Url(new Uint8Array(bytes))}`;
  return encoded.length <= MAX_CALLBACK_DATA_BYTES ? encoded : null;
}

/** Decodes a compact v2 quick-add callback payload, re-validating it strictly. */
export function decodeQuickAddCallbackData(
  data: string
): { draft: ExtractedPlanDraft; paidCount: number } | null {
  if (!data.startsWith(QUICK_ADD_V2_PREFIX)) return null;
  const bytes = decodeBase64Url(data.slice(QUICK_ADD_V2_PREFIX.length));
  if (!bytes || bytes.length < 12) return null;

  const providerCode = bytes[0];
  const typeCode = bytes[1];
  const flags = bytes[2];
  const count = bytes[3];
  const paid = bytes[4];
  const interval = bytes[5];
  const provider = PROVIDER_CODES[providerCode];
  const planType = PLAN_TYPE_CODES[typeCode];
  if (!provider || !planType) return null;
  if (count < 1 || count > 120 || paid < 0 || paid >= count) return null;
  if (interval < 1 || interval > 12) return null;

  let offset = 6;
  const amountRead = readVarint(bytes, offset);
  if (!amountRead) return null;
  const amount = amountRead.value;
  offset = amountRead.offset;
  if (offset + 2 > bytes.length) return null;
  const days = (bytes[offset] << 8) | bytes[offset + 1];
  offset += 2;

  let sayadiId: string | undefined;
  if (flags & 1) {
    if (offset + 8 > bytes.length) return null;
    let digits = '';
    for (let i = 0; i < 8; i++) {
      digits += String(bytes[offset + i] % 100).padStart(2, '0');
    }
    offset += 8;
    sayadiId = digits;
  }

  if (offset + 1 > bytes.length) return null;
  const titleLen = bytes[offset++];
  if (offset + titleLen > bytes.length) return null;
  const titleBytes = bytes.slice(offset, offset + titleLen);
  offset += titleLen;

  if (offset + 1 > bytes.length) return null;
  const recipientLen = bytes[offset++];
  if (offset + recipientLen > bytes.length) return null;
  const recipientBytes = bytes.slice(offset, offset + recipientLen);

  const decoder = new TextDecoder();
  const title = decoder.decode(titleBytes).trim() || defaultDraftTitle(planType, provider);
  const recipient = decoder.decode(recipientBytes).trim();
  const firstDueDate = epochDaysToDate(days);

  const raw: Record<string, unknown> = {
    title,
    plan_type: planType,
    provider,
    amount,
    installment_count: count,
    first_due_date: firstDueDate,
    interval_months: interval,
  };
  if (sayadiId) raw.sayadi_id = sayadiId;
  if (recipient) raw.recipient_name = recipient;

  const draft = validateExtractedDraft(raw, firstDueDate);
  if (!draft) return null;
  const expectedCount = draft.installment_count;
  if (paid >= expectedCount) return null;
  return { draft, paidCount: paid };
}
