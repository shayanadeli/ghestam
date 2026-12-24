import 'package:shamsi_date/shamsi_date.dart';

import 'persian.dart';

/// Jalali month names, matching `JALALI_MONTH_NAMES` in `src/shared/jalali.ts`.
const List<String> jalaliMonthNames = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
];

/// Date-only Gregorian tuple for `YYYY-MM-DD` strings (never timezone-shifted).
class IsoDateParts {
  const IsoDateParts({
    required this.year,
    required this.month,
    required this.day,
  });

  final int year;
  final int month;
  final int day;

  String toIsoString() {
    final mm = month.toString().padLeft(2, '0');
    final dd = day.toString().padLeft(2, '0');
    return '${year.toString().padLeft(4, '0')}-$mm-$dd';
  }

  @override
  bool operator ==(Object other) =>
      other is IsoDateParts &&
      other.year == year &&
      other.month == month &&
      other.day == day;

  @override
  int get hashCode => Object.hash(year, month, day);

  @override
  String toString() => toIsoString();
}

class JalaliParts {
  const JalaliParts({required this.jy, required this.jm, required this.jd});

  final int jy;
  final int jm;
  final int jd;

  @override
  bool operator ==(Object other) =>
      other is JalaliParts && other.jy == jy && other.jm == jm && other.jd == jd;

  @override
  int get hashCode => Object.hash(jy, jm, jd);
}

enum JalaliDateStyle { long, short, monthYear }

/// Parses a strict Gregorian `YYYY-MM-DD` date without any timezone math.
IsoDateParts? tryParseIsoDate(String value) {
  if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(value)) {
    return null;
  }
  final year = int.parse(value.substring(0, 4));
  final month = int.parse(value.substring(5, 7));
  final day = int.parse(value.substring(8, 10));
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  final probe = DateTime.utc(year, month, day);
  if (probe.year != year || probe.month != month || probe.day != day) {
    return null;
  }
  return IsoDateParts(year: year, month: month, day: day);
}

bool isValidIsoDate(String value) => tryParseIsoDate(value) != null;

IsoDateParts parseIsoDate(String value) {
  final parts = tryParseIsoDate(value);
  if (parts == null) {
    throw FormatException('Invalid ISO date', value);
  }
  return parts;
}

JalaliParts gregorianToJalaliParts(IsoDateParts date) {
  final jalali = Jalali.fromGregorian(
    Gregorian(date.year, date.month, date.day),
  );
  return JalaliParts(jy: jalali.year, jm: jalali.month, jd: jalali.day);
}

JalaliParts gregorianIsoToJalali(String isoDate) =>
    gregorianToJalaliParts(parseIsoDate(isoDate));

String jalaliMonthName(int jm) =>
    (jm >= 1 && jm <= 12) ? jalaliMonthNames[jm - 1] : '';

/// Month label: Persian month name + Persian-digit Jalali year (e.g. `دی ۱۴۰۵`).
String formatJalaliMonthLabel(int jy, int jm) =>
    '${jalaliMonthName(jm)} ${toPersianDigits(jy)}';

/// Formats a `YYYY-MM-DD` due date using date-only arithmetic.
String formatJalaliDate(
  String isoDate, {
  JalaliDateStyle style = JalaliDateStyle.long,
}) {
  final j = gregorianIsoToJalali(isoDate);
  final monthName = jalaliMonthName(j.jm);
  switch (style) {
    case JalaliDateStyle.short:
      final mm = j.jm.toString().padLeft(2, '0');
      final dd = j.jd.toString().padLeft(2, '0');
      return toPersianDigits('${j.jy}/$mm/$dd');
    case JalaliDateStyle.monthYear:
      return formatJalaliMonthLabel(j.jy, j.jm);
    case JalaliDateStyle.long:
      return '${toPersianDigits(j.jd)} $monthName ${toPersianDigits(j.jy)}';
  }
}

/// Current Tehran calendar date (`YYYY-MM-DD`). Iran is UTC+03:30 (no DST).
String tehranTodayIso({DateTime? now}) {
  final utc = (now ?? DateTime.now()).toUtc();
  final tehran = utc.add(const Duration(hours: 3, minutes: 30));
  final y = tehran.year.toString().padLeft(4, '0');
  final m = tehran.month.toString().padLeft(2, '0');
  final d = tehran.day.toString().padLeft(2, '0');
  return '$y-$m-$d';
}
