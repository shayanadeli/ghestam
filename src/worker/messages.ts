/**
 * Persian reminder/celebration message templates and the natural-language quick-add parser.
 */
import {
  JALALI_MONTH_NAMES,
  formatJalaliDate,
  gregorianToJalali,
  jalaliToGregorianIso,
} from '../shared/jalali';
import { formatToman, toEnglishDigits, toPersianDigits } from '../shared/persian';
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
