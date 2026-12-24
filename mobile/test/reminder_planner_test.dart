import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/format/persian.dart';
import 'package:ghestam_mobile/core/notifications/reminder_planner.dart';
import 'package:ghestam_mobile/data/models/installment.dart';

Installment _installment({
  int id = 1,
  int planId = 10,
  String dueDate = '2026-12-30',
  int amount = 1230000,
  bool paid = false,
  bool archived = false,
  DateTime? snoozedUntil,
  String planTitle = 'وام خودرو',
}) => Installment(
  id: id,
  planId: planId,
  dueDate: dueDate,
  amount: amount,
  paidAt: paid ? DateTime.utc(2026, 12, 1) : null,
  snoozedUntil: snoozedUntil,
  planTitle: planTitle,
  provider: 'bank',
  archived: archived,
  receiptNote: '',
  receiptFileId: null,
  hasReceipt: false,
);

void main() {
  group('ReminderPlanner Asia/Tehran schedule', () {
    test('converts Tehran remind_hour to UTC (fixed UTC+03:30, no DST)', () {
      final items = ReminderPlanner.plan(
        installments: [_installment(id: 1, planId: 10, dueDate: '2026-12-30')],
        remindDays: const [3, 1, 0],
        remindHour: 9,
        overdueReminder: true,
        // 15:30 Tehran on 2026-12-24.
        nowUtc: DateTime.utc(2026, 12, 24, 12),
      );

      expect(items, hasLength(3));
      expect(items.map((item) => item.daysBefore).toList(), [3, 1, 0]);
      expect(items[0].scheduledUtc, DateTime.utc(2026, 12, 27, 5, 30));
      expect(items[0].tehranDate, '2026-12-27');
      expect(items[1].scheduledUtc, DateTime.utc(2026, 12, 29, 5, 30));
      expect(items[1].tehranDate, '2026-12-29');
      expect(items[2].scheduledUtc, DateTime.utc(2026, 12, 30, 5, 30));
      expect(items[2].tehranDate, '2026-12-30');

      for (final item in items) {
        expect(item.kind, ReminderKind.upcoming);
        expect(item.repeatsDaily, isFalse);
        expect(item.installmentId, 1);
        expect(item.planId, 10);
        expect(item.payload, 'plan:10');
        expect(item.title, isNotEmpty);
        expect(item.body, contains('وام خودرو'));
      }
      expect(items.map((item) => item.notificationId).toList(), [
        1 * 64 + 3,
        1 * 64 + 1,
        1 * 64 + 0,
      ]);
    });

    test('skips reminder times that are not in the future', () {
      final items = ReminderPlanner.plan(
        installments: [_installment(dueDate: '2026-12-30')],
        remindDays: const [3, 1, 0],
        remindHour: 9,
        overdueReminder: true,
        // 09:30 Tehran on 2026-12-29: 3-day and same-day 1-day-before passed.
        nowUtc: DateTime.utc(2026, 12, 29, 6),
      );

      expect(items.map((item) => item.daysBefore).toList(), [0]);
      expect(items.single.scheduledUtc, DateTime.utc(2026, 12, 30, 5, 30));

      final exactNow = ReminderPlanner.plan(
        installments: [_installment(dueDate: '2026-12-30')],
        remindDays: const [1, 0],
        remindHour: 9,
        overdueReminder: true,
        // Exactly 09:00 Tehran on the day before: not in the future.
        nowUtc: DateTime.utc(2026, 12, 29, 5, 30),
      );
      expect(exactNow.map((item) => item.daysBefore).toList(), [0]);
    });

    test('overdue reminder repeats only when overdueReminder is enabled', () {
      final overdueInstallment = _installment(
        id: 2,
        planId: 20,
        dueDate: '2026-12-20',
      );
      // 15:30 Tehran on 2026-12-24: today's 09:00 has passed.
      final nowUtc = DateTime.utc(2026, 12, 24, 12);

      final enabled = ReminderPlanner.plan(
        installments: [overdueInstallment],
        remindDays: const [3, 1, 0],
        remindHour: 9,
        overdueReminder: true,
        nowUtc: nowUtc,
      );
      expect(enabled, hasLength(1));
      final item = enabled.single;
      expect(item.kind, ReminderKind.overdue);
      expect(item.daysBefore, -1);
      expect(item.repeatsDaily, isTrue);
      expect(item.scheduledUtc, DateTime.utc(2026, 12, 25, 5, 30));
      expect(item.tehranDate, '2026-12-25');
      expect(item.notificationId, 2 * 64 + 63);
      expect(item.payload, 'plan:20');

      final beforeHour = ReminderPlanner.plan(
        installments: [overdueInstallment],
        remindDays: const [3, 1, 0],
        remindHour: 9,
        overdueReminder: true,
        // 07:30 Tehran on 2026-12-24: today's 09:00 is still in the future.
        nowUtc: DateTime.utc(2026, 12, 24, 4),
      );
      expect(beforeHour.single.scheduledUtc, DateTime.utc(2026, 12, 24, 5, 30));
      expect(beforeHour.single.tehranDate, '2026-12-24');

      final disabled = ReminderPlanner.plan(
        installments: [overdueInstallment],
        remindDays: const [3, 1, 0],
        remindHour: 9,
        overdueReminder: false,
        nowUtc: nowUtc,
      );
      expect(disabled, isEmpty);
    });

    test('skips paid, archived, and actively snoozed installments', () {
      final nowUtc = DateTime.utc(2026, 12, 24, 12);
      final items = ReminderPlanner.plan(
        installments: [
          _installment(id: 1, paid: true),
          _installment(id: 2, archived: true),
          _installment(
            id: 3,
            snoozedUntil: nowUtc.add(const Duration(hours: 1)),
          ),
          _installment(
            id: 4,
            snoozedUntil: nowUtc.subtract(const Duration(hours: 1)),
          ),
          _installment(id: 5, snoozedUntil: nowUtc),
        ],
        remindDays: const [3],
        remindHour: 9,
        overdueReminder: true,
        nowUtc: nowUtc,
      );

      expect(items.map((item) => item.installmentId).toList(), [4, 5]);
    });

    test('Quick Blur omits exact Toman amounts from notification bodies', () {
      final nowUtc = DateTime.utc(2026, 12, 24, 12);
      const amount = 1230000;

      final plain = ReminderPlanner.plan(
        installments: [_installment(amount: amount)],
        remindDays: const [0],
        remindHour: 9,
        overdueReminder: true,
        nowUtc: nowUtc,
      ).single;
      expect(plain.body, contains(formatToman(amount)));
      expect(plain.body, contains(formatNumberFa(amount)));

      final blurred = ReminderPlanner.plan(
        installments: [_installment(amount: amount)],
        remindDays: const [0],
        remindHour: 9,
        overdueReminder: true,
        nowUtc: nowUtc,
        quickBlur: true,
      ).single;
      expect(blurred.body, isNot(contains(formatNumberFa(amount))));
      expect(blurred.body, isNot(contains('1230000')));
      expect(blurred.body, contains(formatToman(amount, blurred: true)));

      final blurredOverdue = ReminderPlanner.plan(
        installments: [_installment(amount: amount, dueDate: '2026-12-20')],
        remindDays: const [3, 1, 0],
        remindHour: 9,
        overdueReminder: true,
        nowUtc: nowUtc,
        quickBlur: true,
      ).single;
      expect(blurredOverdue.kind, ReminderKind.overdue);
      expect(blurredOverdue.body, isNot(contains(formatNumberFa(amount))));
      expect(blurredOverdue.body, contains(formatToman(amount, blurred: true)));
    });
  });
}
