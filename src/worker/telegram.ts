/**
 * Telegram Bot webhook handler: commands (/start, /month, /next, /pay, /link),
 * inline callbacks (paid:, snooze:, payinfo:, qadd:, qcancel) and natural-language quick add.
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
import { formatToman, toEnglishDigits, toPersianDigits } from '../shared/persian';
import {
  parsePlanFromText,
  shouldEscalateToAI,
  validateExtractedDraft,
  type ExtractedPlanDraft,
} from '../shared/quick-parse';
import type { AppEnv, DbRow } from '../shared/types';
import {
  extractPlanWithAI,
  MAX_VOICE_BYTES,
  MAX_VOICE_DURATION_SECONDS,
  transcribeVoice,
} from './ai';
import { getInstallmentsForUser, upsertTelegramUser } from './db';
import { getEditableInstallmentsForUser, getInstallmentAccess } from './shares';
import {
  buildPayInfoMessage,
  buildPayListMessage,
  buildQuickAddPreviewMessage,
  buildReceiptAttachedMessage,
  buildReceiptButtonLabel,
  buildReceiptPickerMessage,
  decodeQuickAddCallbackData,
  encodeQuickAddCallbackData,
  parseQuickAddMessage,
  pickCompletionCongrats,
  QUICK_ADD_V2_PREFIX,
  RECEIPT_NO_PHOTO_MESSAGE,
  RECEIPT_NOT_EDITABLE_MESSAGE,
  sanitizeReceiptCaption,
  type PayInstallmentItem,
  type ReceiptPickerItem,
} from './messages';
import {
  createTelegramClient,
  downloadFile,
  getFile,
  type SendMessageOptions,
  type TelegramClient,
  type TelegramUserLike,
} from './telegram-api';

export const PAY_LIST_LIMIT = 8;
export const RECEIPT_PICKER_LIMIT = 6;

/** Orders unpaid installments by urgency: overdue first, then due in the current Jalali month, then upcoming. */
export function prioritizePayInstallments<T extends { id: number; dueDate: string }>(
  items: T[],
  todayIso: string
): T[] {
  const todayJ = gregorianToJalali(todayIso);
  const currentKey = getJalaliMonthKey(todayJ.jy, todayJ.jm);
  return items
    .map((item) => {
      let group = 2;
      if (item.dueDate < todayIso) {
        group = 0;
      } else {
        const j = gregorianToJalali(item.dueDate);
        if (getJalaliMonthKey(j.jy, j.jm) === currentKey) group = 1;
      }
      return { item, group };
    })
    .sort(
      (a, b) =>
        a.group - b.group || a.item.dueDate.localeCompare(b.item.dueDate) || a.item.id - b.item.id
    )
    .map((entry) => entry.item);
}

export function getDisplayName(from?: TelegramUserLike): string {
  if (!from) return 'کاربر قسطم';
  return [from.first_name, from.last_name].filter(Boolean).join(' ').trim() || from.username || 'کاربر قسطم';
}

interface TelegramMedia {
  file_id: string;
  duration?: number;
  file_size?: number;
  mime_type?: string;
  width?: number;
  height?: number;
}

interface TelegramMessage {
  chat: { id: number };
  from?: TelegramUserLike;
  text?: string;
  voice?: TelegramMedia;
  audio?: TelegramMedia;
  photo?: TelegramMedia[];
  caption?: string;
  message_id?: number;
}

interface TelegramCallbackQuery {
  id: string;
  from: TelegramUserLike;
  data?: string;
  message?: {
    chat: { id: number };
    message_id: number;
    reply_to_message?: TelegramMessage;
  };
}

/** Picks the highest-resolution Telegram photo size (strictly from the verified update). */
export function pickLargestPhoto<T extends TelegramMedia>(photos: T[] | undefined): T | null {
  if (!Array.isArray(photos) || photos.length === 0) return null;
  let best: T | null = null;
  let bestScore = -1;
  for (const photo of photos) {
    if (!photo || typeof photo.file_id !== 'string' || !photo.file_id.trim()) continue;
    const width = typeof photo.width === 'number' && photo.width > 0 ? photo.width : 0;
    const height = typeof photo.height === 'number' && photo.height > 0 ? photo.height : 0;
    const pixels = width * height;
    const score = pixels > 0 ? pixels : typeof photo.file_size === 'number' ? photo.file_size : 0;
    if (best === null || score >= bestScore) {
      best = photo;
      bestScore = score;
    }
  }
  return best;
}

