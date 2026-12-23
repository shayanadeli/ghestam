import { describe, expect, it } from 'vitest';
import { formatJalaliDate, getTehranNow } from '../src/shared/jalali';
import { formatToman } from '../src/shared/persian';
import {
  isOverdueReminderCandidate,
  matchReminderDaysBefore,
  OVERDUE_REMINDER_DAYS_BEFORE,
  runHourlyReminders,
} from '../src/worker/reminders';
import type { TelegramClient, InlineKeyboardMarkup, SendMessageOptions } from '../src/worker/telegram-api';

const TODAY = '2026-12-22';

describe('matchReminderDaysBefore', () => {
  it('matches configured remind_days for upcoming installments', () => {
    const dueToday = { due_date: '2026-12-22', paid_at: null, archived: false, snoozed_until: null };
    const dueTomorrow = { due_date: '2026-12-23', paid_at: null, archived: false, snoozed_until: null };
    const dueIn3 = { due_date: '2026-12-25', paid_at: null, archived: false, snoozed_until: null };
    const dueIn5 = { due_date: '2026-12-27', paid_at: null, archived: false, snoozed_until: null };

    expect(matchReminderDaysBefore(dueToday, [3, 1, 0], TODAY)).toBe(0);
    expect(matchReminderDaysBefore(dueTomorrow, [3, 1, 0], TODAY)).toBe(1);
    expect(matchReminderDaysBefore(dueIn3, [3, 1, 0], TODAY)).toBe(3);
    expect(matchReminderDaysBefore(dueIn5, [3, 1, 0], TODAY)).toBeNull();
    expect(matchReminderDaysBefore(dueIn3, [], TODAY)).toBeNull();
    expect(matchReminderDaysBefore(dueIn5, [5], TODAY)).toBe(5);
  });

  it('never reminds for paid or archived installments', () => {
    const base = { due_date: TODAY, paid_at: null, archived: false, snoozed_until: null };
    expect(matchReminderDaysBefore({ ...base, paid_at: '2026-12-20T10:00:00.000Z' }, [3, 1, 0], TODAY)).toBeNull();
    expect(matchReminderDaysBefore({ ...base, archived: true }, [3, 1, 0], TODAY)).toBeNull();
    expect(
      matchReminderDaysBefore({ ...base, archived: true, snoozed_until: TODAY }, [3, 1, 0], TODAY)
    ).toBeNull();
    expect(
      matchReminderDaysBefore({ ...base, paid_at: '2026-12-20T10:00:00.000Z', snoozed_until: TODAY }, [3, 1, 0], TODAY)
    ).toBeNull();
  });

  it('does not remind for overdue installments unless snoozed_until equals today', () => {
    const overdue = { due_date: '2026-12-20', paid_at: null, archived: false, snoozed_until: null };
    expect(matchReminderDaysBefore(overdue, [3, 1, 0], TODAY)).toBeNull();
    expect(matchReminderDaysBefore({ ...overdue, due_date: '2026-12-21' }, [30, 0], TODAY)).toBeNull();

    // Snoozed until today: always surfaces, clamped to 0 for already-overdue items
    expect(matchReminderDaysBefore({ ...overdue, snoozed_until: TODAY }, [3, 1, 0], TODAY)).toBe(0);
    expect(matchReminderDaysBefore({ ...overdue, snoozed_until: '2026-12-21' }, [3, 1, 0], TODAY)).toBeNull();
  });

  it('suppresses snoozed installments until snoozed_until, then treats that day as due', () => {
    const future = { due_date: '2026-12-25', paid_at: null, archived: false, snoozed_until: '2026-12-23' };
    expect(matchReminderDaysBefore(future, [3, 1, 0], TODAY)).toBeNull();

    const snoozedToday = { due_date: '2026-12-25', paid_at: null, archived: false, snoozed_until: TODAY };
    // days between today and due_date, regardless of remind_days
    expect(matchReminderDaysBefore(snoozedToday, [3, 1, 0], TODAY)).toBe(3);
    expect(matchReminderDaysBefore(snoozedToday, [], TODAY)).toBe(3);
    expect(matchReminderDaysBefore(snoozedToday, [1], TODAY)).toBe(3);

    // snooze already expired in the past: normal remind_days matching resumes
    const expiredSnooze = { due_date: '2026-12-25', paid_at: null, archived: false, snoozed_until: '2026-12-21' };
    expect(matchReminderDaysBefore(expiredSnooze, [3, 1, 0], TODAY)).toBe(3);
    expect(matchReminderDaysBefore(expiredSnooze, [1], TODAY)).toBeNull();
  });

  it('selects overdue reminder candidates strictly before today and not future-snoozed', () => {
    const base = { due_date: '2026-12-21', paid_at: null, archived: false, snoozed_until: null };
    expect(isOverdueReminderCandidate(base, TODAY)).toBe(true);
    expect(isOverdueReminderCandidate({ ...base, due_date: TODAY }, TODAY)).toBe(false);
    expect(isOverdueReminderCandidate({ ...base, due_date: '2026-12-23' }, TODAY)).toBe(false);
    expect(isOverdueReminderCandidate({ ...base, paid_at: '2026-12-20T00:00:00Z' }, TODAY)).toBe(false);
    expect(isOverdueReminderCandidate({ ...base, archived: true }, TODAY)).toBe(false);
    expect(isOverdueReminderCandidate({ ...base, snoozed_until: '2026-12-23' }, TODAY)).toBe(false);
    expect(isOverdueReminderCandidate({ ...base, snoozed_until: TODAY }, TODAY)).toBe(true);
    expect(isOverdueReminderCandidate({ ...base, snoozed_until: '2026-12-20' }, TODAY)).toBe(true);
  });
});

