/**
 * Telegram Bot webhook handler: commands (/start, /month, /next, /link),
 * inline callbacks (paid:, snooze:, qadd:, qcancel) and natural-language quick add.
 */
import type { Context } from 'hono';
import {
  addDaysIso,
  formatJalaliDate,
  generateInProgressInstallments,
  getJalaliMonthKey,
  getJalaliMonthName,
  getTehranNow,
  gregorianToJalali,
} from '../shared/jalali';
import { formatToman, PROVIDER_TEMPLATES, toPersianDigits } from '../shared/persian';
import type { AppEnv, DbRow } from '../shared/types';
import { getInstallmentsForUser, upsertTelegramUser } from './db';
import { parseQuickAddMessage, pickCompletionCongrats } from './messages';
import { createTelegramClient, type TelegramClient, type TelegramUserLike } from './telegram-api';

export function getDisplayName(from?: TelegramUserLike): string {
  if (!from) return 'کاربر قسطم';
  return [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || from.username || 'کاربر قسطم';
}

interface TelegramMessage {
  chat: { id: number };
  from?: TelegramUserLike;
  text?: string;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUserLike;
  data?: string;
  message?: { chat: { id: number }; message_id: number };
}

interface TelegramUpdate {
  callback_query?: TelegramCallbackQuery;
  message?: TelegramMessage;
}

export async function handleTelegramWebhook(
  c: Context<AppEnv>,
  tgOverride?: TelegramClient
): Promise<Response> {
  const expectedSecret = c.env.WEBHOOK_SECRET;
  const providedSecret = c.req.header('X-Telegram-Bot-Api-Secret-Token');
  if (!expectedSecret || providedSecret !== expectedSecret) {
    return c.json({ error: 'Forbidden' }, 403);
  }
  const update = (await c.req.json().catch(() => null)) as TelegramUpdate | null;
  if (!update) {
    return c.json({ ok: true });
  }
  const tg = tgOverride ?? createTelegramClient(c.env.BOT_TOKEN, fetch, c.env.DEV_MOCK_TELEGRAM === 'true');
  const appUrl = (c.env.APP_URL || new URL(c.req.url).origin).replace(/\/$/, '');
  const tehran = getTehranNow();

  if (update.callback_query) {
    const cq = update.callback_query;
    const user2 = await upsertTelegramUser(c.env.DB, {
      telegramId: cq.from.id,
      chatId: cq.message?.chat.id ?? cq.from.id,
      name: getDisplayName(cq.from),
    });
    const data = cq.data ?? '';

    if (data.startsWith('paid:')) {
      const instId = Number(data.slice('paid:'.length));
      if (!Number.isInteger(instId)) {
        await tg.answerCallbackQuery(cq.id, 'شناسه نامعتبر است.');
        return c.json({ ok: true });
      }
      const row = (await c.env.DB.prepare(
        `SELECT i.id, i.plan_id, i.amount, i.paid_at, p.title AS plan_title
         FROM installments i
         INNER JOIN plans p ON p.id = i.plan_id
         WHERE i.id = ? AND p.user_id = ?`
      )
        .bind(instId, user2.id)
        .first()) as { plan_id: number; amount: number; plan_title: string; paid_at: string | null } | null;
      if (!row) {
        await tg.answerCallbackQuery(cq.id, 'قسط پیدا نشد.');
        return c.json({ ok: true });
      }
      const nowIso = new Date().toISOString();
      await c.env.DB.prepare(
        'UPDATE installments SET paid_at = COALESCE(paid_at, ?), snoozed_until = NULL WHERE id = ?'
      )
        .bind(nowIso, instId)
        .run();
      await tg.answerCallbackQuery(cq.id, 'پرداخت ثبت شد ✅');
      if (cq.message) {
        await tg.editMessageText(
          cq.message.chat.id,
          cq.message.message_id,
          `✅ قسط «${row.plan_title}» (${formatToman(row.amount)}) پرداخت شد.`
        );
      }
      const remaining = (await c.env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM installments WHERE plan_id = ? AND paid_at IS NULL'
      )
        .bind(row.plan_id)
        .first()) as { cnt: number } | null;
      if (remaining && Number(remaining.cnt) === 0) {
        await tg.sendMessage(user2.chat_id, pickCompletionCongrats(row.plan_title));
      }
      return c.json({ ok: true });
    }

    if (data.startsWith('snooze:')) {
      const instId = Number(data.slice('snooze:'.length));
      if (!Number.isInteger(instId)) {
        await tg.answerCallbackQuery(cq.id, 'شناسه نامعتبر است.');
        return c.json({ ok: true });
      }
      const row = (await c.env.DB.prepare(
        `SELECT i.id, p.title AS plan_title
         FROM installments i
         INNER JOIN plans p ON p.id = i.plan_id
         WHERE i.id = ? AND p.user_id = ?`
      )
        .bind(instId, user2.id)
        .first()) as { plan_title: string } | null;
      if (!row) {
        await tg.answerCallbackQuery(cq.id, 'قسط پیدا نشد.');
        return c.json({ ok: true });
      }
      const tomorrowIso = addDaysIso(tehran.isoDate, 1);
      await c.env.DB.prepare('UPDATE installments SET snoozed_until = ? WHERE id = ?').bind(tomorrowIso, instId).run();
      await tg.answerCallbackQuery(cq.id, 'باشه، فردا دوباره یادآوری می‌کنم ⏰');
      if (cq.message) {
        await tg.editMessageText(
          cq.message.chat.id,
          cq.message.message_id,
          `⏰ یادآوری «${row.plan_title}» به فردا (${formatJalaliDate(tomorrowIso, 'long')}) منتقل شد.`
        );
      }
      return c.json({ ok: true });
    }

    if (data.startsWith('qadd:')) {
      try {
        const raw2 = decodeURIComponent(data.slice('qadd:'.length));
        const [provider, countStr, paidStr, amountStr, nextDueDate, ...titleParts] = raw2.split('|');
        const title = titleParts.join('|') || 'قسط جدید';
        const count = Number(countStr);
        const paidCount = Number(paidStr);
        const amount = Number(amountStr);
        if (
          !Number.isInteger(count) ||
          count < 1 ||
          !Number.isInteger(paidCount) ||
          paidCount < 0 ||
          paidCount >= count ||
          !Number.isInteger(amount) ||
          amount <= 0
        ) {
          throw new Error('Invalid quickadd');
        }
        const generated = generateInProgressInstallments({
          nextDueIso: nextDueDate,
          totalCount: count,
          paidCount,
          intervalMonths: 1,
        });
        const planRes = await c.env.DB.prepare(
          `INSERT INTO plans (user_id, title, provider, installment_count, first_due_date, interval_months, default_amount, note)
           VALUES (?, ?, ?, ?, ?, 1, ?, '')`
        )
          .bind(user2.id, title, provider, count, generated.firstDueDate, amount)
          .run();
        const planId = Number(planRes.meta.last_row_id);
        const stmts = generated.all.map((slot) =>
          c.env.DB.prepare('INSERT INTO installments (plan_id, due_date, amount, paid_at) VALUES (?, ?, ?, ?)').bind(
            planId,
            slot.due_date,
            amount,
            slot.paid_at
          )
        );
        if (stmts.length > 0) {
          await c.env.DB.batch(stmts);
        }
        await tg.answerCallbackQuery(cq.id, 'ثبت شد ✅');
        if (cq.message) {
          await tg.editMessageText(
            cq.message.chat.id,
            cq.message.message_id,
            `✅ پلن «${title}» (${toPersianDigits(count)} قسط ${formatToman(amount)}${
              paidCount > 0 ? `، ${toPersianDigits(paidCount)} تا پرداخت‌شده` : ''
            }) با موفقیت ثبت شد!`
          );
        }
      } catch {
        await tg.answerCallbackQuery(cq.id, 'خطا در ثبت سریع.');
      }
      return c.json({ ok: true });
    }

    if (data === 'qcancel') {
      await tg.answerCallbackQuery(cq.id, 'لغو شد.');
      if (cq.message) {
        await tg.editMessageText(cq.message.chat.id, cq.message.message_id, 'ثبت سریع لغو شد.');
      }
      return c.json({ ok: true });
    }

    await tg.answerCallbackQuery(cq.id);
    return c.json({ ok: true });
  }

  const msg = update.message;
  if (!msg || !msg.from || !msg.text) {
    return c.json({ ok: true });
  }
  const user = await upsertTelegramUser(c.env.DB, {
    telegramId: msg.from.id,
    chatId: msg.chat.id,
    name: getDisplayName(msg.from),
  });
  const text = msg.text.trim();
  const cmd = text.split(/\s+/)[0].toLowerCase();

  if (cmd === '/start') {
    await tg.sendMessage(
      msg.chat.id,
      `سلام ${user.name}! 👋
به «قسطم» خوش اومدی. اینجا همه‌چیز با تقویم شمسی و بدون پیچیدگی مدیریت می‌شه.

دستورهای کاربردی:
/month — جمع و لیست قسط‌های این ماه
/next — ۳ قسط بعدی
/link — لینک ورود به نسخه PWA بیرون تلگرام

یا یه پیام ساده بفرست مثل: «گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر»`,
      {
        inline_keyboard: [[{ text: '📱 باز کردن قسطم', web_app: { url: appUrl } }]],
      }
    );
    return c.json({ ok: true });
  }

  if (cmd === '/month') {
    const all = await getInstallmentsForUser(c.env.DB, user.id);
    const jToday = gregorianToJalali(tehran.isoDate);
    const currentKey = getJalaliMonthKey(jToday.jy, jToday.jm);
    const monthName = `${getJalaliMonthName(jToday.jm)} ${toPersianDigits(jToday.jy)}`;
    const thisMonth = all.filter((i) => {
      if (i.archived) return false;
      const j = gregorianToJalali(i.due_date);
      return getJalaliMonthKey(j.jy, j.jm) === currentKey;
    });
    if (thisMonth.length === 0) {
      await tg.sendMessage(msg.chat.id, `🎉 توی ${monthName} هیچ قسطی نداری!`);
      return c.json({ ok: true });
    }
    const total = thisMonth.reduce((s, i) => s + i.amount, 0);
    const remaining = thisMonth.filter((i) => !i.paid_at).reduce((s, i) => s + i.amount, 0);
    const lines = thisMonth.map((i) => {
      const status = i.paid_at ? '✅' : '⏳';
      return `${status} ${i.plan_title}: ${formatToman(i.amount)} (${formatJalaliDate(i.due_date, 'short')})`;
    });
    await tg.sendMessage(
      msg.chat.id,
      `📊 قسط‌های ${monthName}:

${lines.join('\n')}

جمع ماه: ${formatToman(total)}
باقیمانده: ${formatToman(remaining)}`
    );
    return c.json({ ok: true });
  }

  if (cmd === '/next') {
    const all = await getInstallmentsForUser(c.env.DB, user.id);
    const next3 = all.filter((i) => !i.archived && !i.paid_at).slice(0, 3);
    if (next3.length === 0) {
      await tg.sendMessage(msg.chat.id, '🎉 هیچ قسط پرداخت‌نشده‌ای نداری!');
      return c.json({ ok: true });
    }
    const lines = next3.map(
      (i, idx) => `${toPersianDigits(idx + 1)}. ${i.plan_title} — ${formatToman(i.amount)}
   سررسید: ${formatJalaliDate(i.due_date, 'long')}`
    );
    await tg.sendMessage(
      msg.chat.id,
      `⏭ ۳ قسط بعدی:

${lines.join('\n\n')}`
    );
    return c.json({ ok: true });
  }

  if (cmd === '/link') {
    const loginUrl = `${appUrl}/u/${user.login_token}`;
    await tg.sendMessage(
      msg.chat.id,
      `🔐 لینک ورود دائمی به قسطم (برای مرورگر و نصب روی گوشی/ویندوز):
${loginUrl}

⚠️ این لینک مثل رمز عبور شماست؛ هر کس داشته باشد به قسط‌هایتان دسترسی دارد، پس آن را به کسی ندهید. هر زمان بخواهید می‌توانید از بخش تنظیمات لینک قبلی را باطل کنید.`,
      undefined,
      { link_preview_options: { is_disabled: true } }
    );
    return c.json({ ok: true });
  }

  const parsed = parseQuickAddMessage(text, tehran.isoDate);
  if (parsed) {
    const providerLabel = PROVIDER_TEMPLATES[parsed.provider].label;
    const encoded = encodeURIComponent(
      `${parsed.provider}|${parsed.count}|${parsed.paidCount}|${parsed.amount}|${parsed.nextDueDate}|${parsed.title.slice(0, 20)}`
    );
    const safeData =
      encoded.length <= 59
        ? `qadd:${encoded}`
        : `qadd:${encodeURIComponent(
            `${parsed.provider}|${parsed.count}|${parsed.paidCount}|${parsed.amount}|${parsed.nextDueDate}|قسط`
          )}`;
    const paidLine =
      parsed.paidCount > 0
        ? `
پرداخت‌شده قبلی: ${toPersianDigits(parsed.paidCount)} قسط (${toPersianDigits(parsed.count - parsed.paidCount)} قسط مانده)`
        : '';
    await tg.sendMessage(
      msg.chat.id,
      `✨ پیش‌نمایش ثبت سریع:

عنوان: ${parsed.title}
نوع: ${providerLabel}
تعداد کل: ${toPersianDigits(parsed.count)} قسط${paidLine}
مبلغ هر قسط: ${formatToman(parsed.amount)}
${parsed.paidCount > 0 ? 'قسط بعدی' : 'اولین سررسید'}: ${formatJalaliDate(parsed.nextDueDate, 'long')}

تایید می‌کنی؟`,
      {
        inline_keyboard: [
          [
            { text: '✅ تایید و ثبت', callback_data: safeData },
            { text: '❌ ولش کن', callback_data: 'qcancel' },
          ],
        ],
      }
    );
    return c.json({ ok: true });
  }

  await tg.sendMessage(
    msg.chat.id,
    'متوجه نشدم 😅 می‌تونی از دستورهای /month، /next، /link استفاده کنی یا مثل این بنویسی:\n«گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر»'
  );
  return c.json({ ok: true });
}
