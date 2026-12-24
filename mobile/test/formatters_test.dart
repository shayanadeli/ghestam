import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/format/jalali_format.dart';
import 'package:ghestam_mobile/core/format/persian.dart';

void main() {
  group('digits', () {
    test('toPersianDigits converts ASCII digits (string and int input)', () {
      expect(toPersianDigits('1405'), '۱۴۰۵');
      expect(toPersianDigits(2500000), '۲۵۰۰۰۰۰');
      expect(toPersianDigits('دی 1405'), 'دی ۱۴۰۵');
      expect(toPersianDigits('no digits'), 'no digits');
    });

    test('toEnglishDigits converts Persian digits', () {
      expect(toEnglishDigits('۱۴۰۵'), '1405');
      expect(toEnglishDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
      expect(toEnglishDigits('سلام ۱۲۳'), 'سلام 123');
    });

    test('toEnglishDigits converts Arabic-Indic digits', () {
      expect(toEnglishDigits('١٢٣٤٥٦٧٨٩٠'), '1234567890');
      expect(toEnglishDigits('۶۵ ٤٣'), '65 43');
    });
  });

  group('formatNumberFa', () {
    test('groups thousands and converts to Persian digits', () {
      expect(formatNumberFa(0), '۰');
      expect(formatNumberFa(999), '۹۹۹');
      expect(formatNumberFa(1000), '۱,۰۰۰');
      expect(formatNumberFa(2500000), '۲,۵۰۰,۰۰۰');
      expect(formatNumberFa(1234567890), '۱,۲۳۴,۵۶۷,۸۹۰');
    });
  });

  group('formatToman', () {
    test('formats normal amounts with Persian digits and Toman suffix', () {
      expect(formatToman(0), '۰ تومان');
      expect(formatToman(2500000), '۲,۵۰۰,۰۰۰ تومان');
      expect(formatToman(1349000), '۱,۳۴۹,۰۰۰ تومان');
    });

    test('Quick Blur masks every amount with the exact masked pattern', () {
      expect(formatToman(2500000, blurred: true), '•••,••• تومان');
      expect(formatToman(0, blurred: true), '•••,••• تومان');
      expect(formatToman(999999999, blurred: true), '•••,••• تومان');
    });
  });

  group('Jalali date helpers (date-only, no timezone shift)', () {
    test('parses strict YYYY-MM-DD values', () {
      expect(
        tryParseIsoDate('2027-03-21'),
        const IsoDateParts(year: 2027, month: 3, day: 21),
      );
      expect(tryParseIsoDate('2026-02-29'), isNull); // not a leap year
      expect(tryParseIsoDate('2024-02-29'), isNotNull);
      expect(tryParseIsoDate('2026-9-23'), isNull);
      expect(tryParseIsoDate('2026-09-23T00:00:00Z'), isNull);
      expect(tryParseIsoDate(''), isNull);
    });

    test('formats long Jalali date matching contract example', () {
      expect(formatJalaliDate('2027-03-21'), '۱ فروردین ۱۴۰۶');
    });

    test('formats short and monthYear styles', () {
      expect(
        formatJalaliDate('2026-12-23', style: JalaliDateStyle.long),
        '۲ دی ۱۴۰۵',
      );
      expect(
        formatJalaliDate('2026-12-23', style: JalaliDateStyle.short),
        '۱۴۰۵/۱۰/۰۲',
      );
      expect(
        formatJalaliDate('2026-12-23', style: JalaliDateStyle.monthYear),
        'دی ۱۴۰۵',
      );
      expect(formatJalaliMonthLabel(1406, 1), 'فروردین ۱۴۰۶');
    });

    test('handles Jalali day clamping across months (31st -> 30th/29th)', () {
      // 1405-06-31 is a valid Jalali day; month 7 has 30 days.
      // 2026-09-22 == 1405-06-31.
      final start = gregorianIsoToJalali('2026-09-22');
      expect(start, const JalaliParts(jy: 1405, jm: 6, jd: 31));
      expect(formatJalaliDate('2026-10-22'), '۳۰ مهر ۱۴۰۵');
    });

    test('tehranTodayIso rolls over at UTC+03:30', () {
      expect(
        tehranTodayIso(now: DateTime.utc(2026, 12, 24, 20, 29)),
        '2026-12-24',
      );
      expect(
        tehranTodayIso(now: DateTime.utc(2026, 12, 24, 20, 30)),
        '2026-12-25',
      );
    });
  });
}