type Row = Record<string, any>;

interface ReminderState {
  users: Row[];
  plans: Row[];
  installments: Row[];
  reminders_sent: Array<{ installment_id: number; days_before: number }>;
}

class FakeReminderD1 {
  constructor(private state: ReminderState) {}
  prepare(sql: string) {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    let params: unknown[] = [];
    const queryAll = (): Row[] => {
      if (normalized.startsWith('SELECT * FROM users WHERE remind_hour = ?')) {
        return this.state.users
          .filter((u) => Number(u.remind_hour) === Number(params[0]))
          .map((u) => ({ ...u }));
      }
      if (
        normalized.includes('FROM installments i') &&
        normalized.includes('WHERE p.user_id = ? AND p.archived = 0 AND i.paid_at IS NULL')
      ) {
        const userId = Number(params[0]);
        return this.state.installments
          .flatMap((inst) => {
            const plan = this.state.plans.find((p) => Number(p.id) === Number(inst.plan_id));
            if (!plan) return [];
            if (
              Number(plan.user_id) !== userId ||
              Number(plan.archived ?? 0) !== 0 ||
              inst.paid_at !== null && inst.paid_at !== undefined
            ) {
              return [];
            }
            return [
              {
                id: inst.id,
                plan_id: inst.plan_id,
                due_date: inst.due_date,
                amount: inst.amount,
                paid_at: inst.paid_at ?? null,
                snoozed_until: inst.snoozed_until ?? null,
                plan_title: plan.title,
                provider: plan.provider,
                archived: plan.archived ?? 0,
                plan_type: plan.plan_type ?? 'installment',
                sayadi_id: plan.sayadi_id ?? '',
                recipient_name: plan.recipient_name ?? '',
                payment_info: plan.payment_info ?? '',
              },
            ];
          })
          .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)) || Number(a.id) - Number(b.id));
      }
      throw new Error(`Unhandled fake D1 query: ${normalized}`);
    };
    const runMutation = (): number => {
      if (normalized.startsWith('INSERT OR IGNORE INTO reminders_sent')) {
        const instId = Number(params[0]);
        const daysBefore = Number(params[1]);
        const exists = this.state.reminders_sent.some(
          (r) => r.installment_id === instId && r.days_before === daysBefore
        );
        if (exists) return 0;
        this.state.reminders_sent.push({ installment_id: instId, days_before: daysBefore });
        return 1;
      }
      if (normalized.startsWith('DELETE FROM reminders_sent WHERE installment_id = ? AND days_before = ?')) {
        const instId = Number(params[0]);
        const daysBefore = Number(params[1]);
        const before = this.state.reminders_sent.length;
        this.state.reminders_sent = this.state.reminders_sent.filter(
          (r) => !(r.installment_id === instId && r.days_before === daysBefore)
        );
        return before - this.state.reminders_sent.length;
      }
      if (normalized.startsWith('UPDATE users SET weekly_summary_last_sent = ? WHERE id = ?')) {
        const user = this.state.users.find((u) => Number(u.id) === Number(params[1]));
        if (!user) return 0;
        user.weekly_summary_last_sent = params[0];
        return 1;
      }
      throw new Error(`Unhandled fake D1 mutation: ${normalized}`);
    };
    const statement = {
      bind: (...next: unknown[]) => {
        params = next;
        return statement;
      },
      all: async () => ({ results: queryAll() }),
      first: async () => queryAll()[0] ?? null,
      run: async () => ({ meta: { changes: runMutation() } }),
    };
    return statement;
  }
}

