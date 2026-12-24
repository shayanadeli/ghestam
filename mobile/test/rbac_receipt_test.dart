import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/format/persian.dart';
import 'package:ghestam_mobile/data/models/plan.dart';
import 'package:ghestam_mobile/data/repositories/plans_repository.dart';
import 'package:ghestam_mobile/features/plans/plan_permissions.dart';

void main() {
  group('PlanPermissions RBAC matrix', () {
    test('owner has full access', () {
      const role = PlanRole.owner;
      expect(PlanPermissions.canRead(role), isTrue);
      expect(PlanPermissions.canEditPlan(role), isTrue);
      expect(PlanPermissions.canArchivePlan(role), isTrue);
      expect(PlanPermissions.canEditInstallments(role), isTrue);
      expect(PlanPermissions.canMarkPaid(role), isTrue);
      expect(PlanPermissions.canEditReceiptNote(role), isTrue);
      expect(PlanPermissions.canViewShares(role), isTrue);
      expect(PlanPermissions.canManageShares(role), isTrue);
      expect(PlanPermissions.canDeletePlan(role), isTrue);
    });

    test('editor can edit plan content but cannot delete or manage shares',
        () {
      const role = PlanRole.editor;
      expect(PlanPermissions.canRead(role), isTrue);
      expect(PlanPermissions.canEditPlan(role), isTrue);
      expect(PlanPermissions.canArchivePlan(role), isTrue);
      expect(PlanPermissions.canEditInstallments(role), isTrue);
      expect(PlanPermissions.canMarkPaid(role), isTrue);
      expect(PlanPermissions.canEditReceiptNote(role), isTrue);
      expect(PlanPermissions.canViewShares(role), isTrue);
      expect(PlanPermissions.canManageShares(role), isFalse);
      expect(PlanPermissions.canDeletePlan(role), isFalse);
    });

    test('viewer is strictly read-only', () {
      const role = PlanRole.viewer;
      expect(PlanPermissions.canRead(role), isTrue);
      expect(PlanPermissions.canEditPlan(role), isFalse);
      expect(PlanPermissions.canArchivePlan(role), isFalse);
      expect(PlanPermissions.canEditInstallments(role), isFalse);
      expect(PlanPermissions.canMarkPaid(role), isFalse);
      expect(PlanPermissions.canEditReceiptNote(role), isFalse);
      expect(PlanPermissions.canViewShares(role), isFalse);
      expect(PlanPermissions.canManageShares(role), isFalse);
      expect(PlanPermissions.canDeletePlan(role), isFalse);
    });

    test('role labels match shared-plan UI copy', () {
      expect(PlanRole.owner.labelFa, 'مالک');
      expect(PlanRole.editor.labelFa, 'ویرایشگر');
      expect(PlanRole.viewer.labelFa, 'مشاهده‌گر');
    });
  });

  group('shared share percentage and proportional Toman share', () {
    test('computes proportional share with rounding and clamping', () {
      expect(proportionalShareAmount(1200000, 0.5), 600000);
      expect(proportionalShareAmount(3500000, 0.3333), 1166550);
      expect(proportionalShareAmount(1000, 0.6666), 667);
      expect(proportionalShareAmount(1000, 0), 0);
      expect(proportionalShareAmount(1000, 1), 1000);
      expect(proportionalShareAmount(1000, 1.5), 1000);
      expect(proportionalShareAmount(1000, -0.5), 0);
      expect(proportionalShareAmount(1000, double.nan), 1000);
    });

    test('formats percentage in Persian digits from ratio', () {
      expect(formatSharePercent(0.5), '۵۰٪');
      expect(formatSharePercent(0.3333), '۳۳٪');
      expect(formatSharePercent(0.6666), '۶۷٪');
      expect(formatSharePercent(1), '۱۰۰٪');
      expect(formatSharePercent(0), '۰٪');
      expect(formatSharePercent(1.5), '۱۰۰٪');
    });

    test('parses Persian/Arabic digits and decimal separator percentages', () {
      expect(parseSharePercent('۵۰'), 0.5);
      expect(parseSharePercent(' ۱۰۰ '), 1);
      expect(parseSharePercent('۰'), 0);
      expect(parseSharePercent('۲۵'), 0.25);
      expect(parseSharePercent('۳۳٫۳۳'), 0.3333);
      expect(parseSharePercent('٥٠'), 0.5);
      expect(parseSharePercent('12.5'), 0.125);
      expect(parseSharePercent('۵۰٫۵'), 0.505);
      expect(parseSharePercent('۱۰۱'), isNull);
      expect(parseSharePercent('-۵'), isNull);
      expect(parseSharePercent('۵۰٫۱۲۳'), isNull);
      expect(parseSharePercent('abc'), isNull);
      expect(parseSharePercent(''), isNull);
    });

    test('Quick Blur masks the proportional Toman share', () {
      final share = proportionalShareAmount(2400000, 0.5);
      expect(share, 1200000);

      expect(formatToman(share, blurred: false), '۱,۲۰۰,۰۰۰ تومان');
      expect(formatToman(share, blurred: true), '•••,••• تومان');
      expect(
        formatToman(share, blurred: true),
        isNot(contains(toPersianDigits(share))),
      );
    });
  });

  group('receipt_note trim, 500-char limit, and clear validation', () {
    test('trims whitespace and preserves inner text', () {
      expect(normalizeReceiptNoteInput('  کد پیگیری ۱۲۳  '), 'کد پیگیری ۱۲۳');
      expect(normalizeReceiptNoteInput('abc'), 'abc');
    });

    test('empty or whitespace-only input clears the note', () {
      expect(normalizeReceiptNoteInput(''), '');
      expect(normalizeReceiptNoteInput('   \n\t '), '');
      expect(
        PlansRepository.buildInstallmentPayload(const {'receipt_note': '   '}),
        {'receipt_note': ''},
      );
    });

    test('accepts exactly 500 chars and rejects 501 chars', () {
      final maxNote = 'a' * receiptNoteMaxLength;
      expect(normalizeReceiptNoteInput('  $maxNote  '), maxNote);
      expect(normalizeReceiptNoteInput('a' * 501), isNull);
      expect(normalizeReceiptNoteInput(maxNote), maxNote);
    });

    test('repository payload trims and enforces the same 500-char limit', () {
      expect(
        PlansRepository.buildInstallmentPayload(
          const {'receipt_note': '  کد ۱۲۳  '},
        ),
        {'receipt_note': 'کد ۱۲۳'},
      );
      expect(
        () => PlansRepository.buildInstallmentPayload(
          {'receipt_note': 'x' * 501},
        ),
        throwsArgumentError,
      );
      // A note padded past 500 raw chars but <=500 after trim is allowed.
      final padded = ' ${'b' * 500} ';
      expect(
        PlansRepository.buildInstallmentPayload({'receipt_note': padded}),
        {'receipt_note': 'b' * 500},
      );
    });

    test('repository rejects non-string receipt notes', () {
      expect(
        () => PlansRepository.buildInstallmentPayload(
          const {'receipt_note': 123},
        ),
        throwsArgumentError,
      );
    });
  });
}