/** Extracts an explicit `#<installment_id>` reference from a caption (Persian digits accepted). */
export function extractExplicitInstallmentId(caption: string): number | null {
  const normalized = toEnglishDigits(caption);
  const match = /#\s*(\d{1,12})/.exec(normalized);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function saveReceiptAttachment(
  db: D1Database,
  installmentId: number,
  fileId: string,
  caption: string
): Promise<boolean> {
  const safeFileId = fileId.trim().slice(0, 256);
  if (!safeFileId) return false;
  const note = sanitizeReceiptCaption(caption);
  if (note) {
    await db
      .prepare('UPDATE installments SET receipt_file_id = ?, receipt_note = ? WHERE id = ?')
      .bind(safeFileId, note, installmentId)
      .run();
  } else {
    await db
      .prepare('UPDATE installments SET receipt_file_id = ? WHERE id = ?')
      .bind(safeFileId, installmentId)
      .run();
  }
  return true;
}

async function handlePhotoMessage(
  c: Context<AppEnv>,
  tg: TelegramClient,
  user: { id: number; chat_id: number },
  msg: TelegramMessage,
  todayIso: string
): Promise<void> {
  const largest = pickLargestPhoto(msg.photo);
  if (!largest) return;
  const caption = sanitizeReceiptCaption(msg.caption);
  const explicitId = extractExplicitInstallmentId(caption);

  if (explicitId !== null) {
    const access = await getInstallmentAccess(c.env.DB, explicitId, user.id);
    if (access && (access.role === 'owner' || access.role === 'editor')) {
      const saved = await saveReceiptAttachment(c.env.DB, explicitId, largest.file_id, caption);
      if (saved) {
        await tg.sendMessage(
          msg.chat.id,
          buildReceiptAttachedMessage(access.installment.plan_title, Boolean(caption))
        );
        return;
      }
    }
    // Invalid / foreign / viewer-only target: fall through to the safe picker without mutating.
  }

  const editable = await getEditableInstallmentsForUser(c.env.DB, user.id);
  const unpaid = prioritizePayInstallments(
    editable
      .filter((inst) => !inst.paid_at)
      .map((inst) => ({ item: inst, id: inst.id, dueDate: inst.due_date })),
    todayIso
  ).map((entry) => entry.item);
  const paid = editable
    .filter((inst) => Boolean(inst.paid_at))
    .sort((a, b) => String(b.paid_at).localeCompare(String(a.paid_at)) || b.id - a.id);
  const items = [...unpaid, ...paid].slice(0, RECEIPT_PICKER_LIMIT);

  const replyOptions: SendMessageOptions = msg.message_id ? { reply_to_message_id: msg.message_id } : {};
  const pickerItems: ReceiptPickerItem[] = items.map((inst) => ({
    id: inst.id,
    title: inst.plan_title,
    amount: inst.amount,
    dueDate: inst.due_date,
    paidAt: inst.paid_at,
  }));
  const text = buildReceiptPickerMessage(pickerItems);
  if (items.length === 0) {
    await tg.sendMessage(msg.chat.id, text, undefined, replyOptions);
    return;
  }
  const keyboard = items.map((inst, idx) => [
    {
      text: buildReceiptButtonLabel(pickerItems[idx]),
      callback_data: `rcpt:${inst.id}`,
    },
  ]);
  await tg.sendMessage(msg.chat.id, text, { inline_keyboard: keyboard }, replyOptions);
}

interface TelegramUpdate {
  callback_query?: TelegramCallbackQuery;
  message?: TelegramMessage;
}

