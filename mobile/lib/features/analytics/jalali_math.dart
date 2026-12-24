import 'package:shamsi_date/shamsi_date.dart';

import '../../core/format/jalali_format.dart';

export '../../core/format/jalali_format.dart'
    show
        formatJalaliDate,
        formatJalaliMonthLabel,
        gregorianIsoToJalali,
        isValidIsoDate,
        jalaliMonthName,
        parseIsoDate,
        tehranTodayIso,
        tryParseIsoDate;

/// Jalali `(year, month)` pair mirroring `shiftJalaliYearMonth` in
/// `src/shared/jalali.ts`.
class JalaliYearMonth {
  const JalaliYearMonth(this.jy, this.jm);

  final int jy;
  final int jm;

  @override
  bool operator ==(Object other) =>
      other is JalaliYearMonth && other.jy == jy && other.jm == jm;

  @override
  int get hashCode => Object.hash(jy, jm);

  @override
  String toString() => '$jy-${jm.toString().padLeft(2, '0')}';
}

String _pad2(int n) => n.toString().padLeft(2, '0');

/// Number of days in Jalali month `jm` of year `jy` (Esfand 29 or 30 based on
/// the leap-year rule, identical to `jalaali-js` `jalaaliMonthLength`).
int jalaliMonthLength(int jy, int jm) => Jalali(jy, jm, 1).monthLength;

/// Shifts a Jalali year-month by `deltaMonths`, mirroring
/// `shiftJalaliYearMonth` in `src/shared/jalali.ts`.
JalaliYearMonth shiftJalaliYearMonth(int jy, int jm, int deltaMonths) {
  final totalMonths = jy * 12 + (jm - 1) + deltaMonths;
  final nextJy = totalMonths >= 0
      ? totalMonths ~/ 12
      : -((-totalMonths + 11) ~/ 12);
  final nextJm = (((totalMonths % 12) + 12) % 12) + 1;
  return JalaliYearMonth(nextJy, nextJm);
}

/// Converts a Jalali date to Gregorian ISO `YYYY-MM-DD`, clamping the day to
/// the target month length (mirrors `jalaliToGregorianIso`).
String jalaliToGregorianIso(int jy, int jm, int jd) {
  final maxDay = jalaliMonthLength(jy, jm);
  final clampedDay = jd.clamp(1, maxDay).toInt();
  final g = Jalali(jy, jm, clampedDay).toGregorian();
  return '${g.year.toString().padLeft(4, '0')}-${_pad2(g.month)}-${_pad2(g.day)}';
}

/// Adds Jalali months while keeping `anchorDay` (or the start day-of-month)
/// when possible, clamping to the target month length (31→30 and leap/non-leap
/// Esfand 29/30). Mirrors `addJalaliMonths`.
String addJalaliMonths(String startIso, int monthsToAdd, [int? anchorDay]) {
  final start = gregorianIsoToJalali(startIso);
  final desiredDay = anchorDay ?? start.jd;
  final shifted = shiftJalaliYearMonth(start.jy, start.jm, monthsToAdd);
  return jalaliToGregorianIso(shifted.jy, shifted.jm, desiredDay);
}

/// Generates `count` installment due dates spaced by `intervalMonths`, using
/// the first due date's Jalali day as the anchor (mirrors
/// `generateInstallmentDates`).
List<String> generateInstallmentDates(
  String firstDueIso,
  int count, [
  int intervalMonths = 1,
]) {
  final anchor = gregorianIsoToJalali(firstDueIso);
  final dates = <String>[];
  for (var i = 0; i < count; i++) {
    dates.add(addJalaliMonths(firstDueIso, i * intervalMonths, anchor.jd));
  }
  return dates;
}

/// `YYYY-MM` key for a Jalali year-month (mirrors `getJalaliMonthKey`).
String getJalaliMonthKey(int jy, int jm) => '$jy-${_pad2(jm)}';

/// `YYYY-MM` Jalali month key for a Gregorian ISO date.
String jalaliMonthKeyForIso(String isoDate) {
  final j = gregorianIsoToJalali(isoDate);
  return getJalaliMonthKey(j.jy, j.jm);
}

/// Whole days from `fromIso` to `toIso` (positive when `toIso` is later),
/// date-only without timezone shifts (mirrors `diffDaysIso`).
int diffDaysIso(String fromIso, String toIso) {
  final a = parseIsoDate(fromIso);
  final b = parseIsoDate(toIso);
  final msA = DateTime.utc(a.year, a.month, a.day).millisecondsSinceEpoch;
  final msB = DateTime.utc(b.year, b.month, b.day).millisecondsSinceEpoch;
  return ((msB - msA) / 86400000).round();
}

/// Adds whole days to a Gregorian ISO date without timezone math.
String addDaysIso(String iso, int days) {
  final p = parseIsoDate(iso);
  final d = DateTime.utc(p.year, p.month, p.day + days);
  return '${d.year.toString().padLeft(4, '0')}-${_pad2(d.month)}-${_pad2(d.day)}';
}
