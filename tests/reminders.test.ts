import { describe, expect, it } from 'vitest';
import { matchReminderDaysBefore } from '../src/worker/reminders';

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
});
