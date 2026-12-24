import '../../data/models/installment.dart';
import '../format/jalali_format.dart';
import '../format/persian.dart';

enum ReminderKind { upcoming, overdue }

/// One deterministic notification occurrence for an unpaid installment.
class ReminderPlanItem {
  const ReminderPlanItem({
    required this.notificationId,
    required this.installmentId,
    required this.planId,
    required this.kind,
    required this.daysBefore,
    required this.scheduledUtc,
    required this.tehranDate,
    required this.title,
    required this.body,
    required this.payload,
    required this.repeatsDaily,
  });

  final int notificationId;
  final int installmentId;
  final int planId;
  final ReminderKind kind;

  /// Days before due date (0..30), or `-1` for an overdue reminder.
  final int daysBefore;

  /// Instant in UTC when the notification should fire.
  final DateTime scheduledUtc;

  /// Tehran calendar date (`YYYY-MM-DD`) of the occurrence.
  final String tehranDate;

  final String title;
  final String body;
  final String payload;

  /// Overdue reminders are scheduled at the next `remind_hour` and repeat daily.
  final bool repeatsDaily;
}

/// Pure, deterministic local-reminder scheduler in `Asia/Tehran` (UTC+03:30,
/// no DST). It never performs I/O so it can be unit-tested with a fixed clock.
class ReminderPlanner {
  ReminderPlanner._();

  static const Duration _tehranOffset = Duration(hours: 3, minutes: 30);

  static List<ReminderPlanItem> plan({
    required Iterable<Installment> installments,
    required List<int> remindDays,
    required int remindHour,
    required bool overdueReminder,
    required DateTime nowUtc,
    bool quickBlur = false,
  }) {
    final now = nowUtc.toUtc();
    final hour = remindHour.clamp(0, 23);
    final todayIso = tehranTodayIso(now: now);
    final todayParts = tryParseIsoDate(todayIso)!;
    final days =
        remindDays
            .where((day) => day >= 0 && day <= 30)
            .toSet()
            .toList(growable: false)
          ..sort((a, b) => b.compareTo(a));

    final items = <ReminderPlanItem>[];
    for (final installment in installments) {
      if (installment.isPaid || installment.archived) continue;
      final snoozedUntil = installment.snoozedUntil?.toUtc();
      if (snoozedUntil != null && now.isBefore(snoozedUntil)) continue;

      final dueParts = tryParseIsoDate(installment.dueDate);
      if (dueParts == null) continue;
      final dueIso = installment.dueDate;
      final title = installment.planTitle.trim().isEmpty
          ? 'طرح'
          : installment.planTitle.trim();
      final payload = 'plan:${installment.planId}';

      if (overdueReminder && dueIso.compareTo(todayIso) < 0) {
        final next = _nextOverdueOccurrence(
          todayParts: todayParts,
          hour: hour,
          nowUtc: now,
        );
        items.add(
          ReminderPlanItem(
            notificationId: installment.id * 64 + 63,
            installmentId: installment.id,
            planId: installment.planId,
            kind: ReminderKind.overdue,
            daysBefore: -1,
            scheduledUtc: next.scheduledUtc,
            tehranDate: next.tehranDate,
            title: 'قسط سررسید گذشته',
            body: _overdueBody(
              title: title,
              dueDate: dueIso,
              amount: installment.amount,
              quickBlur: quickBlur,
            ),
            payload: payload,
            repeatsDaily: true,
          ),
        );
        continue;
      }

      if (dueIso.compareTo(todayIso) < 0) continue;

      for (final daysBefore in days) {
        final reminderDate = DateTime.utc(
          dueParts.year,
          dueParts.month,
          dueParts.day,
        ).subtract(Duration(days: daysBefore));
        final reminderParts = IsoDateParts(
          year: reminderDate.year,
          month: reminderDate.month,
          day: reminderDate.day,
        );
        final scheduledUtc = _tehranWallToUtc(reminderParts, hour);
        if (!scheduledUtc.isAfter(now)) continue;
        items.add(
          ReminderPlanItem(
            notificationId: installment.id * 64 + daysBefore,
            installmentId: installment.id,
            planId: installment.planId,
            kind: ReminderKind.upcoming,
            daysBefore: daysBefore,
            scheduledUtc: scheduledUtc,
            tehranDate: reminderParts.toIsoString(),
            title: 'یادآوری قسط',
            body: _upcomingBody(
              title: title,
              daysBefore: daysBefore,
              amount: installment.amount,
              quickBlur: quickBlur,
            ),
            payload: payload,
            repeatsDaily: false,
          ),
        );
      }
    }

    items.sort((a, b) {
      final byTime = a.scheduledUtc.compareTo(b.scheduledUtc);
      if (byTime != 0) return byTime;
      return a.notificationId.compareTo(b.notificationId);
    });
    return List<ReminderPlanItem>.unmodifiable(items);
  }

  static _OverdueOccurrence _nextOverdueOccurrence({
    required IsoDateParts todayParts,
    required int hour,
    required DateTime nowUtc,
  }) {
    var date = DateTime.utc(todayParts.year, todayParts.month, todayParts.day);
    var parts = IsoDateParts(year: date.year, month: date.month, day: date.day);
    var scheduledUtc = _tehranWallToUtc(parts, hour);
    if (!scheduledUtc.isAfter(nowUtc)) {
      date = date.add(const Duration(days: 1));
      parts = IsoDateParts(year: date.year, month: date.month, day: date.day);
      scheduledUtc = _tehranWallToUtc(parts, hour);
    }
    return _OverdueOccurrence(
      scheduledUtc: scheduledUtc,
      tehranDate: parts.toIsoString(),
    );
  }

  /// Converts a Tehran wall-clock date/hour into its UTC instant.
  static DateTime _tehranWallToUtc(IsoDateParts date, int hour) {
    return DateTime.utc(
      date.year,
      date.month,
      date.day,
      hour,
    ).subtract(_tehranOffset);
  }

  static String _upcomingBody({
    required String title,
    required int daysBefore,
    required int amount,
    required bool quickBlur,
  }) {
    final amountText = formatToman(amount, blurred: quickBlur);
    if (daysBefore == 0) {
      return 'قسط «$title» امروز سررسید می‌شود — $amountText';
    }
    return 'قسط «$title» ${toPersianDigits(daysBefore)} روز دیگر سررسید می‌شود — $amountText';
  }

  static String _overdueBody({
    required String title,
    required String dueDate,
    required int amount,
    required bool quickBlur,
  }) {
    final amountText = formatToman(amount, blurred: quickBlur);
    return 'قسط «$title» با سررسید ${formatJalaliDate(dueDate)} از موعد گذشته است — $amountText';
  }
}

class _OverdueOccurrence {
  const _OverdueOccurrence({
    required this.scheduledUtc,
    required this.tehranDate,
  });

  final DateTime scheduledUtc;
  final String tehranDate;
}
