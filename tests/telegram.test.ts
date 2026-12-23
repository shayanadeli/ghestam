import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { addDaysIso, addJalaliMonths, getTehranNow } from '../src/shared/jalali';
import type { AppEnv } from '../src/shared/types';
import {
  handleTelegramWebhook,
  PAY_LIST_LIMIT,
  prioritizePayInstallments,
} from '../src/worker/telegram';
import type { InlineKeyboardMarkup, SendMessageOptions, TelegramClient } from '../src/worker/telegram-api';

const SECRET = 'qa-synthetic-webhook-secret';
const USER_A_TG = 1001;
const USER_B_TG = 2002;
const USER_A_NAME = 'کاربر یک';
const USER_B_NAME = 'کاربر دو';

type Row = Record<string, any>;

interface TgState {
  users: Row[];
  plans: Row[];
  installments: Row[];
}

function joinedRow(inst: Row, plan: Row): Row {
  return {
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
  };
}

class FakeTelegramD1 {
  constructor(private state: TgState) {}

  prepare(sql: string) {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    let params: unknown[] = [];

    const queryAll = (): Row[] => {
      if (normalized === 'SELECT * FROM users WHERE telegram_id = ?') {
        const user = this.state.users.find((u) => Number(u.telegram_id) === Number(params[0]));
        return user ? [{ ...user }] : [];
      }
      if (normalized === 'SELECT * FROM users WHERE id = ?') {
        const user = this.state.users.find((u) => Number(u.id) === Number(params[0]));
        return user ? [{ ...user }] : [];
      }
      if (
        normalized.includes('FROM installments i') &&
        normalized.includes('INNER JOIN plans p ON p.id = i.plan_id') &&
        normalized.includes('WHERE i.id = ? AND p.user_id = ?')
      ) {
        const instId = Number(params[0]);
        const userId = Number(params[1]);
        const inst = this.state.installments.find((i) => Number(i.id) === instId);
        if (!inst) return [];
        const plan = this.state.plans.find((p) => Number(p.id) === Number(inst.plan_id));
        if (!plan || Number(plan.user_id) !== userId) return [];
        return [joinedRow(inst, plan)];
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
            if (Number(plan.user_id) !== userId || Number(plan.archived ?? 0) !== 0) return [];
            if (inst.paid_at !== null && inst.paid_at !== undefined) return [];
            return [joinedRow(inst, plan)];
          })
          .sort(
            (a, b) =>
              String(a.due_date).localeCompare(String(b.due_date)) || Number(a.id) - Number(b.id)
          );
      }
      if (normalized.startsWith('SELECT COUNT(*) AS cnt FROM installments WHERE plan_id = ? AND paid_at IS NULL')) {
        const planId = Number(params[0]);
        const cnt = this.state.installments.filter(
          (i) => Number(i.plan_id) === planId && (i.paid_at === null || i.paid_at === undefined)
        ).length;
        return [{ cnt }];
      }
      throw new Error(`Unhandled fake D1 query: ${normalized}`);
    };

    const runMutation = (): number => {
      if (normalized === 'UPDATE users SET login_token = ? WHERE id = ?') {
        const user = this.state.users.find((u) => Number(u.id) === Number(params[1]));
        if (!user) return 0;
        user.login_token = params[0];
        return 1;
      }
      if (normalized === 'UPDATE users SET chat_id = ?, name = ? WHERE id = ?') {
        const user = this.state.users.find((u) => Number(u.id) === Number(params[2]));
        if (!user) return 0;
        user.chat_id = params[0];
        user.name = params[1];
        return 1;
      }
      if (
        normalized ===
        'UPDATE installments SET paid_at = COALESCE(paid_at, ?), snoozed_until = NULL WHERE id = ?'
      ) {
        const inst = this.state.installments.find((i) => Number(i.id) === Number(params[1]));
        if (!inst) return 0;
        if (inst.paid_at === null || inst.paid_at === undefined) inst.paid_at = params[0];
        inst.snoozed_until = null;
        return 1;
      }
      if (normalized === 'UPDATE installments SET snoozed_until = ? WHERE id = ?') {
        const inst = this.state.installments.find((i) => Number(i.id) === Number(params[1]));
        if (!inst) return 0;
        inst.snoozed_until = params[0];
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

function makeFakeTelegram() {
  const sent: SentMessage[] = [];
  const answered: string[] = [];
  const edits: Array<{ chatId: number; messageId: number; text: string }> = [];
  const tg: TelegramClient = {
    async sendMessage(chatId, text, replyMarkup, options) {
      sent.push({ chatId, text, replyMarkup, options });
      return true;
    },
    async answerCallbackQuery(_id, text) {
      answered.push(text ?? '');
      return true;
    },
    async editMessageText(chatId, messageId, text) {
      edits.push({ chatId, messageId, text });
      return true;
    },
  };
  return { tg, sent, answered, edits };
}

function makeUser(id: number, telegramId: number, name: string): Row {
  return {
    id,
    telegram_id: telegramId,
    chat_id: telegramId,
    name,
    monthly_income: null,
    remind_days: '[3,1,0]',
    remind_hour: 9,
    weekly_summary: 1,
    weekly_summary_last_sent: null,
    theme: 'navy',
    color_mode: 'auto',
    ics_token: String.fromCharCode(96 + id).repeat(32),
    login_token: String(id).repeat(48),
    overdue_reminder: 1,
    pin_hash: null,
    created_at: '2026-12-21 08:00:00',
  };
}

function makePlan(id: number, userId: number, title: string, overrides: Row = {}): Row {
  return {
    id,
    user_id: userId,
    title,
    provider: 'store',
    plan_type: 'installment',
    sayadi_id: '',
    recipient_name: '',
    payment_info: '',
    installment_count: 1,
    first_due_date: '2026-12-22',
    interval_months: 1,
    default_amount: 1_500_000,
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
    amount: 1_500_000,
    paid_at: null,
    snoozed_until: null,
    receipt_note: '',
    receipt_file_id: null,
    ...overrides,
  };
}

async function sendUpdate(state: TgState, tg: TelegramClient, update: unknown) {
  const app = new Hono<AppEnv>();
  app.post('/telegram/webhook', (c) => handleTelegramWebhook(c, tg));
  const env = {
    DB: new FakeTelegramD1(state) as unknown as D1Database,
    WEBHOOK_SECRET: SECRET,
    DEV_MOCK_TELEGRAM: 'true',
  } as unknown as AppEnv['Bindings'];
  const res = await app.request(
    '/telegram/webhook',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Bot-Api-Secret-Token': SECRET,
      },
      body: JSON.stringify(update),
    },
    env
  );
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

function messageUpdate(telegramId: number, name: string, text: string) {
  return {
    message: {
      chat: { id: telegramId },
      from: { id: telegramId, first_name: name },
      text,
    },
  };
}

function callbackUpdate(
  telegramId: number,
  name: string,
  data: string,
  messageId = 42
) {
  return {
    callback_query: {
      id: `cb-${data}-${telegramId}`,
      from: { id: telegramId, first_name: name },
      data,
      message: { chat: { id: telegramId }, message_id: messageId },
    },
  };
}

describe('prioritizePayInstallments', () => {
  it('orders overdue first, then current Jalali month, then later months', () => {
    const ordered = prioritizePayInstallments(
      [
        { id: 5, dueDate: '2027-02-15' },
        { id: 4, dueDate: '2026-12-25' },
        { id: 2, dueDate: '2026-12-20' },
        { id: 1, dueDate: '2026-12-10' },
        { id: 3, dueDate: '2026-12-22' },
      ],
      '2026-12-22'
    );
    expect(ordered.map((i) => i.id)).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('Telegram /pay command', () => {
  it('mentions /pay in /start help and replies with a friendly empty state', async () => {
    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [makePlan(10, 1, 'پلن بایگانی‌شده', { archived: 1 })],
      installments: [
        makeInst(101, 10, '2026-12-10'),
        makeInst(102, 10, '2026-12-11', { paid_at: '2026-12-11T10:00:00.000Z' }),
      ],
    };
    const fakeStart = makeFakeTelegram();
    const start = await sendUpdate(state, fakeStart.tg, messageUpdate(USER_A_TG, USER_A_NAME, '/start'));
    expect(start.status).toBe(200);
    expect(fakeStart.sent).toHaveLength(1);
    expect(fakeStart.sent[0].text).toContain('/pay');
    expect(fakeStart.sent[0].replyMarkup?.inline_keyboard[0][0].web_app).toBeDefined();

    const fake = makeFakeTelegram();
    const res = await sendUpdate(state, fake.tg, messageUpdate(USER_A_TG, USER_A_NAME, '/pay'));
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true });
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].text).toContain('هیچ قسط پرداخت‌نشده‌ای نداری');
    expect(fake.sent[0].replyMarkup).toBeUndefined();
  });

  it('lists urgent unpaid installments with escaped copyable info, buttons and the 8-item cap', async () => {
    const today = getTehranNow().isoDate;
    const overdueLate = addDaysIso(today, -3);
    const overdueEarly = addDaysIso(today, -10);
    const nextMonth = addJalaliMonths(today, 1, 1);
    const laterMonth = addJalaliMonths(today, 2, 1);

    const plans: Row[] = [
      makePlan(10, 1, 'معوق اول <b>', { payment_info: 'کارت <6037> & بانک' }),
      makePlan(11, 1, 'معوق دوم'),
      makePlan(12, 1, 'قسط امروز', { payment_info: 'شبا IR-12' }),
      makePlan(100, 1, 'بایگانی مخفی', { archived: 1, payment_info: 'نباید دیده شود' }),
    ];
    const installments: Row[] = [
      makeInst(1, 10, overdueEarly, { amount: 2_500_000 }),
      makeInst(2, 11, overdueLate),
      makeInst(4, 12, today),
      makeInst(21, 10, today, { paid_at: '2026-12-01T10:00:00.000Z' }),
      makeInst(20, 100, addDaysIso(today, -20)),
    ];
    for (let idx = 0; idx < 6; idx++) {
      const planId = 30 + idx;
      plans.push(makePlan(planId, 1, `قسط آینده ${idx + 5}`));
      installments.push(makeInst(5 + idx, planId, nextMonth));
    }
    plans.push(makePlan(60, 1, 'قسط ماه بعدتر'));
    installments.push(makeInst(30, 60, laterMonth));

    const state: TgState = { users: [makeUser(1, USER_A_TG, USER_A_NAME)], plans, installments };
    const fake = makeFakeTelegram();
    const res = await sendUpdate(state, fake.tg, messageUpdate(USER_A_TG, USER_A_NAME, '/pay'));
    expect(res.status).toBe(200);
    expect(fake.sent).toHaveLength(1);
    const sent = fake.sent[0];
    expect(sent.chatId).toBe(USER_A_TG);
    expect(sent.options?.parse_mode).toBe('HTML');
    expect(sent.text).toContain('۸ مورد');

    // Escaping + copyable payment info.
    expect(sent.text).toContain('معوق اول &lt;b&gt;');
    expect(sent.text).not.toContain('معوق اول <b>');
    expect(sent.text).toContain('<code>کارت &lt;6037&gt; &amp; بانک</code>');
    expect(sent.text).toContain('<code>شبا IR-12</code>');
    expect(sent.text).toContain('⚠️ عقب‌افتاده');
    expect(sent.text).toContain('📅 امروز');
    expect(sent.text).toContain('⏳ پیش‌رو');
    expect(sent.text).not.toContain('بایگانی مخفی');
    expect(sent.text).not.toContain('نباید دیده شود');

    // Priority ordering: two overdue (earliest first), today, then upcoming.
    const idxOverdueEarly = sent.text.indexOf('معوق اول');
    const idxOverdueLate = sent.text.indexOf('معوق دوم');
    const idxToday = sent.text.indexOf('قسط امروز');
    const idxUpcoming = sent.text.indexOf('قسط آینده 5');
    expect(idxOverdueEarly).toBeGreaterThanOrEqual(0);
    expect(idxOverdueEarly).toBeLessThan(idxOverdueLate);
    expect(idxOverdueLate).toBeLessThan(idxToday);
    expect(idxToday).toBeLessThan(idxUpcoming);

    // Cap to PAY_LIST_LIMIT and keyboard shape.
    const keyboard = sent.replyMarkup?.inline_keyboard ?? [];
    expect(keyboard).toHaveLength(PAY_LIST_LIMIT);
    expect(keyboard.map((row) => row[0].callback_data)).toEqual([
      'paid:1',
      'paid:2',
      'paid:4',
      'paid:5',
      'paid:6',
      'paid:7',
      'paid:8',
      'paid:9',
    ]);
    expect(keyboard[0].map((b) => b.callback_data)).toEqual(['paid:1', 'payinfo:1']);
    expect(keyboard[1].map((b) => b.callback_data)).toEqual(['paid:2']);
    expect(keyboard[2].map((b) => b.callback_data)).toEqual(['paid:4', 'payinfo:4']);
  });
});

