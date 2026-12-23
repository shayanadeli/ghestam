/**
 * Hourly reminder + Friday weekly-summary logic (Tehran time).
 */
import { addDaysIso, diffDaysIso, formatJalaliDate, getTehranNow } from '../shared/jalali';
import { formatToman, toPersianDigits } from '../shared/persian';
import type { DbRow, Installment } from '../shared/types';
import { getInstallmentsForUser } from './db';
import { mapUserRow } from './db';
import { buildOverdueReminderMessage, pickReminderMessage } from './messages';
import type { TelegramClient } from './telegram-api';

export type ReminderInstallment = Pick<
  Installment,
  'id' | 'plan_id' | 'due_date' | 'amount' | 'paid_at' | 'snoozed_until' | 'plan_title' | 'provider' | 'archived'
> & {
  plan_type?: string;
  sayadi_id?: string;
  recipient_name?: string;
  payment_info?: string;
};

/** Sentinel `days_before` recording that the once-per-installment overdue alert was sent. */
export const OVERDUE_REMINDER_DAYS_BEFORE = -1;

/**
 * An overdue reminder candidate is an unpaid, non-archived installment whose due date is
 * strictly before today and which is not snoozed into the future.
 */
export function isOverdueReminderCandidate(
  inst: Pick<ReminderInstallment, 'due_date' | 'paid_at' | 'archived' | 'snoozed_until'>,
  todayIso: string
): boolean {
  if (inst.paid_at || inst.archived) return false;
  if (inst.due_date >= todayIso) return false;
  if (inst.snoozed_until && inst.snoozed_until > todayIso) return false;
  return true;
}

async function claimReminderSent(db: D1Database, installmentId: number, daysBefore: number): Promise<boolean> {
  const res = await db
    .prepare('INSERT OR IGNORE INTO reminders_sent (installment_id, days_before) VALUES (?, ?)')
    .bind(installmentId, daysBefore)
    .run();
  return Number(res?.meta?.changes ?? 0) > 0;
}

async function releaseReminderClaim(db: D1Database, installmentId: number, daysBefore: number): Promise<void> {
  await db
    .prepare('DELETE FROM reminders_sent WHERE installment_id = ? AND days_before = ?')
    .bind(installmentId, daysBefore)
    .run();
}

/**
 * Returns the `days_before` value for which this installment should be reminded today, or null.
 * - Paid / archived installments never remind.
 * - Snoozed installments stay quiet until `snoozed_until` (which is then treated as "today").
 */
export function matchReminderDaysBefore(
  inst: Pick<ReminderInstallment, 'paid_at' | 'archived' | 'snoozed_until' | 'due_date'>,
  remindDays: number[],
  todayIso: string
): number | null {
  if (inst.paid_at || inst.archived) return null;
  if (inst.snoozed_until && inst.snoozed_until > todayIso) return null;
  const daysBefore = diffDaysIso(todayIso, inst.due_date);
  if (inst.snoozed_until === todayIso) {
    return daysBefore >= 0 ? daysBefore : 0;
  }
  if (daysBefore >= 0 && remindDays.includes(daysBefore)) {
    return daysBefore;
  }
  return null;
}

export interface ReminderRunResult {
  tehranIsoDate: string;
  tehranHour: number;
  remindersSent: number;
  overdueRemindersSent: number;
  weeklySummariesSent: number;
}