interface SentMessage {
  chatId: number;
  text: string;
  replyMarkup?: InlineKeyboardMarkup;
  options?: SendMessageOptions;
}

function makeFakeTelegram(succeed = true) {
  const sent: SentMessage[] = [];
  const answered: string[] = [];
  const tg: TelegramClient = {
    async sendMessage(chatId, text, replyMarkup, options) {
      if (!succeed) return false;
      sent.push({ chatId, text, replyMarkup, options });
      return true;
    },
    async answerCallbackQuery(_id, text) {
      answered.push(text ?? '');
      return true;
    },
    async editMessageText() {
      return true;
    },
  };
  return { tg, sent, answered };
}

const TEHRAN_NOW = new Date('2026-12-22T06:00:00Z'); // Tehran 2026-12-22 09:30 (Tuesday)

function makeUser(overrides: Row = {}): Row {
  return {
    id: 1,
    telegram_id: 1001,
    chat_id: 1001,
    name: 'کاربر تست',
    monthly_income: null,
    remind_days: '[]',
    remind_hour: 9,
    weekly_summary: 0,
    weekly_summary_last_sent: null,
    theme: 'navy',
    color_mode: 'auto',
    ics_token: 'a'.repeat(32),
    login_token: 'b'.repeat(48),
    overdue_reminder: 1,
    pin_hash: null,
    created_at: '2026-12-21 08:00:00',
    ...overrides,
  };
}

function makePlan(overrides: Row = {}): Row {
  return {
    id: 10,
    user_id: 1,
    title: 'گوشی <تست>',
    provider: 'store',
    plan_type: 'installment',
    sayadi_id: '',
    recipient_name: '',
    payment_info: 'کارت 6037 & <بانک>',
    installment_count: 1,
    first_due_date: '2026-12-20',
    interval_months: 1,
    default_amount: 1_000_000,
    note: '',
    archived: 0,
    created_at: '2026-12-21 08:00:00',
    ...overrides,
  };
}

function makeInst(id: number, planId: number, dueDate: string, overrides: Row = {}): Row {
  return {
    id,
    plan_id: planId,
    due_date: dueDate,
    amount: 1_000_000,
    paid_at: null,
    snoozed_until: null,
    receipt_note: '',
    receipt_file_id: null,
    ...overrides,
  };
}

