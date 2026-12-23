/**
 * Persian reminder/celebration message templates and the natural-language quick-add parser.
 */
import { JALALI_MONTH_NAMES, gregorianToJalali, jalaliToGregorianIso } from '../shared/jalali';
import { formatToman, toEnglishDigits, toPersianDigits } from '../shared/persian';
import type { ProviderId } from '../shared/types';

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

export interface ReminderMessageContext {
  title: string;
  provider: string;
  amount: number;
  daysBefore: number;
}

export function pickReminderMessage(
  ctx: ReminderMessageContext,
  seed: number = Math.floor(Math.random() * 1000)
): string {
  const amountText = formatToman(ctx.amount);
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
  return template
    .replace(/\{title\}/g, ctx.title)
    .replace(/\{amount\}/g, amountText)
    .replace(/\{days\}/g, toPersianDigits(ctx.daysBefore));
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
