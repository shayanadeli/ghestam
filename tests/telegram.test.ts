import { afterEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { addDaysIso, addJalaliMonths, getTehranNow } from '../src/shared/jalali';
import { formatToman } from '../src/shared/persian';
import type { AppEnv } from '../src/shared/types';
import {
  handleTelegramWebhook,
  PAY_LIST_LIMIT,
  prioritizePayInstallments,
} from '../src/worker/telegram';
import {
  downloadFile,
  getFile,
  type InlineKeyboardMarkup,
  type SendMessageOptions,
  type TelegramClient,
} from '../src/worker/telegram-api';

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
  plan_shares?: Row[];
}

function joinedRow(inst: Row, plan: Row): Row {
  return {
    id: inst.id,
    plan_id: inst.plan_id,
    due_date: inst.due_date,
    amount: inst.amount,
    paid_at: inst.paid_at ?? null,
    snoozed_until: inst.snoozed_until ?? null,
    receipt_note: inst.receipt_note ?? '',
    receipt_file_id: inst.receipt_file_id ?? null,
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
      if (normalized === 'SELECT * FROM plans WHERE id = ?') {
        const plan = this.state.plans.find((p) => Number(p.id) === Number(params[0]));
        return plan ? [{ ...plan }] : [];
      }
      if (normalized === 'SELECT * FROM plan_shares WHERE plan_id = ? AND member_user_id = ?') {
        const share = (this.state.plan_shares ?? []).find(
          (s) =>
            Number(s.plan_id) === Number(params[0]) &&
            s.member_user_id !== null &&
            s.member_user_id !== undefined &&
            Number(s.member_user_id) === Number(params[1])
        );
        return share ? [{ ...share }] : [];
      }
      if (
        normalized.includes('FROM installments i') &&
        normalized.includes('INNER JOIN plans p ON p.id = i.plan_id') &&
        normalized.includes("ps.role = 'editor'")
      ) {
        const userId = Number(params[0]);
        const shares = this.state.plan_shares ?? [];
        return this.state.installments
          .flatMap((inst) => {
            const plan = this.state.plans.find((p) => Number(p.id) === Number(inst.plan_id));
            if (!plan || Number(plan.archived ?? 0) !== 0) return [];
            const owned = Number(plan.user_id) === userId;
            const editor = shares.some(
              (s) =>
                Number(s.plan_id) === Number(plan.id) &&
                s.member_user_id !== null &&
                s.member_user_id !== undefined &&
                Number(s.member_user_id) === userId &&
                s.role === 'editor'
            );
            if (!owned && !editor) return [];
            return [joinedRow(inst, plan)];
          })
          .sort(
            (a, b) => String(a.due_date).localeCompare(String(b.due_date)) || Number(a.id) - Number(b.id)
          );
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
        normalized.includes('INNER JOIN plans p ON p.id = i.plan_id') &&
        normalized.endsWith('WHERE i.id = ?')
      ) {
        const instId = Number(params[0]);
        const inst = this.state.installments.find((i) => Number(i.id) === instId);
        if (!inst) return [];
        const plan = this.state.plans.find((p) => Number(p.id) === Number(inst.plan_id));
        if (!plan) return [];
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
      if (normalized === 'UPDATE installments SET receipt_file_id = ? WHERE id = ?') {
        const inst = this.state.installments.find((i) => Number(i.id) === Number(params[1]));
        if (!inst) return 0;
        inst.receipt_file_id = params[0];
        return 1;
      }
      if (normalized === 'UPDATE installments SET receipt_file_id = ?, receipt_note = ? WHERE id = ?') {
        const inst = this.state.installments.find((i) => Number(i.id) === Number(params[2]));
        if (!inst) return 0;
        inst.receipt_file_id = params[0];
        inst.receipt_note = params[1];
        return 1;
      }
      if (normalized.startsWith('INSERT INTO plans')) {
        const nextId = this.state.plans.reduce((max, p) => Math.max(max, Number(p.id)), 0) + 1;
        const hasV2Columns =
          normalized.includes('plan_type') &&
          normalized.includes('sayadi_id') &&
          normalized.includes('recipient_name');
        if (hasV2Columns) {
          this.state.plans.push({
            id: nextId,
            user_id: params[0],
            title: params[1],
            provider: params[2],
            plan_type: params[3],
            sayadi_id: params[4],
            recipient_name: params[5],
            payment_info: '',
            installment_count: params[6],
            first_due_date: params[7],
            interval_months: params[8],
            default_amount: params[9],
            note: '',
            archived: 0,
            created_at: '2026-12-22 08:00:00',
          });
        } else {
          this.state.plans.push({
            id: nextId,
            user_id: params[0],
            title: params[1],
            provider: params[2],
            plan_type: 'installment',
            sayadi_id: '',
            recipient_name: '',
            payment_info: '',
            installment_count: params[3],
            first_due_date: params[4],
            interval_months: 1,
            default_amount: params[5],
            note: '',
            archived: 0,
            created_at: '2026-12-22 08:00:00',
          });
        }
        lastInsertId = nextId;
        return 1;
      }
      if (
        normalized ===
        'INSERT INTO installments (plan_id, due_date, amount, paid_at) VALUES (?, ?, ?, ?)'
      ) {
        const nextId =
          this.state.installments.reduce((max, i) => Math.max(max, Number(i.id)), 0) + 1;
        this.state.installments.push({
          id: nextId,
          plan_id: params[0],
          due_date: params[1],
          amount: params[2],
          paid_at: params[3] ?? null,
          snoozed_until: null,
          receipt_note: '',
          receipt_file_id: null,
        });
        return 1;
      }
      throw new Error(`Unhandled fake D1 mutation: ${normalized}`);
    };

    let lastInsertId = 0;
    const statement = {
      bind: (...next: unknown[]) => {
        params = next;
        return statement;
      },
      all: async () => ({ results: queryAll() }),
      first: async () => queryAll()[0] ?? null,
      run: async () => {
        const changes = runMutation();
        return { meta: { changes, last_row_id: lastInsertId } };
      },
    };
    return statement;
  }

  async batch(statements: Array<{ run: () => Promise<unknown> }>) {
    const results = [];
    for (const stmt of statements) {
      results.push(await stmt.run());
    }
    return results;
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

async function sendUpdate(
  state: TgState,
  tg: TelegramClient,
  update: unknown,
  extraEnv: Record<string, unknown> = {}
) {
  const app = new Hono<AppEnv>();
  app.post('/telegram/webhook', (c) => handleTelegramWebhook(c, tg));
  const env = {
    DB: new FakeTelegramD1(state) as unknown as D1Database,
    WEBHOOK_SECRET: SECRET,
    DEV_MOCK_TELEGRAM: 'true',
    ...extraEnv,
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

function voiceUpdate(
  telegramId: number,
  name: string,
  voice: { file_id: string; duration?: number; file_size?: number }
) {
  return {
    message: {
      chat: { id: telegramId },
      from: { id: telegramId, first_name: name },
      voice,
    },
  };
}

function callbackUpdate(
  telegramId: number,
  name: string,
  data: string,
  messageId = 42,
  replyToMessage?: unknown
) {
  return {
    callback_query: {
      id: `cb-${data}-${telegramId}`,
      from: { id: telegramId, first_name: name },
      data,
      message: {
        chat: { id: telegramId },
        message_id: messageId,
        ...(replyToMessage ? { reply_to_message: replyToMessage } : {}),
      },
    },
  };
}

function photoUpdate(
  telegramId: number,
  name: string,
  photo: Array<{ file_id: string; width?: number; height?: number; file_size?: number }>,
  caption?: string,
  messageId = 77
) {
  return {
    message: {
      message_id: messageId,
      chat: { id: telegramId },
      from: { id: telegramId, first_name: name },
      photo,
      ...(caption !== undefined ? { caption } : {}),
    },
  };
}

function photoReplyMessage(
  telegramId: number,
  photo: Array<{ file_id: string; width?: number; height?: number; file_size?: number }>,
  caption?: string
) {
  return {
    message_id: 77,
    chat: { id: telegramId },
    from: { id: telegramId, first_name: 'کاربر' },
    photo,
    ...(caption !== undefined ? { caption } : {}),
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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Telegram voice quick-add', () => {
  const BOT_TOKEN = '123456:TEST-SECRET-BOT-TOKEN';

  function mockedTelegramFetch(options?: { downloadBytes?: Uint8Array }) {
    const downloadBytes = options?.downloadBytes ?? new Uint8Array([1, 2, 3, 4]);
    return vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/getFile')) {
        return new Response(
          JSON.stringify({
            ok: true,
            result: {
              file_id: 'voice-file-1',
              file_unique_id: 'uniq-1',
              file_size: downloadBytes.length,
              file_path: 'voice/file_1.oga',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/file/bot') && url.endsWith('/voice/file_1.oga')) {
        return new Response(downloadBytes, {
          status: 200,
          headers: { 'content-length': String(downloadBytes.length) },
        });
      }
      return new Response('not found', { status: 404 });
    });
  }

  it('rejects voice longer than 60s or larger than 2 MB without downloading or calling AI', async () => {
    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [],
      installments: [],
    };
    const fetchSpy = vi.fn(async () => new Response('should not download', { status: 500 }));
    vi.stubGlobal('fetch', fetchSpy);
    const aiRun = vi.fn();

    const longFake = makeFakeTelegram();
    const longRes = await sendUpdate(
      state,
      longFake.tg,
      voiceUpdate(USER_A_TG, USER_A_NAME, { file_id: 'v1', duration: 61, file_size: 1000 }),
      { BOT_TOKEN, AI: { run: aiRun } }
    );
    expect(longRes.status).toBe(200);
    expect(longFake.sent).toHaveLength(1);
    expect(longFake.sent[0].text).toContain('۶۰');
    expect(longFake.sent[0].text).toContain('متنی');

    const bigFake = makeFakeTelegram();
    const bigRes = await sendUpdate(
      state,
      bigFake.tg,
      voiceUpdate(USER_A_TG, USER_A_NAME, {
        file_id: 'v2',
        duration: 10,
        file_size: 2 * 1024 * 1024 + 1,
      }),
      { BOT_TOKEN, AI: { run: aiRun } }
    );
    expect(bigRes.status).toBe(200);
    expect(bigFake.sent).toHaveLength(1);
    expect(bigFake.sent[0].text).toContain('۲ مگابایت');

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(aiRun).not.toHaveBeenCalled();
    expect(state.plans).toHaveLength(0);
    expect(state.installments).toHaveLength(0);
  });

  it('transcribes voice, shows a preview and writes nothing to D1 until confirmation', async () => {
    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [],
      installments: [],
    };
    vi.stubGlobal('fetch', mockedTelegramFetch());
    const aiRun = vi.fn(async (model: string) => {
      if (model.includes('whisper')) {
        return { text: 'دیجی‌پی ۴ قسط ماهی ۲ میلیون تومان' };
      }
      return null;
    });

    const fake = makeFakeTelegram();
    const res = await sendUpdate(
      state,
      fake.tg,
      voiceUpdate(USER_A_TG, USER_A_NAME, { file_id: 'voice-file-1', duration: 8, file_size: 1024 }),
      { BOT_TOKEN, AI: { run: aiRun } }
    );
    expect(res.status).toBe(200);
    expect(aiRun).toHaveBeenCalled();
    expect(fake.sent).toHaveLength(1);

    const preview = fake.sent[0];
    expect(preview.chatId).toBe(USER_A_TG);
    expect(preview.text).toContain('متن ویس');
    expect(preview.text).toContain('دیجی‌پی ۴ قسط ماهی ۲ میلیون تومان');
    expect(preview.text).toContain(formatToman(2_000_000));
    expect(preview.text).toContain('۴ قسط');
    expect(preview.text).toContain('دیجی‌پی');

    const buttons = preview.replyMarkup?.inline_keyboard?.[0] ?? [];
    expect(buttons).toHaveLength(2);
    const confirmData = buttons[0].callback_data ?? '';
    expect(confirmData.startsWith('qadd:')).toBe(true);
    expect(Buffer.byteLength(confirmData, 'utf8')).toBeLessThanOrEqual(64);
    expect(buttons[1].callback_data).toBe('qcancel');

    // Nothing persisted until the user confirms.
    expect(state.plans).toHaveLength(0);
    expect(state.installments).toHaveLength(0);

    const confirmFake = makeFakeTelegram();
    const confirmRes = await sendUpdate(
      state,
      confirmFake.tg,
      callbackUpdate(USER_A_TG, USER_A_NAME, confirmData)
    );
    expect(confirmRes.status).toBe(200);
    expect(confirmFake.answered).toContain('ثبت شد ✅');
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0]).toMatchObject({
      user_id: 1,
      provider: 'digipay',
      plan_type: 'installment',
      installment_count: 4,
      default_amount: 2_000_000,
      interval_months: 1,
    });
    expect(state.installments).toHaveLength(4);
    expect(state.installments.every((i) => Number(i.amount) === 2_000_000)).toBe(true);
  });

  it('replies with a friendly Persian error when transcription fails', async () => {
    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [],
      installments: [],
    };
    vi.stubGlobal('fetch', mockedTelegramFetch());
    const aiRun = vi.fn(async () => ({}));
    const fake = makeFakeTelegram();
    const res = await sendUpdate(
      state,
      fake.tg,
      voiceUpdate(USER_A_TG, USER_A_NAME, { file_id: 'voice-file-1', duration: 5, file_size: 512 }),
      { BOT_TOKEN, AI: { run: aiRun } }
    );
    expect(res.status).toBe(200);
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].text).toContain('متنی');
    expect(state.plans).toHaveLength(0);
  });

  it('never leaks the bot token when Telegram file download fails', async () => {
    const secret = 'ULTRA-SECRET-BOT-TOKEN';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error(`https://api.telegram.org/file/bot${secret}/voice/x.oga`);
      })
    );
    await expect(downloadFile(secret, 'voice/x.oga')).rejects.toThrow('Telegram file download failed');
    try {
      await downloadFile(secret, 'voice/x.oga');
    } catch (err) {
      expect(String(err)).not.toContain(secret);
      expect(String(err)).not.toContain('api.telegram.org');
    }
    expect(await getFile(secret, 'file-1')).toBeNull();

    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [],
      installments: [],
    };
    const aiRun = vi.fn();
    const fake = makeFakeTelegram();
    const res = await sendUpdate(
      state,
      fake.tg,
      voiceUpdate(USER_A_TG, USER_A_NAME, { file_id: 'voice-file-1', duration: 5, file_size: 512 }),
      { BOT_TOKEN: secret, AI: { run: aiRun } }
    );
    expect(res.status).toBe(200);
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].text).toContain('فایل صوتی');
    expect(fake.sent[0].text).not.toContain(secret);
    expect(JSON.stringify(fake.sent)).not.toContain(secret);
    expect(aiRun).not.toHaveBeenCalled();
    expect(state.plans).toHaveLength(0);
  });
});