async function sendQuickAddPreview(
  tg: TelegramClient,
  chatId: number,
  draft: ExtractedPlanDraft,
  opts?: { transcript?: string; paidCount?: number }
): Promise<void> {
  const paidCount = opts?.paidCount ?? 0;
  const safePaid = Math.max(0, Math.min(paidCount, draft.installment_count - 1));
  const isSimpleInstallment =
    draft.plan_type === 'installment' &&
    draft.interval_months === 1 &&
    !draft.sayadi_id &&
    !draft.recipient_name;

  let callbackData: string | null = null;
  if (isSimpleInstallment) {
    const encoded = encodeURIComponent(
      `${draft.provider}|${draft.installment_count}|${safePaid}|${draft.amount}|${draft.first_due_date}|${draft.title.slice(0, 20)}`
    );
    const legacy =
      encoded.length <= 59
        ? `qadd:${encoded}`
        : `qadd:${encodeURIComponent(
            `${draft.provider}|${draft.installment_count}|${safePaid}|${draft.amount}|${draft.first_due_date}|قسط`
          )}`;
    if (legacy.length <= 64) callbackData = legacy;
  }
  if (!callbackData) callbackData = encodeQuickAddCallbackData(draft, paidCount);
  if (!callbackData) {
    callbackData = encodeQuickAddCallbackData(
      { ...draft, title: 'قسط', sayadi_id: undefined, recipient_name: undefined },
      paidCount
    );
  }
  if (!callbackData) {
    await tg.sendMessage(chatId, 'متأسفانه ساخت پیش‌نمایش ناموفق بود. لطفاً دوباره تلاش کن.');
    return;
  }
  const preview = buildQuickAddPreviewMessage({
    draft,
    transcript: opts?.transcript,
    paidCount,
  });
  await tg.sendMessage(chatId, preview, {
    inline_keyboard: [
      [
        { text: '✅ تایید و ثبت', callback_data: callbackData },
        { text: '❌ لغو', callback_data: 'qcancel' },
      ],
    ],
  });
}

