import { describe, expect, it } from 'vitest';
import { escapeIcsText, toIcsDateCompact } from '../src/worker/ics';
import {
  mapInstallmentRow,
  mapPlanRow,
  mapUserRow,
  normalizeIsoTimestamp,
  randomToken,
} from '../src/worker/db';
import { parseQuickAddMessage, pickCompletionCongrats, pickReminderMessage } from '../src/worker/messages';
import {
  formatToman,
  toPersianDigits,
} from '../src/shared/persian';

describe('Persian natural-language quick-add parser', () => {
  const today = '2026-12-22'; // 1405/10/01

  it('parses «گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر» with next-year rollover', () => {
    const parsed = parseQuickAddMessage('گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر', today);
    expect(parsed).toEqual({
      title: 'گوشی',
      provider: 'store',
      count: 12,
      paidCount: 0,
      amount: 3_000_000,
      // Azar (month 9) is before Dey (month 10) -> next Jalali year 1406/09/01
      nextDueDate: '2027-11-22',
    });
  });

  it('parses paid installments and bank loan provider', () => {
    const parsed = parseQuickAddMessage('وام 6 ماهه 2 تا دادم ماهی 1 میلیون', today);
    expect(parsed).toEqual({
      title: 'وام',
      provider: 'bank_loan',
      count: 6,
      paidCount: 2,
      amount: 1_000_000,
      nextDueDate: today,
    });
  });

  it('parses decimal amounts and thousand units', () => {
    expect(parseQuickAddMessage('لپ‌تاپ ۶ ماهه ماهی ۲.۵ میلیون', today)).toMatchObject({
      provider: 'store',
      count: 6,
      amount: 2_500_000,
    });
    expect(parseQuickAddMessage('ماشین ۱۲ ماهه ماهی ۲۵۰ هزار', today)).toMatchObject({
      provider: 'car',
      count: 12,
      amount: 250_000,
    });
  });

  it('resolves explicit Jalali month names to Gregorian ISO dates', () => {
    const parsed = parseQuickAddMessage('قسط دیجی‌پی ۴ قسط ماهی ۴ میلیون از اول دی', today);
    expect(parsed).not.toBeNull();
    expect(parsed?.provider).toBe('digipay');
    expect(parsed?.count).toBe(4);
    expect(parsed?.amount).toBe(4_000_000);
    expect(parsed?.nextDueDate).toBe('2026-12-22');
  });

  it('returns null for non-plan messages and invalid counts/payments', () => {
    expect(parseQuickAddMessage('سلام خوبی؟', today)).toBeNull();
    expect(parseQuickAddMessage('/month', today)).toBeNull();
    expect(parseQuickAddMessage('گوشی ۱۲ ماهه', today)).toBeNull();
    expect(parseQuickAddMessage('وام ۶ ماهه ۶ تا دادم ماهی ۱ میلیون', today)).toBeNull();
    expect(parseQuickAddMessage('وام ۰ ماهه ماهی ۱ میلیون', today)).toBeNull();
    expect(parseQuickAddMessage('', today)).toBeNull();
  });
});

describe('reminder and completion messages', () => {
  const ctx = { title: 'گوشی موبایل', provider: 'store', amount: 1_349_000, daysBefore: 0 };

  it('renders today/ tomorrow/ later templates deterministically without leftover placeholders', () => {
    const todayMsg = pickReminderMessage({ ...ctx, daysBefore: 0 }, 0);
    expect(todayMsg).toContain('گوشی موبایل');
    expect(todayMsg).toContain(formatToman(1_349_000));
    expect(todayMsg).not.toMatch(/\{(title|amount|days)\}/);

    const tomorrowMsg = pickReminderMessage({ ...ctx, daysBefore: 1 }, 0);
    expect(tomorrowMsg).toContain('گوشی موبایل');
    expect(tomorrowMsg).toContain(formatToman(1_349_000));
    expect(tomorrowMsg).not.toMatch(/\{(title|amount|days)\}/);

    const laterMsg = pickReminderMessage({ ...ctx, daysBefore: 5 }, 0);
    expect(laterMsg).toContain(toPersianDigits(5));
    expect(laterMsg).toContain('گوشی موبایل');
    expect(laterMsg).toContain(formatToman(1_349_000));
    expect(laterMsg).not.toMatch(/\{(title|amount|days)\}/);
  });

  it('falls back to the other provider templates for unknown providers', () => {
    const msg = pickReminderMessage({ ...ctx, provider: 'unknown_provider' }, 0);
    expect(msg.length).toBeGreaterThan(0);
  });

  it('renders a completion congratulation containing the plan title', () => {
    expect(pickCompletionCongrats('گوشی موبایل')).toContain('گوشی موبایل');
  });
});