describe('Telegram forwarded bank-SMS quick-add', () => {
  it('parses forwarded bank SMS with Rial-to-Toman conversion and shows confirm/cancel preview', async () => {
    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [],
      installments: [],
    };
    const fake = makeFakeTelegram();
    const res = await sendUpdate(
      state,
      fake.tg,
      messageUpdate(
        USER_A_TG,
        USER_A_NAME,
        'بانک ملت: مبلغ ۲۵۰,۰۰۰,۰۰۰ ریال بابت قسط وام ۱۲ ماهه از فردا'
      )
    );
    expect(res.status).toBe(200);
    expect(fake.sent).toHaveLength(1);
    const sent = fake.sent[0];
    expect(sent.text).toContain('پیش‌نمایش ثبت سریع');
    expect(sent.text).toContain(formatToman(25_000_000));
    expect(sent.text).not.toContain('ریال');
    const buttons = sent.replyMarkup?.inline_keyboard?.[0] ?? [];
    expect(buttons).toHaveLength(2);
    expect(buttons[0].callback_data?.startsWith('qadd:')).toBe(true);
    expect(Buffer.byteLength(buttons[0].callback_data ?? '', 'utf8')).toBeLessThanOrEqual(64);
    expect(buttons[1].callback_data).toBe('qcancel');

    // Preview only: no plan/installments written before confirmation.
    expect(state.plans).toHaveLength(0);
    expect(state.installments).toHaveLength(0);
  });

  it('compacts rich Sayadi check drafts under 64 bytes and persists check fields after confirmation', async () => {
    const today = getTehranNow().isoDate;
    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [],
      installments: [],
    };
    const fake = makeFakeTelegram();
    const res = await sendUpdate(
      state,
      fake.tg,
      messageUpdate(
        USER_A_TG,
        USER_A_NAME,
        'چک صیادی ۱۴۰۵/۱۰/۱۵ به مبلغ ۲۵۰,۰۰۰,۰۰۰ ریال شناسه صیادی ۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶ در وجه شرکت الف'
      )
    );
    expect(res.status).toBe(200);
    expect(fake.sent).toHaveLength(1);
    const sent = fake.sent[0];
    expect(sent.text).toContain(formatToman(25_000_000));
    expect(sent.text).toContain('1234567890123456');
    expect(sent.text).toContain('شرکت الف');
    const buttons = sent.replyMarkup?.inline_keyboard?.[0] ?? [];
    const confirmData = buttons[0].callback_data ?? '';
    expect(confirmData.startsWith('qadd:v2:')).toBe(true);
    expect(Buffer.byteLength(confirmData, 'utf8')).toBeLessThanOrEqual(64);
    expect(state.plans).toHaveLength(0);
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const confirmFake = makeFakeTelegram();
    await sendUpdate(state, confirmFake.tg, callbackUpdate(USER_A_TG, USER_A_NAME, confirmData));
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0]).toMatchObject({
      user_id: 1,
      plan_type: 'check',
      sayadi_id: '1234567890123456',
      recipient_name: 'شرکت الف',
      installment_count: 1,
      first_due_date: '2027-01-05',
      default_amount: 25_000_000,
    });
    expect(state.installments).toHaveLength(1);
  });

  it('keeps legacy qadd: callbacks working and rejects malformed qadd payloads with safe errors', async () => {
    const state: TgState = {
      users: [
        makeUser(1, USER_A_TG, USER_A_NAME),
        makeUser(2, USER_B_TG, USER_B_NAME),
      ],
      plans: [],
      installments: [],
    };
    const legacyData = `qadd:${encodeURIComponent('store|6|2|1000000|2026-12-22|گوشی')}`;
    const legacyFake = makeFakeTelegram();
    const legacyRes = await sendUpdate(
      state,
      legacyFake.tg,
      callbackUpdate(USER_A_TG, USER_A_NAME, legacyData)
    );
    expect(legacyRes.status).toBe(200);
    expect(legacyFake.answered).toContain('ثبت شد ✅');
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0]).toMatchObject({
      user_id: 1,
      title: 'گوشی',
      provider: 'store',
      plan_type: 'installment',
      installment_count: 6,
      default_amount: 1_000_000,
    });
    expect(state.installments).toHaveLength(6);
    expect(state.installments.filter((i) => i.paid_at !== null && i.paid_at !== undefined)).toHaveLength(2);

    const badFake = makeFakeTelegram();
    const badRes = await sendUpdate(
      state,
      badFake.tg,
      callbackUpdate(USER_B_TG, USER_B_NAME, 'qadd:v2:AAAA')
    );
    expect(badRes.status).toBe(200);
    expect(badFake.answered).toContain('خطا در ثبت سریع.');
    expect(state.plans).toHaveLength(1);
    expect(JSON.stringify(badFake)).not.toContain('TEST-SECRET');
  });
});