describe('runHourlyReminders overdue reminders', () => {
  function overdueState(overdueReminder = 1): ReminderState {
    return {
      users: [makeUser({ overdue_reminder: overdueReminder })],
      plans: [
        makePlan({ id: 10, title: 'گوشی <تست>', payment_info: 'کارت 6037 & <بانک>' }),
        makePlan({
          id: 11,
          title: 'چک صیادی',
          provider: 'other',
          plan_type: 'check',
          sayadi_id: 'S<1>',
          recipient_name: 'فروشنده & شریک',
          payment_info: 'شبا IR00',
        }),
        makePlan({ id: 12, title: 'بایگانی', archived: 1, payment_info: 'بایگانی' }),
      ],
      installments: [
        makeInst(101, 10, '2026-12-20'),
        makeInst(102, 10, '2026-12-15', { paid_at: '2026-12-10T10:00:00.000Z' }),
        makeInst(103, 11, '2026-12-18'),
        makeInst(104, 12, '2026-12-10'),
        makeInst(105, 10, '2026-12-10', { snoozed_until: '2026-12-23' }),
        makeInst(106, 10, '2026-12-23'),
        makeInst(107, 10, '2026-12-19', { snoozed_until: '2026-12-22' }),
        makeInst(108, 10, '2026-12-19', { snoozed_until: '2026-12-21' }),
      ],
      reminders_sent: [],
    };
  }

  it('sends once per overdue installment when enabled, escapes HTML, and keeps copyable info', async () => {
    const state = overdueState(1);
    const db = new FakeReminderD1(state) as unknown as D1Database;
    const fake = makeFakeTelegram(true);

    const result = await runHourlyReminders(db, fake.tg, TEHRAN_NOW);
    expect(result.tehranIsoDate).toBe('2026-12-22');
    expect(result.overdueRemindersSent).toBe(4);
    expect(result.remindersSent).toBe(4);
    expect(fake.sent).toHaveLength(4);

    const byPaidCallback = new Map(
      fake.sent.map((m) => [m.replyMarkup?.inline_keyboard[0][0].callback_data ?? '', m])
    );
    expect([...byPaidCallback.keys()].sort()).toEqual(['paid:101', 'paid:103', 'paid:107', 'paid:108']);
    for (const sent of fake.sent) {
      expect(sent.chatId).toBe(1001);
      expect(sent.options?.parse_mode).toBe('HTML');
      expect(sent.replyMarkup?.inline_keyboard[0].map((b) => b.callback_data)).toEqual([
        `paid:${sent.replyMarkup?.inline_keyboard[0][0].callback_data?.split(':')[1]}`,
        `snooze:${sent.replyMarkup?.inline_keyboard[0][0].callback_data?.split(':')[1]}`,
      ]);
    }

    const msg101 = byPaidCallback.get('paid:101')!.text;
    expect(msg101).toContain('گوشی &lt;تست&gt;');
    expect(msg101).not.toContain('گوشی <تست>');
    expect(msg101).toContain(formatJalaliDate('2026-12-20', 'long'));
    expect(msg101).toContain('۲ روز');
    expect(msg101).toContain(formatToman(1_000_000));
    expect(msg101).toContain('<code>کارت 6037 &amp; &lt;بانک&gt;</code>');

    const msg103 = byPaidCallback.get('paid:103')!.text;
    expect(msg103).toContain('🆔 شناسه صیادی: S&lt;1&gt;');
    expect(msg103).toContain('👤 دریافت‌کننده: فروشنده &amp; شریک');
    expect(msg103).toContain('<code>شبا IR00</code>');
    expect(msg103).toContain('۴ روز');

    expect(byPaidCallback.has('paid:102')).toBe(false); // paid
    expect(byPaidCallback.has('paid:104')).toBe(false); // archived plan
    expect(byPaidCallback.has('paid:105')).toBe(false); // snoozed in future
    expect(byPaidCallback.has('paid:106')).toBe(false); // future due

    expect(state.reminders_sent).toHaveLength(4);
    expect(state.reminders_sent.every((r) => r.days_before === OVERDUE_REMINDER_DAYS_BEFORE)).toBe(true);

    // Re-running the cron must not duplicate any overdue alert.
    const fake2 = makeFakeTelegram(true);
    const rerun = await runHourlyReminders(db, fake2.tg, TEHRAN_NOW);
    expect(rerun.overdueRemindersSent).toBe(0);
    expect(rerun.remindersSent).toBe(0);
    expect(fake2.sent).toHaveLength(0);
    expect(state.reminders_sent).toHaveLength(4);
  });

  it('sends nothing when overdue_reminder is disabled', async () => {
    const state = overdueState(0);
    // Keep only plain overdue installments (no snoozed-today standard reminder).
    state.installments = [
      makeInst(101, 10, '2026-12-20'),
      makeInst(103, 11, '2026-12-18'),
      makeInst(105, 10, '2026-12-10', { snoozed_until: '2026-12-23' }),
    ];
    const db = new FakeReminderD1(state) as unknown as D1Database;
    const fake = makeFakeTelegram(true);

    const result = await runHourlyReminders(db, fake.tg, TEHRAN_NOW);
    expect(result.overdueRemindersSent).toBe(0);
    expect(result.remindersSent).toBe(0);
    expect(fake.sent).toHaveLength(0);
    expect(state.reminders_sent).toHaveLength(0);
  });

  it('includes payment_info and Sayadi fields in standard reminders and dedupes across runs', async () => {
    const state: ReminderState = {
      users: [makeUser({ remind_days: '[0]', overdue_reminder: 1 })],
      plans: [
        makePlan({ id: 10, title: 'گوشی <تست>', payment_info: 'کارت <6037> & بانک' }),
        makePlan({
          id: 11,
          title: 'چک امروز',
          provider: 'other',
          plan_type: 'check',
          sayadi_id: 'CHK-1',
          recipient_name: 'فروشنده',
          payment_info: 'شبا IR00',
        }),
      ],
      installments: [makeInst(201, 10, '2026-12-22'), makeInst(202, 11, '2026-12-22')],
      reminders_sent: [],
    };
    const db = new FakeReminderD1(state) as unknown as D1Database;

    // Failed delivery releases the claim so the next run can retry cleanly.
    const failing = makeFakeTelegram(false);
    const failedRun = await runHourlyReminders(db, failing.tg, TEHRAN_NOW);
    expect(failedRun.remindersSent).toBe(0);
    expect(state.reminders_sent).toHaveLength(0);

    const fake = makeFakeTelegram(true);
    const result = await runHourlyReminders(db, fake.tg, TEHRAN_NOW);
    expect(result.overdueRemindersSent).toBe(0);
    expect(result.remindersSent).toBe(2);
    expect(fake.sent).toHaveLength(2);
    const msg201 = fake.sent.find((m) => m.text.includes('گوشی &lt;تست&gt;'))!.text;
    expect(msg201).toContain('<code>کارت &lt;6037&gt; &amp; بانک</code>');
    expect(msg201).not.toContain('گوشی <تست>');
    const msg202 = fake.sent.find((m) => m.text.includes('چک امروز'))!.text;
    expect(msg202).toContain('🆔 شناسه صیادی: CHK-1');
    expect(msg202).toContain('👤 دریافت‌کننده: فروشنده');
    expect(msg202).toContain('<code>شبا IR00</code>');
    expect(state.reminders_sent.map((r) => r.days_before)).toEqual([0, 0]);

    const fake2 = makeFakeTelegram(true);
    const rerun = await runHourlyReminders(db, fake2.tg, TEHRAN_NOW);
    expect(rerun.remindersSent).toBe(0);
    expect(fake2.sent).toHaveLength(0);
  });
});
