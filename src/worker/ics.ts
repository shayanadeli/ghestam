/**
 * iCalendar (.ics) subscription feed for a user's installments.
 */
import type { Context } from 'hono';
import { addDaysIso, formatJalaliDate } from '../shared/jalali';
import { formatToman } from '../shared/persian';
import type { AppEnv, DbRow } from '../shared/types';
import { getInstallmentsForUser, mapUserRow } from './db';

export function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

export function toIcsDateCompact(isoDate: string): string {
  return isoDate.slice(0, 10).replace(/-/g, '');
}

export async function handleIcsFeed(c: Context<AppEnv>): Promise<Response> {
  const rawParam = c.req.param('token') ?? '';
  const token = rawParam.endsWith('.ics') ? rawParam.slice(0, -4) : rawParam;
  if (!token) {
    return c.text('Not Found', 404);
  }
  const userRow = (await c.env.DB.prepare('SELECT * FROM users WHERE ics_token = ?').bind(token).first()) as DbRow | null;
  if (!userRow) {
    return c.text('Not Found', 404);
  }
  const user = mapUserRow(userRow);
  const installments = await getInstallmentsForUser(c.env.DB, user.id);
  const active = installments.filter((i) => !i.archived);
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ghestam//Installments Calendar//FA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:قسطم',
  ];
  for (const inst of active) {
    const startCompact = toIcsDateCompact(inst.due_date);
    const endCompact = toIcsDateCompact(addDaysIso(inst.due_date, 1));
    const statusLabel = inst.paid_at ? '✅ ' : '';
    const summary = escapeIcsText(`${statusLabel}${inst.plan_title} — ${formatToman(inst.amount)}`);
    const description = escapeIcsText(
      `سررسید شمسی: ${formatJalaliDate(inst.due_date, 'long')}\nمبلغ: ${formatToman(inst.amount)}`
    );
    lines.push(
      'BEGIN:VEVENT',
      `UID:ghestam-inst-${inst.id}@ghestam.app`,
      `DTSTART;VALUE=DATE:${startCompact}`,
      `DTEND;VALUE=DATE:${endCompact}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${description}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${summary}`,
      'TRIGGER:-P1D',
      'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return new Response(lines.join('\r\n') + '\r\n', {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}