describe('Telegram photo receipt attachment', () => {
  const SMALL = { file_id: 'photo-small', width: 90, height: 90, file_size: 1000 };
  const LARGE = { file_id: 'photo-large', width: 1280, height: 960, file_size: 50_000 };

  it('attaches directly when caption references own/editable installment with #id (highest-resolution photo)', async () => {
    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [makePlan(10, 1, 'گوشی موبایل')],
      installments: [makeInst(101, 10, '2026-12-22')],
    };
    const fake = makeFakeTelegram();
    const res = await sendUpdate(
      state,
      fake.tg,
      photoUpdate(USER_A_TG, USER_A_NAME, [SMALL, LARGE], '#۱۰۱ کد پیگیری ۱۲۳')
    );
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ ok: true });
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0].text).toContain('پیوست');
    expect(state.installments[0].receipt_file_id).toBe('photo-large');
    expect(state.installments[0].receipt_note).toBe('#۱۰۱ کد پیگیری ۱۲۳');
  });

  it('rejects foreign and viewer #id targets with zero DB mutation (falls back to safe picker)', async () => {
    for (const shares of [
      [],
      [{ id: 1, plan_id: 10, member_user_id: 2, role: 'viewer', share_ratio: 0.5, member_label: 'viewer' }],
    ]) {
      const state: TgState = {
        users: [makeUser(1, USER_A_TG, USER_A_NAME), makeUser(2, USER_B_TG, USER_B_NAME)],
        plans: [makePlan(10, 1, 'پلن کاربر اول')],
        installments: [makeInst(101, 10, '2026-12-22')],
        plan_shares: shares,
      };
      const fake = makeFakeTelegram();
      const res = await sendUpdate(
        state,
        fake.tg,
        photoUpdate(USER_B_TG, USER_B_NAME, [SMALL, LARGE], '#101 تلاش غیرمجاز')
      );
      expect(res.status).toBe(200);
      expect(fake.sent).toHaveLength(1);
      expect(fake.sent[0].text).toContain('قسط قابل‌ویرایشی');
      expect(fake.sent[0].replyMarkup).toBeUndefined();
      expect(state.installments[0].receipt_file_id).toBeNull();
      expect(state.installments[0].receipt_note).toBe('');
    }
  });

  it('shows an inline picker replied to the photo and attaches only from verified reply_to_message.photo', async () => {
    const state: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME)],
      plans: [makePlan(10, 1, 'گوشی موبایل')],
      installments: [
        makeInst(101, 10, '2026-12-22'),
        makeInst(102, 10, '2026-11-22', { paid_at: '2026-12-01T10:00:00.000Z' }),
      ],
    };
    const fake = makeFakeTelegram();
    const res = await sendUpdate(
      state,
      fake.tg,
      photoUpdate(USER_A_TG, USER_A_NAME, [SMALL, LARGE], 'کد پیگیری ۴۵۶', 77)
    );
    expect(res.status).toBe(200);
    expect(fake.sent).toHaveLength(1);
    const picker = fake.sent[0];
    expect(picker.text).toContain('کدام قسط');
    expect(picker.options?.reply_to_message_id).toBe(77);
    const keyboard = picker.replyMarkup?.inline_keyboard ?? [];
    expect(keyboard).toHaveLength(2);
    expect(keyboard.map((row) => row[0].callback_data)).toEqual(['rcpt:101', 'rcpt:102']);
    // No mutation until the user picks an installment.
    expect(state.installments[0].receipt_file_id).toBeNull();
    expect(state.installments[1].receipt_file_id).toBeNull();

    const cbFake = makeFakeTelegram();
    const cbRes = await sendUpdate(
      state,
      cbFake.tg,
      callbackUpdate(
        USER_A_TG,
        USER_A_NAME,
        'rcpt:101',
        99,
        photoReplyMessage(USER_A_TG, [SMALL, LARGE], 'کد پیگیری ۴۵۶')
      )
    );
    expect(cbRes.status).toBe(200);
    expect(cbFake.answered.some((t) => t.includes('پیوست'))).toBe(true);
    expect(cbFake.edits).toHaveLength(1);
    expect(cbFake.edits[0].text).toContain('پیوست');
    expect(state.installments[0].receipt_file_id).toBe('photo-large');
    expect(state.installments[0].receipt_note).toBe('کد پیگیری ۴۵۶');
    expect(state.installments[1].receipt_file_id).toBeNull();

    // Missing reply photo: safe rejection, no arbitrary file_id accepted.
    const noPhotoFake = makeFakeTelegram();
    await sendUpdate(state, noPhotoFake.tg, callbackUpdate(USER_A_TG, USER_A_NAME, 'rcpt:102'));
    expect(noPhotoFake.answered.some((t) => t.includes('عکس رسید پیدا نشد'))).toBe(true);
    expect(state.installments[1].receipt_file_id).toBeNull();

    const noPhotoInReplyFake = makeFakeTelegram();
    await sendUpdate(
      state,
      noPhotoInReplyFake.tg,
      callbackUpdate(USER_A_TG, USER_A_NAME, 'rcpt:102', 99, {
        message_id: 77,
        chat: { id: USER_A_TG },
        caption: 'no photo',
      })
    );
    expect(noPhotoInReplyFake.answered.some((t) => t.includes('عکس رسید پیدا نشد'))).toBe(true);
    expect(state.installments[1].receipt_file_id).toBeNull();

    // Malformed callback payload cannot smuggle a file_id.
    const badFake = makeFakeTelegram();
    await sendUpdate(
      state,
      badFake.tg,
      callbackUpdate(
        USER_A_TG,
        USER_A_NAME,
        'rcpt:102:forged-file-id',
        99,
        photoReplyMessage(USER_A_TG, [LARGE], '')
      )
    );
    expect(badFake.answered).toContain('شناسه نامعتبر است.');
    expect(state.installments[1].receipt_file_id).toBeNull();
  });

  it('allows editor callbacks and rejects viewer/foreign callbacks with zero mutation', async () => {
    const editorState: TgState = {
      users: [makeUser(1, USER_A_TG, USER_A_NAME), makeUser(2, USER_B_TG, USER_B_NAME)],
      plans: [makePlan(10, 1, 'پلن اشتراکی ادیتور')],
      installments: [makeInst(101, 10, '2026-12-22')],
      plan_shares: [
        { id: 1, plan_id: 10, member_user_id: 2, role: 'editor', share_ratio: 0.5, member_label: 'editor' },
      ],
    };
    const pickerFake = makeFakeTelegram();
    await sendUpdate(
      editorState,
      pickerFake.tg,
      photoUpdate(USER_B_TG, USER_B_NAME, [SMALL, LARGE], 'رسید')
    );
    expect(pickerFake.sent[0].replyMarkup?.inline_keyboard[0][0].callback_data).toBe('rcpt:101');

    const editorFake = makeFakeTelegram();
    const editorRes = await sendUpdate(
      editorState,
      editorFake.tg,
      callbackUpdate(
        USER_B_TG,
        USER_B_NAME,
        'rcpt:101',
        88,
        photoReplyMessage(USER_B_TG, [SMALL, LARGE], '')
      )
    );
    expect(editorRes.status).toBe(200);
    expect(editorFake.answered.some((t) => t.includes('پیوست'))).toBe(true);
    expect(editorState.installments[0].receipt_file_id).toBe('photo-large');
    expect(editorState.installments[0].receipt_note).toBe('');

    for (const share of [
      { id: 2, plan_id: 10, member_user_id: 3, role: 'viewer', share_ratio: 0.5, member_label: 'viewer' },
      null,
    ]) {
      const state: TgState = {
        users: [
          makeUser(1, USER_A_TG, USER_A_NAME),
          makeUser(3, USER_B_TG, USER_B_NAME),
          makeUser(4, 3004, 'کاربر چهار'),
        ],
        plans: [makePlan(10, 1, 'پلن محافظت‌شده')],
        installments: [makeInst(101, 10, '2026-12-22')],
        plan_shares: share ? [share] : [],
      };
      const target = share ? USER_B_TG : 3004;
      const fake = makeFakeTelegram();
      const res = await sendUpdate(
        state,
        fake.tg,
        callbackUpdate(
          target,
          share ? USER_B_NAME : 'کاربر چهار',
          'rcpt:101',
          88,
          photoReplyMessage(target, [LARGE], 'دستکاری')
        )
      );
      expect(res.status).toBe(200);
      expect(fake.answered).toContain('قسط پیدا نشد.');
      expect(fake.edits).toHaveLength(0);
      expect(state.installments[0].receipt_file_id).toBeNull();
      expect(state.installments[0].receipt_note).toBe('');
    }
  });
});