export async function runHourlyReminders(
  db: D1Database,
  tg: TelegramClient,
  now: Date = new Date()
): Promise<ReminderRunResult> {
  const tehran = getTehranNow(now);
  let remindersSent = 0;
  let overdueRemindersSent = 0;
  let weeklySummariesSent = 0;
  const { results: userRows } = await db.prepare('SELECT * FROM users WHERE remind_hour = ?').bind(tehran.hour).all();

  for (const rawUser of (userRows ?? []) as DbRow[]) {
    try {
      const user = mapUserRow(rawUser);
      const { results: instRows } = await db
        .prepare(
          `SELECT i.id, i.plan_id, i.due_date, i.amount, i.paid_at, i.snoozed_until,
                  p.title AS plan_title, p.provider, p.archived,
                  p.plan_type, p.sayadi_id, p.recipient_name, p.payment_info
           FROM installments i
           INNER JOIN plans p ON p.id = i.plan_id
           WHERE p.user_id = ? AND p.archived = 0 AND i.paid_at IS NULL
           ORDER BY i.due_date ASC, i.id ASC`
        )
        .bind(user.id)
        .all();
      const installments: ReminderInstallment[] = ((instRows ?? []) as DbRow[]).map((r) => ({
        id: Number(r.id),
        plan_id: Number(r.plan_id),
        due_date: String(r.due_date),
        amount: Number(r.amount),
        paid_at: null,
        snoozed_until: r.snoozed_until ? String(r.snoozed_until) : null,
        plan_title: String(r.plan_title),
        provider: String(r.provider),
        archived: false,
        plan_type: String(r.plan_type ?? 'installment'),
        sayadi_id: String(r.sayadi_id ?? ''),
        recipient_name: String(r.recipient_name ?? ''),
        payment_info: String(r.payment_info ?? ''),
      }));

      if (user.overdue_reminder) {
        const overdue = installments.filter((inst) => isOverdueReminderCandidate(inst, tehran.isoDate));
        for (const inst of overdue) {
          const claimed = await claimReminderSent(db, inst.id, OVERDUE_REMINDER_DAYS_BEFORE);
          if (!claimed) continue;
          const text = buildOverdueReminderMessage({
            title: inst.plan_title,
            planType: inst.plan_type,
            sayadiId: inst.sayadi_id,
            recipientName: inst.recipient_name,
            paymentInfo: inst.payment_info,
            dueDate: inst.due_date,
            amount: inst.amount,
            daysOverdue: diffDaysIso(inst.due_date, tehran.isoDate),
          });
          const ok = await tg.sendMessage(user.chat_id, text, {
            inline_keyboard: [
              [
                { text: '✅ پرداخت شد', callback_data: `paid:${inst.id}` },
                { text: '⏰ فردا یادم بنداز', callback_data: `snooze:${inst.id}` },
              ],
            ],
          }, { parse_mode: 'HTML' });
          if (!ok) {
            await releaseReminderClaim(db, inst.id, OVERDUE_REMINDER_DAYS_BEFORE);
            continue;
          }
          overdueRemindersSent++;
          remindersSent++;
        }
      }

      for (const inst of installments) {
        // When overdue alerts are enabled, already-overdue items are handled by the block above.
        if (user.overdue_reminder && inst.due_date < tehran.isoDate) continue;
        const daysBefore = matchReminderDaysBefore(inst, user.remind_days, tehran.isoDate);
        if (daysBefore === null) continue;
        const claimed = await claimReminderSent(db, inst.id, daysBefore);
        if (!claimed) continue;
        const text = pickReminderMessage(
          {
            title: inst.plan_title,
            provider: inst.provider,
            amount: inst.amount,
            daysBefore,
            planType: inst.plan_type,
            sayadiId: inst.sayadi_id,
            recipientName: inst.recipient_name,
            paymentInfo: inst.payment_info,
          },
          inst.id + daysBefore
        );
        const ok = await tg.sendMessage(user.chat_id, text, {
          inline_keyboard: [
            [
              { text: '✅ پرداخت شد', callback_data: `paid:${inst.id}` },
              { text: '⏰ فردا یادم بنداز', callback_data: `snooze:${inst.id}` },
            ],
          ],
        }, { parse_mode: 'HTML' });
        if (!ok) {
          await releaseReminderClaim(db, inst.id, daysBefore);
          continue;
        }
        remindersSent++;
      }

      if (tehran.isFriday && user.weekly_summary && rawUser.weekly_summary_last_sent !== tehran.isoDate) {
        const weekEndIso = addDaysIso(tehran.isoDate, 7);
        const nextWeek = installments
          .filter((i) => i.due_date >= tehran.isoDate && i.due_date <= weekEndIso)
          .sort((a, b) => a.due_date.localeCompare(b.due_date));
        if (nextWeek.length > 0) {
          const total = nextWeek.reduce((s, i) => s + i.amount, 0);
          const lines = nextWeek.map(
            (i, idx) =>
              `${toPersianDigits(idx + 1)}. ${i.plan_title} — ${formatToman(i.amount)} (${formatJalaliDate(i.due_date, 'long')})`
          );
          const summaryText =
            `📅 سلام ${user.name}! خلاصه قسط‌های هفته پیش رو:\n\n` +
            lines.join('\n') +
            `\n\nجمع کل هفته: ${formatToman(total)}`;
          const ok = await tg.sendMessage(user.chat_id, summaryText);
          if (ok) {
            await db
              .prepare('UPDATE users SET weekly_summary_last_sent = ? WHERE id = ?')
              .bind(tehran.isoDate, user.id)
              .run();
            weeklySummariesSent++;
          }
        } else {
          await db
            .prepare('UPDATE users SET weekly_summary_last_sent = ? WHERE id = ?')
            .bind(tehran.isoDate, user.id)
            .run();
        }
      }
    } catch {
      // Per-user failures must never abort the reminder run for everyone else.
    }
  }

  return {
    tehranIsoDate: tehran.isoDate,
    tehranHour: tehran.hour,
    remindersSent,
    overdueRemindersSent,
    weeklySummariesSent,
  };
}

// Re-exported so tests and callers can import placeholders without touching db directly.
export { getInstallmentsForUser };