async function handleVoiceMessage(
  c: Context<AppEnv>,
  tg: TelegramClient,
  chatId: number,
  media: TelegramMedia,
  todayIso: string
): Promise<void> {
  const duration = typeof media.duration === 'number' ? media.duration : 0;
  const declaredSize = typeof media.file_size === 'number' ? media.file_size : 0;

  if (duration > MAX_VOICE_DURATION_SECONDS) {
    await tg.sendMessage(
      chatId,
      `🎙️ ویس خیلی طولانیه! حداکثر ${toPersianDigits(MAX_VOICE_DURATION_SECONDS)} ثانیه مجازه؛ لطفاً کوتاه‌ترش کن یا پیام متنی بنویس.`
    );
    return;
  }
  if (declaredSize > MAX_VOICE_BYTES) {
    await tg.sendMessage(
      chatId,
      '🎙️ حجم فایل صوتی بیشتر از ۲ مگابایته! لطفاً یه ویس کوتاه‌تر بفرست یا پیام متنی بنویس.'
    );
    return;
  }

  const fileInfo = await getFile(c.env.BOT_TOKEN, media.file_id);
  if (!fileInfo || !fileInfo.file_path) {
    await tg.sendMessage(
      chatId,
      'متأسفانه نتونستم فایل صوتی رو دریافت کنم. لطفاً دوباره تلاش کن یا پیام متنی بفرست.'
    );
    return;
  }
  if (typeof fileInfo.file_size === 'number' && fileInfo.file_size > MAX_VOICE_BYTES) {
    await tg.sendMessage(
      chatId,
      '🎙️ حجم فایل صوتی بیشتر از ۲ مگابایته! لطفاً یه ویس کوتاه‌تر بفرست یا پیام متنی بنویس.'
    );
    return;
  }

  let audioBytes: Uint8Array;
  try {
    audioBytes = await downloadFile(c.env.BOT_TOKEN, fileInfo.file_path, MAX_VOICE_BYTES);
  } catch (err) {
    const tooLarge = err instanceof Error && err.message === 'Telegram file too large';
    await tg.sendMessage(
      chatId,
      tooLarge
        ? '🎙️ حجم فایل صوتی بیشتر از ۲ مگابایته! لطفاً یه ویس کوتاه‌تر بفرست یا پیام متنی بنویس.'
        : 'متأسفانه نتونستم فایل صوتی رو دریافت کنم. لطفاً دوباره تلاش کن یا پیام متنی بفرست.'
    );
    return;
  }

  const transcript = await transcribeVoice(c.env.AI, audioBytes);
  if (!transcript) {
    await tg.sendMessage(
      chatId,
      '🎙️ نتونستم متن ویس رو تشخیص بدم. لطفاً واضح‌تر ویس بفرست یا پیام متنی بنویس.'
    );
    return;
  }

  const draft = await extractPlanWithAI(c.env.AI, transcript, todayIso);
  if (!draft) {
    await tg.sendMessage(
      chatId,
      `🎙️ متن ویس: ${transcript.slice(0, 300)}\n\nنتونستم اطلاعات قسط رو ازش دربیارم. لطفاً با ذکر مبلغ و تعداد اقساط به‌صورت متنی بنویس.`
    );
    return;
  }

  await sendQuickAddPreview(tg, chatId, draft, { transcript });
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

    if (data.startsWith('rcpt:')) {
      const rawId = data.slice('rcpt:'.length);
      const instId = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
      if (!Number.isSafeInteger(instId) || instId <= 0) {
        await tg.answerCallbackQuery(cq.id, 'شناسه نامعتبر است.');
        return c.json({ ok: true });
      }
      const access = await getInstallmentAccess(c.env.DB, instId, user2.id);
      if (!access || access.role === 'viewer') {
        await tg.answerCallbackQuery(cq.id, RECEIPT_NOT_EDITABLE_MESSAGE);
        return c.json({ ok: true });
      }
      const replyMessage = cq.message?.reply_to_message;
      const largest = pickLargestPhoto(replyMessage?.photo);
      if (!largest) {
        await tg.answerCallbackQuery(cq.id, RECEIPT_NO_PHOTO_MESSAGE);
        return c.json({ ok: true });
      }
      const caption = sanitizeReceiptCaption(replyMessage?.caption);
      const saved = await saveReceiptAttachment(c.env.DB, instId, largest.file_id, caption);
      if (!saved) {
        await tg.answerCallbackQuery(cq.id, RECEIPT_NO_PHOTO_MESSAGE);
        return c.json({ ok: true });
      }
      await tg.answerCallbackQuery(cq.id, 'رسید پیوست شد ✅');
      const confirmText = buildReceiptAttachedMessage(access.installment.plan_title, Boolean(caption));
      if (cq.message) {
        await tg.editMessageText(cq.message.chat.id, cq.message.message_id, confirmText, {
          inline_keyboard: [],
        });
      }
      return c.json({ ok: true });
    }

    if (data.startsWith('payinfo:')) {
      const instId = Number(data.slice('payinfo:'.length));
      if (!Number.isInteger(instId) || instId <= 0) {
        await tg.answerCallbackQuery(cq.id, 'شناسه نامعتبر است.');
        return c.json({ ok: true });
      }
      const row = (await c.env.DB.prepare(
        `SELECT i.id, i.due_date, i.amount, i.paid_at,
                p.title AS plan_title, p.plan_type, p.sayadi_id, p.recipient_name, p.payment_info
         FROM installments i
         INNER JOIN plans p ON p.id = i.plan_id
         WHERE i.id = ? AND p.user_id = ?`
      )
        .bind(instId, user2.id)
        .first()) as DbRow | null;
      if (!row) {
        await tg.answerCallbackQuery(cq.id, 'قسط پیدا نشد.');
        return c.json({ ok: true });
      }
      const info = String(row.payment_info ?? '').trim();
      if (!info) {
        await tg.answerCallbackQuery(cq.id, 'اطلاعات پرداختی برای این قسط ثبت نشده است.');
        return c.json({ ok: true });
      }
      const text = buildPayInfoMessage({
        title: String(row.plan_title),
        paymentInfo: info,
        dueDate: String(row.due_date),
        amount: Number(row.amount),
      });
      await tg.answerCallbackQuery(cq.id, 'اطلاعات پرداخت ارسال شد 💳');
      await tg.sendMessage(user2.chat_id, text, undefined, { parse_mode: 'HTML' });
      return c.json({ ok: true });
    }

    if (data.startsWith('paid:')) {
      const instId = Number(data.slice('paid:'.length));
      if (!Number.isInteger(instId) || instId <= 0) {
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
      const instId = Number(data.slice('snooze:'.length).split(':')[0]);
      if (!Number.isInteger(instId) || instId <= 0) {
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
        let draft: ExtractedPlanDraft | null = null;
        let paidCount = 0;
        if (data.startsWith(QUICK_ADD_V2_PREFIX)) {
          const decoded = decodeQuickAddCallbackData(data);
          if (!decoded) throw new Error('Invalid quickadd');
          draft = decoded.draft;
          paidCount = decoded.paidCount;
        } else {
          const raw2 = decodeURIComponent(data.slice('qadd:'.length));
          const [provider, countStr, paidStr, amountStr, nextDueDate, ...titleParts] = raw2.split('|');
          const title = titleParts.join('|') || 'قسط جدید';
          const count = Number(countStr);
          const paid = Number(paidStr);
          const amount = Number(amountStr);
          if (
            !Number.isInteger(count) ||
            count < 1 ||
            count > 120 ||
            !Number.isInteger(paid) ||
            paid < 0 ||
            paid >= count ||
            !Number.isInteger(amount) ||
            amount <= 0
          ) {
            throw new Error('Invalid quickadd');
          }
          draft = validateExtractedDraft(
            {
              title,
              plan_type: 'installment',
              provider,
              amount,
              installment_count: count,
              first_due_date: nextDueDate,
              interval_months: 1,
            },
            tehran.isoDate
          );
          if (!draft) throw new Error('Invalid quickadd');
          paidCount = paid;
        }
        const count = draft.installment_count;
        const safePaid = Math.max(0, Math.min(paidCount, count - 1));
        const generated = generateInProgressInstallments({
          nextDueIso: draft.first_due_date,
          totalCount: count,
          paidCount: safePaid,
          intervalMonths: draft.interval_months,
        });
        const isSimplePlan =
          draft.plan_type === 'installment' &&
          draft.interval_months === 1 &&
          !draft.sayadi_id &&
          !draft.recipient_name;
        const planRes = isSimplePlan
          ? await c.env.DB.prepare(
              `INSERT INTO plans (user_id, title, provider, installment_count, first_due_date, interval_months, default_amount, note)
               VALUES (?, ?, ?, ?, ?, 1, ?, '')`
            )
              .bind(
                user2.id,
                draft.title,
                draft.provider,
                count,
                generated.firstDueDate,
                draft.amount
              )
              .run()
          : await c.env.DB.prepare(
              `INSERT INTO plans (user_id, title, provider, plan_type, sayadi_id, recipient_name, payment_info,
                                  installment_count, first_due_date, interval_months, default_amount, note)
               VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, '')`
            )
              .bind(
                user2.id,
                draft.title,
                draft.provider,
                draft.plan_type,
                draft.sayadi_id ?? '',
                draft.recipient_name ?? '',
                count,
                generated.firstDueDate,
                draft.interval_months,
                draft.amount
              )
              .run();
        const planId = Number(planRes.meta.last_row_id);
        const stmts = generated.all.map((slot) =>
          c.env.DB.prepare('INSERT INTO installments (plan_id, due_date, amount, paid_at) VALUES (?, ?, ?, ?)').bind(
            planId,
            slot.due_date,
            draft.amount,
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
            `✅ پلن «${draft.title}» (${toPersianDigits(count)} قسط ${formatToman(draft.amount)}${
              safePaid > 0 ? `، ${toPersianDigits(safePaid)} تا پرداخت‌شده` : ''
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
  if (!msg || !msg.from) {
    return c.json({ ok: true });
  }
  const user = await upsertTelegramUser(c.env.DB, {
    telegramId: msg.from.id,
    chatId: msg.chat.id,
    name: getDisplayName(msg.from),
  });
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    await handlePhotoMessage(c, tg, user, msg, tehran.isoDate);
    return c.json({ ok: true });
  }
  const media = msg.voice ?? msg.audio;
  if (media) {
    await handleVoiceMessage(c, tg, msg.chat.id, media, tehran.isoDate);
    return c.json({ ok: true });
  }
  if (!msg.text) {
    return c.json({ ok: true });
  }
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
/pay — قسط‌های پرداخت‌نشده و اطلاعات پرداخت
/link — لینک ورود به نسخه PWA بیرون تلگرام

یا یه پیام ساده بفرست مثل: «گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر»
🎙️ ویس بفرست یا پیامک بانکی رو فوروارد کن؛ پیش‌نمایش می‌فرستم و فقط بعد از تایید تو ثبت می‌شه.`,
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

  if (cmd === '/pay') {
    const { results: payRows } = await c.env.DB.prepare(
      `SELECT i.id, i.due_date, i.amount, i.paid_at,
              p.title AS plan_title, p.plan_type, p.sayadi_id, p.recipient_name, p.payment_info
       FROM installments i
       INNER JOIN plans p ON p.id = i.plan_id
       WHERE p.user_id = ? AND p.archived = 0 AND i.paid_at IS NULL
       ORDER BY i.due_date ASC, i.id ASC`
    )
      .bind(user.id)
      .all();
    const allItems: PayInstallmentItem[] = ((payRows ?? []) as DbRow[]).map((r) => ({
      id: Number(r.id),
      dueDate: String(r.due_date),
      amount: Number(r.amount),
      title: String(r.plan_title),
      planType: String(r.plan_type ?? 'installment'),
      sayadiId: String(r.sayadi_id ?? ''),
      recipientName: String(r.recipient_name ?? ''),
      paymentInfo: String(r.payment_info ?? ''),
    }));
    const items = prioritizePayInstallments(allItems, tehran.isoDate).slice(0, PAY_LIST_LIMIT);
    const text = buildPayListMessage(items, tehran.isoDate);
    if (items.length === 0) {
      await tg.sendMessage(msg.chat.id, text);
      return c.json({ ok: true });
    }
    const keyboard = items.map((item) => {
      const row = [{ text: '✅ پرداخت شد', callback_data: `paid:${item.id}` }];
      if ((item.paymentInfo ?? '').trim()) {
        row.push({ text: '💳 اطلاعات پرداخت', callback_data: `payinfo:${item.id}` });
      }
      return row;
    });
    await tg.sendMessage(msg.chat.id, text, { inline_keyboard: keyboard }, { parse_mode: 'HTML' });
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

  const legacy = parseQuickAddMessage(text, tehran.isoDate);
  let draft = parsePlanFromText(text, tehran.isoDate);
  let paidCount = 0;
  if (!draft && legacy) {
    draft = validateExtractedDraft(
      {
        title: legacy.title,
        plan_type: 'installment',
        provider: legacy.provider,
        amount: legacy.amount,
        installment_count: legacy.count,
        first_due_date: legacy.nextDueDate,
        interval_months: 1,
      },
      tehran.isoDate
    );
  }
  if (
    draft &&
    legacy &&
    legacy.amount === draft.amount &&
    legacy.count === draft.installment_count &&
    legacy.nextDueDate === draft.first_due_date
  ) {
    paidCount = legacy.paidCount;
  }

  if (c.env.AI && shouldEscalateToAI(text, draft)) {
    const aiDraft = await extractPlanWithAI(c.env.AI, text, tehran.isoDate);
    if (aiDraft) draft = aiDraft;
  }

  if (draft) {
    await sendQuickAddPreview(tg, msg.chat.id, draft, { paidCount });
    return c.json({ ok: true });
  }

  await tg.sendMessage(
    msg.chat.id,
    'متوجه نشدم 😅 می‌تونی از دستورهای /month، /next، /pay، /link استفاده کنی، ویس بفرست، پیامک بانکی رو فوروارد کن یا مثل این بنویسی:\n«گوشی ۱۲ ماهه ماهی ۳ میلیون از اول آذر»'
  );
  return c.json({ ok: true });
}
