import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/data/models/analytics.dart';
import 'package:ghestam_mobile/data/models/installment.dart';
import 'package:ghestam_mobile/data/models/plan.dart';
import 'package:ghestam_mobile/data/models/plan_share.dart';
import 'package:ghestam_mobile/data/models/user.dart';

void main() {
  group('User.fromJson', () {
    test('parses full user payload with UTC created_at and secrets', () {
      final user = User.fromJson({
        'id': 1,
        'telegram_id': 123456789,
        'chat_id': 123456789,
        'name': 'کاربر قسطم',
        'monthly_income': 25000000,
        'remind_days': [3, 1, 0],
        'remind_hour': 9,
        'weekly_summary': true,
        'theme': 'navy',
        'color_mode': 'auto',
        'ics_token': 'a' * 32,
        'login_token': 'b' * 48,
        'overdue_reminder': true,
        'pin_enabled': false,
        'created_at': '2026-12-03T00:47:23.000Z',
      });

      expect(user.id, 1);
      expect(user.telegramId, 123456789);
      expect(user.name, 'کاربر قسطم');
      expect(user.monthlyIncome, 25000000);
      expect(user.remindDays, [3, 1, 0]);
      expect(user.remindHour, 9);
      expect(user.weeklySummary, isTrue);
      expect(user.theme, 'navy');
      expect(user.colorMode, 'auto');
      expect(user.icsToken, 'a' * 32);
      expect(user.loginToken, 'b' * 48);
      expect(user.overdueReminder, isTrue);
      expect(user.pinEnabled, isFalse);
      expect(user.createdAt.isUtc, isTrue);
      expect(user.createdAt.toIso8601String(), '2026-12-03T00:47:23.000Z');
      // toString must not leak secrets.
      expect(user.toString(), isNot(contains('b' * 48)));
    });

    test('handles nullable income and missing additive fields defensively', () {
      final user = User.fromJson({
        'id': 2,
        'name': 'کاربر دوم',
        'monthly_income': null,
        'created_at': '2026-12-03T00:47:23.000Z',
      });

      expect(user.monthlyIncome, isNull);
      expect(user.remindDays, [3, 1, 0]);
      expect(user.remindHour, 9);
      expect(user.theme, 'navy');
      expect(user.colorMode, 'auto');
      expect(user.icsToken, '');
      expect(user.loginToken, '');
      expect(user.pinEnabled, isFalse);
    });
  });

  group('Plan.fromJson', () {
    test('treats unknown plan_type as installment and parses shared fields',
        () {
      final plan = Plan.fromJson({
        'id': 12,
        'user_id': 1,
        'title': 'گوشی موبایل',
        'provider': 'store',
        'plan_type': 'future_type',
        'sayadi_id': '',
        'recipient_name': '',
        'payment_info': '',
        'installment_count': 12,
        'first_due_date': '2026-09-23',
        'interval_months': 1,
        'default_amount': 3000000,
        'note': '',
        'archived': false,
        'created_at': '2026-12-03T00:47:23.000Z',
        'access_role': 'editor',
        'share_ratio': 0.6,
        'owner_name': 'مالک طرح',
      });

      expect(plan.id, 12);
      expect(plan.planType, PlanType.installment);
      expect(plan.firstDueDate, '2026-09-23');
      expect(plan.defaultAmount, 3000000);
      expect(plan.accessRole, PlanRole.editor);
      expect(plan.shareRatio, 0.6);
      expect(plan.ownerName, 'مالک طرح');
      expect(plan.isOwner, isFalse);
      expect(plan.isShared, isTrue);
      expect(plan.canEdit, isTrue);
      expect(plan.createdAt.isUtc, isTrue);
    });

    test('defaults owned plans to owner role and ratio 1', () {
      final plan = Plan.fromJson({
        'id': 5,
        'user_id': 1,
        'title': 'چک صیادی',
        'provider': 'bank_loan',
        'plan_type': 'check',
        'sayadi_id': '123456789',
        'recipient_name': 'آقای الف',
        'payment_info': 'IR1234567890',
        'installment_count': 1,
        'first_due_date': '2027-01-01',
        'interval_months': 1,
        'default_amount': 50000000,
        'note': 'یادداشت',
        'archived': false,
        'created_at': '2026-12-03T00:47:23.000Z',
      });

      expect(plan.planType, PlanType.check);
      expect(plan.sayadiId, '123456789');
      expect(plan.recipientName, 'آقای الف');
      expect(plan.paymentInfo, 'IR1234567890');
      expect(plan.accessRole, PlanRole.owner);
      expect(plan.shareRatio, 1);
      expect(plan.ownerName, isNull);
      expect(plan.isOwner, isTrue);
      expect(plan.isShared, isFalse);
    });

    test('parses single plan type and viewer cannot edit', () {
      final plan = Plan.fromJson({
        'id': 6,
        'title': 'بدهی',
        'plan_type': 'single',
        'access_role': 'viewer',
        'share_ratio': 0.25,
        'owner_name': 'مالک',
      });

      expect(plan.planType, PlanType.single);
      expect(plan.accessRole, PlanRole.viewer);
      expect(plan.canEdit, isFalse);
      expect(plan.shareRatio, 0.25);
    });
  });

  group('Installment.fromJson', () {
    test('parses receipt fields and UTC timestamps', () {
      final installment = Installment.fromJson({
        'id': 34,
        'plan_id': 12,
        'due_date': '2026-12-22',
        'amount': 1349000,
        'paid_at': '2026-12-21T08:30:00.000Z',
        'snoozed_until': null,
        'plan_title': 'گوشی موبایل',
        'provider': 'store',
        'archived': false,
        'receipt_note': 'رسید بانکی',
        'receipt_file_id': 'telegram-file-id',
        'has_receipt': true,
      });

      expect(installment.id, 34);
      expect(installment.planId, 12);
      expect(installment.dueDate, '2026-12-22');
      expect(installment.amount, 1349000);
      expect(installment.isPaid, isTrue);
      expect(installment.paidAt!.isUtc, isTrue);
      expect(installment.paidAt!.toIso8601String(), '2026-12-21T08:30:00.000Z');
      expect(installment.snoozedUntil, isNull);
      expect(installment.receiptNote, 'رسید بانکی');
      expect(installment.receiptFileId, 'telegram-file-id');
      expect(installment.hasReceipt, isTrue);
    });

    test('derives has_receipt false when receipt_file_id is null', () {
      final installment = Installment.fromJson({
        'id': 35,
        'plan_id': 12,
        'due_date': '2027-01-22',
        'amount': 1349000,
        'paid_at': null,
        'snoozed_until': '2026-12-25T10:00:00.000Z',
        'plan_title': 'گوشی موبایل',
        'provider': 'store',
        'archived': false,
        'receipt_note': '',
        'receipt_file_id': null,
      });

      expect(installment.isPaid, isFalse);
      expect(installment.paidAt, isNull);
      expect(installment.snoozedUntil!.isUtc, isTrue);
      expect(installment.receiptFileId, isNull);
      expect(installment.hasReceipt, isFalse);
    });

    test('derives has_receipt from receipt_file_id when has_receipt omitted',
        () {
      final installment = Installment.fromJson({
        'id': 36,
        'plan_id': 12,
        'due_date': '2027-02-22',
        'amount': 1000,
        'receipt_note': '',
        'receipt_file_id': 'file-abc',
      });

      expect(installment.hasReceipt, isTrue);
      expect(installment.receiptFileId, 'file-abc');
    });
  });

  group('PlanShare.fromJson', () {
    final base = <String, dynamic>{
      'id': 7,
      'plan_id': 12,
      'share_token': 'share-token-secret',
      'share_url': 'https://example.test/share/share-token-secret',
      'member_user_id': 2,
      'member_name': 'نام عضو',
      'member_label': 'همکار',
      'share_ratio': 0.5,
      'role': 'editor',
      'created_at': '2026-12-23T08:30:00.000Z',
    };

    test('parses owner view with token/url and UTC created_at', () {
      final share = PlanShare.fromJson(base);

      expect(share.id, 7);
      expect(share.planId, 12);
      expect(share.shareToken, 'share-token-secret');
      expect(share.shareUrl, 'https://example.test/share/share-token-secret');
      expect(share.memberUserId, 2);
      expect(share.memberName, 'نام عضو');
      expect(share.memberLabel, 'همکار');
      expect(share.shareRatio, 0.5);
      expect(share.role, ShareRole.editor);
      expect(share.isClaimed, isTrue);
      expect(share.createdAt.isUtc, isTrue);
      expect(
        share.createdAt.toIso8601String(),
        '2026-12-23T08:30:00.000Z',
      );
      expect(share.toString(), isNot(contains('share-token-secret')));
    });

    test('parses editor-stripped share without token/url and null member', () {
      final stripped = Map<String, dynamic>.from(base)
        ..remove('share_token')
        ..remove('share_url')
        ..['member_user_id'] = null
        ..remove('member_name')
        ..['role'] = 'viewer';

      final share = PlanShare.fromJson(stripped);

      expect(share.shareToken, isNull);
      expect(share.shareUrl, isNull);
      expect(share.memberUserId, isNull);
      expect(share.memberName, isNull);
      expect(share.isClaimed, isFalse);
      expect(share.role, ShareRole.viewer);
    });

    test('fromCreateResponse prefers nested share object', () {
      final response = <String, dynamic>{
        ...base,
        'share': {
          ...base,
          'id': 8,
          'role': 'viewer',
          'member_user_id': null,
          'share_token': 'nested-token',
        },
      };

      final share = PlanShare.fromCreateResponse(response);

      expect(share.id, 8);
      expect(share.shareToken, 'nested-token');
      expect(share.role, ShareRole.viewer);
      expect(share.memberUserId, isNull);
    });
  });

  group('AnalyticsResponse.fromJson', () {
    test('parses buckets, nullable income ratio and freedom summary', () {
      final analytics = AnalyticsResponse.fromJson({
        'generated_at': '2026-12-23T08:30:00.000Z',
        'today_iso': '2026-12-23',
        'monthly_income': 25000000,
        'red_month_threshold': 0.5,
        'months': [
          {
            'month_key': '1405-10',
            'label': 'دی ۱۴۰۵',
            'jalali_year': 1405,
            'jalali_month': 10,
            'total_amount': 9500000,
            'paid_amount': 3000000,
            'unpaid_amount': 6500000,
            'installment_count': 3,
            'income_ratio': 0.38,
            'status': 'warning',
            'is_red_month': false,
          },
          {
            'month_key': '1405-11',
            'label': 'بهمن ۱۴۰۵',
            'jalali_year': 1405,
            'jalali_month': 11,
            'total_amount': 0,
            'paid_amount': 0,
            'unpaid_amount': 0,
            'installment_count': 0,
            'income_ratio': null,
            'status': 'safe',
            'is_red_month': false,
          },
        ],
        'freedom': {
          'is_debt_free': false,
          'debt_free_date': '2027-03-21',
          'debt_free_jalali': '۱ فروردین ۱۴۰۶',
          'days_remaining': 88,
          'total_remaining_debt': 11000000,
          'total_paid_debt': 3000000,
          'progress_percent': 21,
          'next_relief': {
            'month_key': '1406-01',
            'label': 'فروردین ۱۴۰۶',
            'freed_amount': 5000000,
            'finished_plan_titles': ['گوشی موبایل'],
          },
          'relief_milestones': [
            {
              'month_key': '1406-01',
              'label': 'فروردین ۱۴۰۶',
              'freed_amount': 5000000,
              'finished_plan_titles': ['گوشی موبایل'],
            },
          ],
        },
      });

      expect(analytics.generatedAt.isUtc, isTrue);
      expect(analytics.todayIso, '2026-12-23');
      expect(analytics.monthlyIncome, 25000000);
      expect(analytics.redMonthThreshold, 0.5);
      expect(analytics.months, hasLength(2));
      expect(analytics.months.first.monthKey, '1405-10');
      expect(analytics.months.first.incomeRatio, 0.38);
      expect(analytics.months.first.status, MonthlyLoadStatus.warning);
      expect(analytics.months[1].incomeRatio, isNull);
      expect(analytics.months[1].status, MonthlyLoadStatus.safe);
      expect(analytics.freedom.isDebtFree, isFalse);
      expect(analytics.freedom.debtFreeDate, '2027-03-21');
      expect(analytics.freedom.progressPercent, 21);
      expect(analytics.freedom.nextRelief?.monthKey, '1406-01');
      expect(analytics.freedom.nextRelief?.freedAmount, 5000000);
      expect(
        analytics.freedom.nextRelief?.finishedPlanTitles,
        ['گوشی موبایل'],
      );
      expect(analytics.freedom.reliefMilestones, hasLength(1));
    });

    test('handles null monthly_income and missing freedom fields', () {
      final analytics = AnalyticsResponse.fromJson({
        'generated_at': '2026-12-23T08:30:00.000Z',
        'today_iso': '2026-12-23',
        'monthly_income': null,
        'months': const [],
      });

      expect(analytics.monthlyIncome, isNull);
      expect(analytics.months, isEmpty);
      expect(analytics.freedom.isDebtFree, isFalse);
      expect(analytics.freedom.reliefMilestones, isEmpty);
      expect(analytics.freedom.nextRelief, isNull);
    });
  });
}
