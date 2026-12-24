import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/features/analytics/jalali_math.dart';

/// Parity tests mirroring `src/shared/jalali.ts` outputs (generated from
/// `jalaali-js` / `tests/shared.test.ts` fixtures).
void main() {
  group('shiftJalaliYearMonth parity', () {
    test('shifts across year boundaries and keeps month within 1..12', () {
      expect(
        shiftJalaliYearMonth(1405, 12, 1),
        const JalaliYearMonth(1406, 1),
      );
      expect(
        shiftJalaliYearMonth(1405, 1, -1),
        const JalaliYearMonth(1404, 12),
      );
      expect(
        shiftJalaliYearMonth(1405, 5, 0),
        const JalaliYearMonth(1405, 5),
      );
      expect(
        shiftJalaliYearMonth(1405, 5, 24),
        const JalaliYearMonth(1407, 5),
      );
      expect(
        shiftJalaliYearMonth(1405, 1, -24),
        const JalaliYearMonth(1403, 1),
      );
      expect(
        shiftJalaliYearMonth(1403, 12, -12),
        const JalaliYearMonth(1402, 12),
      );
      expect(
        shiftJalaliYearMonth(1406, 1, -1),
        const JalaliYearMonth(1405, 12),
      );
    });

    test('builds the 12-month window across a Jalali year rollover', () {
      final months = [
        for (var i = 0; i < 12; i++) shiftJalaliYearMonth(1405, 10, i),
      ];
      expect(months, const [
        JalaliYearMonth(1405, 10),
        JalaliYearMonth(1405, 11),
        JalaliYearMonth(1405, 12),
        JalaliYearMonth(1406, 1),
        JalaliYearMonth(1406, 2),
        JalaliYearMonth(1406, 3),
        JalaliYearMonth(1406, 4),
        JalaliYearMonth(1406, 5),
        JalaliYearMonth(1406, 6),
        JalaliYearMonth(1406, 7),
        JalaliYearMonth(1406, 8),
        JalaliYearMonth(1406, 9),
      ]);
    });
  });

  group('Jalali conversion and month length parity', () {
    test('clamps Jalali days to month length with leap/non-leap Esfand', () {
      expect(jalaliMonthLength(1403, 12), 30); // 1403 leap
      expect(jalaliMonthLength(1404, 12), 29); // 1404 common
      expect(jalaliMonthLength(1405, 12), 29); // 1405 common

      expect(jalaliToGregorianIso(1403, 12, 30), '2025-03-20');
      expect(jalaliToGregorianIso(1404, 12, 29), '2026-03-20');
      expect(jalaliToGregorianIso(1405, 12, 29), '2027-03-20');
      expect(jalaliToGregorianIso(1405, 12, 30), '2027-03-20');
      expect(jalaliToGregorianIso(1405, 7, 1), '2026-09-23');
      expect(jalaliToGregorianIso(1405, 10, 1), '2026-12-22');
    });

    test('date-only helpers match shared engine keys and day counts', () {
      expect(jalaliMonthKeyForIso('2026-12-22'), '1405-10');
      expect(jalaliMonthKeyForIso('2027-03-21'), '1406-01');
      expect(getJalaliMonthKey(1406, 1), '1406-01');
      expect(diffDaysIso('2026-12-22', '2027-03-21'), 89);
      expect(diffDaysIso('2027-03-21', '2026-12-22'), -89);
    });
  });

  group('addJalaliMonths parity', () {
    test('keeps anchor day and clamps 31 -> 30 across Mehr/Aban', () {
      expect(addJalaliMonths('2026-12-22', 1), '2027-01-21');
      // Shahrivar 31 (1403-06-31) + 1 month -> Mehr 1403 day 30.
      expect(addJalaliMonths('2024-09-21', 1), '2024-10-21');
      expect(addJalaliMonths('2024-09-21', 2), '2024-11-20');
      final mehr = gregorianIsoToJalali(addJalaliMonths('2024-09-21', 1));
      expect((mehr.jy, mehr.jm, mehr.jd), (1403, 7, 30));
    });

    test('clamps anchor day 31 into leap/non-leap Esfand 29/30', () {
      // Shahrivar 31 + 6 months -> Esfand 1403 (leap, 30 days).
      expect(addJalaliMonths('2024-09-21', 6), '2025-03-20');
      // Shahrivar 31 + 18 months -> Esfand 1404 (common, 29 days).
      expect(addJalaliMonths('2024-09-21', 18), '2026-03-20');
      // Shahrivar 1404 + 6 months -> Esfand 1404 day 29.
      expect(addJalaliMonths('2025-09-22', 6), '2026-03-20');
    });

    test('handles Esfand 30/29 anchor across leap boundaries and negatives', () {
      // Esfand 30, 1403 (leap) + 1 month -> Farvardin 1404 day 30.
      expect(addJalaliMonths('2025-03-20', 1), '2025-04-19');
      // Esfand 30, 1403 + 12 months -> Esfand 1404 only has 29 days.
      expect(addJalaliMonths('2025-03-20', 12), '2026-03-20');
      expect(addJalaliMonths('2025-03-20', -1), '2025-02-18');
      expect(addJalaliMonths('2025-03-20', -12), '2024-03-19');
      expect(addJalaliMonths('2027-03-21', -1), '2027-02-20');
      expect(addJalaliMonths('2026-12-22', 0), '2026-12-22');
    });

    test('explicit anchorDay overrides the start day', () {
      expect(addJalaliMonths('2026-09-23', 1, 31), '2026-11-21');
      final aban = gregorianIsoToJalali('2026-11-21');
      expect((aban.jy, aban.jm, aban.jd), (1405, 8, 30));
      expect(addJalaliMonths('2026-12-22', 1, 31), '2027-02-19');
      final bahman = gregorianIsoToJalali('2027-02-19');
      expect((bahman.jy, bahman.jm, bahman.jd), (1405, 11, 30));
    });
  });

  group('generateInstallmentDates parity', () {
    test('matches shared fixtures for monthly and bimonthly intervals', () {
      expect(generateInstallmentDates('2026-09-23', 4, 1), [
        '2026-09-23',
        '2026-10-23',
        '2026-11-22',
        '2026-12-22',
      ]);
      expect(generateInstallmentDates('2026-09-23', 4, 2), [
        '2026-09-23',
        '2026-11-22',
        '2027-01-21',
        '2027-03-21',
      ]);
      expect(generateInstallmentDates('2026-09-23', 0, 1), isEmpty);
      expect(generateInstallmentDates('2026-09-23', 3), [
        '2026-09-23',
        '2026-10-23',
        '2026-11-22',
      ]);
    });

    test('matches server output for every interval 1..12 with day-31 anchor',
        () {
      const firstDue = '2024-09-21'; // 1403-06-31
      const expectedByInterval = <int, List<String>>{
        1: ['2024-09-21', '2024-10-21', '2024-11-20'],
        2: ['2024-09-21', '2024-11-20', '2025-01-19'],
        3: ['2024-09-21', '2024-12-20', '2025-03-20'],
        4: ['2024-09-21', '2025-01-19', '2025-05-21'],
        5: ['2024-09-21', '2025-02-18', '2025-07-22'],
        6: ['2024-09-21', '2025-03-20', '2025-09-22'],
        7: ['2024-09-21', '2025-04-20', '2025-11-21'],
        8: ['2024-09-21', '2025-05-21', '2026-01-20'],
        9: ['2024-09-21', '2025-06-21', '2026-03-20'],
        10: ['2024-09-21', '2025-07-22', '2026-05-21'],
        11: ['2024-09-21', '2025-08-22', '2026-07-22'],
        12: ['2024-09-21', '2025-09-22', '2026-09-22'],
      };
      for (var interval = 1; interval <= 12; interval++) {
        expect(
          generateInstallmentDates(firstDue, 3, interval),
          expectedByInterval[interval],
          reason: 'interval $interval months',
        );
      }
    });

    test('matches leap/non-leap Esfand stepping with yearly interval', () {
      expect(generateInstallmentDates('2025-03-20', 4, 12), [
        '2025-03-20',
        '2026-03-20',
        '2027-03-20',
        '2028-03-19',
      ]);
      expect(generateInstallmentDates('2026-03-20', 4, 12), [
        '2026-03-20',
        '2027-03-20',
        '2028-03-19',
        '2029-03-19',
      ]);
    });
  });
}