describe('ICS helpers', () => {
  it('escapes iCalendar text and compacts dates', () => {
    expect(escapeIcsText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
    expect(toIcsDateCompact('2026-12-22')).toBe('20261222');
    expect(toIcsDateCompact('2026-12-22T10:00:00Z')).toBe('20261222');
  });

  it('normalizes bare CR and CRLF line endings to \\n escapes', () => {
    expect(escapeIcsText('line1\r\nline2\rline3\nline4')).toBe('line1\\nline2\\nline3\\nline4');
    expect(escapeIcsText('\r')).toBe('\\n');
  });
});

describe('DB row mappers', () => {
  const baseUserRow = {
    id: 7,
    telegram_id: 999,
    chat_id: 888,
    name: 'تستر',
    monthly_income: 25000000,
    remind_days: '[5,1,0]',
    remind_hour: 9,
    weekly_summary: 1,
    theme: 'teal',
    color_mode: 'dark',
    ics_token: 'a'.repeat(32),
    login_token: 'b'.repeat(48),
    overdue_reminder: 1,
    pin_hash: 'pbkdf2_sha256$100000$c2FsdA==$aGFzaA==',
    created_at: '2026-12-21 08:30:00',
  };

  it('never exposes pin_hash and derives pin_enabled from its presence', () => {
    const user = mapUserRow(baseUserRow);
    expect(user.pin_enabled).toBe(true);
    expect('pin_hash' in user).toBe(false);
    expect(JSON.stringify(user)).not.toContain('pin_hash');
    expect(JSON.stringify(user)).not.toContain('pbkdf2_sha256');
    expect(user).not.toHaveProperty('weekly_summary_last_sent');
    expect(user.created_at).toBe('2026-12-21T08:30:00.000Z');
    expect(user.remind_days).toEqual([5, 1, 0]);
    expect(user.theme).toBe('teal');
    expect(user.color_mode).toBe('dark');
    expect(user.overdue_reminder).toBe(true);
  });

  it('falls back to safe defaults for missing/invalid optional user fields', () => {
    const user = mapUserRow({
      ...baseUserRow,
      pin_hash: null,
      remind_days: 'not-json',
      theme: 'rainbow',
      color_mode: 'sepia',
      overdue_reminder: 0,
      login_token: null,
      monthly_income: null,
    });
    expect(user.pin_enabled).toBe(false);
    expect(user.remind_days).toEqual([3, 1, 0]);
    expect(user.theme).toBe('navy');
    expect(user.color_mode).toBe('auto');
    expect(user.overdue_reminder).toBe(false);
    expect(user.login_token).toBe('');
    expect(user.monthly_income).toBeNull();
  });

  it('maps plan rows with v2 defaults and validates plan_type', () => {
    const plan = mapPlanRow({
      id: 3,
      user_id: 7,
      title: 'چک صیادی',
      provider: 'store',
      plan_type: 'check',
      sayadi_id: '123',
      recipient_name: 'فروشنده',
      payment_info: 'card',
      installment_count: 1,
      first_due_date: '2026-12-22',
      interval_months: 1,
      default_amount: 5000000,
      note: '',
      archived: 0,
      created_at: '2026-12-21 08:30:00',
    });
    expect(plan).toMatchObject({
      id: 3,
      plan_type: 'check',
      sayadi_id: '123',
      recipient_name: 'فروشنده',
      payment_info: 'card',
      archived: false,
      created_at: '2026-12-21T08:30:00.000Z',
    });
    const legacy = mapPlanRow({ id: 4, user_id: 7, title: 'قدیمی', provider: 'other', plan_type: 'bogus' });
    expect(legacy.plan_type).toBe('installment');
    expect(legacy.sayadi_id).toBe('');
    expect(legacy.recipient_name).toBe('');
    expect(legacy.payment_info).toBe('');
    expect(legacy.note).toBe('');
  });

  it('maps installment rows with receipt fields and defaults', () => {
    const inst = mapInstallmentRow({
      id: 10,
      plan_id: 3,
      due_date: '2026-12-22',
      amount: 1500000,
      paid_at: null,
      snoozed_until: null,
      receipt_note: 'کد پیگیری ۱۲۳',
      receipt_file_id: 'AgACAgQAAxkBAAI',
      plan_title: 'گوشی',
      provider: 'store',
      archived: 0,
    });
    expect(inst).toEqual({
      id: 10,
      plan_id: 3,
      due_date: '2026-12-22',
      amount: 1500000,
      paid_at: null,
      snoozed_until: null,
      plan_title: 'گوشی',
      provider: 'store',
      archived: false,
      receipt_note: 'کد پیگیری ۱۲۳',
      receipt_file_id: 'AgACAgQAAxkBAAI',
    });
    const minimal = mapInstallmentRow({
      id: 11,
      plan_id: 3,
      due_date: '2026-12-23',
      amount: 100,
      plan_title: 'x',
      provider: 'other',
    });
    expect(minimal.receipt_note).toBe('');
    expect(minimal.receipt_file_id).toBeNull();
    expect(minimal.paid_at).toBeNull();
    expect(minimal.archived).toBe(false);
  });

  it('normalizes SQLite timestamps and generates hex tokens', () => {
    expect(normalizeIsoTimestamp('2026-12-21 08:30:00')).toBe('2026-12-21T08:30:00.000Z');
    expect(normalizeIsoTimestamp('2026-12-21T08:30:00.000Z')).toBe('2026-12-21T08:30:00.000Z');
    expect(normalizeIsoTimestamp('')).toBe('');
    const token16 = randomToken(16);
    const token24 = randomToken(24);
    expect(token16).toMatch(/^[a-f0-9]{32}$/);
    expect(token24).toMatch(/^[a-f0-9]{48}$/);
    expect(randomToken(16)).not.toBe(token16);
  });
});