describe('Telegram callback ownership and payinfo', () => {
  function ownershipState(): TgState {
    return {
      users: [
        makeUser(1, USER_A_TG, USER_A_NAME),
        makeUser(2, USER_B_TG, USER_B_NAME),
      ],
      plans: [
        makePlan(10, 1, 'پلن کاربر اول', {
          plan_type: 'check',
          sayadi_id: 'S-A',
          recipient_name: 'فروشنده',
          payment_info: 'محرمانه <6037> & شبا',
        }),
        makePlan(20, 2, 'پلن کاربر دوم'),
      ],
      installments: [makeInst(101, 10, '2026-12-22', { amount: 2_000_000 })],
    };
  }

  it('rejects foreign paid:, snooze: and payinfo: callbacks with zero mutation or data leak', async () => {
    for (const data of ['paid:101', 'snooze:101', 'payinfo:101']) {
      const state = ownershipState();
      const fake = makeFakeTelegram();
      const res = await sendUpdate(state, fake.tg, callbackUpdate(USER_B_TG, USER_B_NAME, data));
      expect(res.status).toBe(200);
      expect(res.json).toEqual({ ok: true });
      expect(fake.answered).toContain('قسط پیدا نشد.');
      expect(fake.sent).toHaveLength(0);
      expect(fake.edits).toHaveLength(0);
      expect(fake.answered.join(' ')).not.toContain('محرمانه');
      expect(state.installments[0].paid_at).toBeNull();
      expect(state.installments[0].snoozed_until).toBeNull();
    }
  });

  it('allows the owner to fetch payinfo as copyable HTML and paid callbacks work for the owner', async () => {
    const state = ownershipState();
    const fake = makeFakeTelegram();
    const infoRes = await sendUpdate(state, fake.tg, callbackUpdate(USER_A_TG, USER_A_NAME, 'payinfo:101'));
    expect(infoRes.status).toBe(200);
    expect(fake.answered).toContain('اطلاعات پرداخت ارسال شد 💳');
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].chatId).toBe(USER_A_TG);
    expect(fake.sent[0].options?.parse_mode).toBe('HTML');
    expect(fake.sent[0].text).toContain('<code>محرمانه &lt;6037&gt; &amp; شبا</code>');

    const paidFake = makeFakeTelegram();
    const paidRes = await sendUpdate(
      state,
      paidFake.tg,
      callbackUpdate(USER_A_TG, USER_A_NAME, 'paid:101')
    );
    expect(paidRes.status).toBe(200);
    expect(paidFake.answered).toContain('پرداخت ثبت شد ✅');
    expect(typeof state.installments[0].paid_at).toBe('string');
    expect(state.installments[0].snoozed_until).toBeNull();
  });

  it('supports snooze:<id> for the owner and rejects malformed ids', async () => {
    const state = ownershipState();
    const fake = makeFakeTelegram();
    const res = await sendUpdate(
      state,
      fake.tg,
      callbackUpdate(USER_A_TG, USER_A_NAME, 'snooze:101:extra')
    );
    expect(res.status).toBe(200);
    expect(fake.answered.some((text) => text.includes('فردا'))).toBe(true);
    expect(typeof state.installments[0].snoozed_until).toBe('string');

    const badFake = makeFakeTelegram();
    const bad = await sendUpdate(state, badFake.tg, callbackUpdate(USER_A_TG, USER_A_NAME, 'payinfo:abc'));
    expect(bad.status).toBe(200);
    expect(badFake.answered).toContain('شناسه نامعتبر است.');
    expect(badFake.sent).toHaveLength(0);
  });
});
