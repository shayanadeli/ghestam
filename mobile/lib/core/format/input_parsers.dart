import '../format/jalali_format.dart';
import 'persian.dart';

/// Normalizes Persian/Arabic digits and optional thousands separators for
/// numeric input fields. Returns `null` for anything that is not a non-negative
/// integer.
int? parseNonNegativeIntInput(String input) {
  var text = toEnglishDigits(input).trim();
  text = text.replaceAll(RegExp(r'[,٬\s\u200c]'), '');
  if (!RegExp(r'^\d+$').hasMatch(text)) return null;
  final value = int.tryParse(text);
  if (value == null || value < 0) return null;
  return value;
}

int? parsePositiveIntInput(String input) {
  final value = parseNonNegativeIntInput(input);
  if (value == null || value <= 0) return null;
  return value;
}

/// Normalizes digits and validates a strict Gregorian `YYYY-MM-DD` date.
String? normalizeIsoDateInput(String input) {
  var text = toEnglishDigits(input).trim();
  text = text.replaceAll('–', '-').replaceAll('—', '-');
  if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(text)) return null;
  final parts = tryParseIsoDate(text);
  if (parts == null) return null;
  return parts.toIsoString();
}

/// Parses comma/space-separated reminder day offsets (0–30), deduped and sorted
/// descending. Empty input yields an empty list; invalid tokens yield `null`.
List<int>? parseRemindDaysInput(String input) {
  final normalized = toEnglishDigits(input).trim();
  if (normalized.isEmpty) return const <int>[];
  final tokens = normalized
      .split(RegExp(r'[،,\s]+'))
      .where((token) => token.isNotEmpty)
      .toList(growable: false);
  if (tokens.isEmpty) return null;
  final days = <int>{};
  for (final token in tokens) {
    if (!RegExp(r'^\d+$').hasMatch(token)) return null;
    final value = int.tryParse(token);
    if (value == null || value < 0 || value > 30) return null;
    days.add(value);
  }
  final list = days.toList()..sort((a, b) => b.compareTo(a));
  return list;
}

/// Parses optional comma/space-separated positive integer amounts.
/// Empty input yields an empty list; invalid tokens yield `null`.
List<int>? parseRemainingAmountsInput(String input) {
  final normalized = toEnglishDigits(input).trim();
  if (normalized.isEmpty) return const <int>[];
  final tokens = normalized
      .split(RegExp(r'[,،\s\n]+'))
      .where((token) => token.isNotEmpty)
      .toList(growable: false);
  if (tokens.isEmpty) return const <int>[];
  final amounts = <int>[];
  for (final token in tokens) {
    final value = parsePositiveIntInput(token);
    if (value == null) return null;
    amounts.add(value);
  }
  return amounts;
}

/// Normalizes Iranian Sayadi IDs: Persian/Arabic digits accepted, common
/// separators (spaces/dashes) removed. Returns `null` when non-empty but not a
/// valid 16-digit ID.
String? normalizeSayadiIdInput(String input) {
  var text = toEnglishDigits(input).trim();
  text = text.replaceAll(RegExp(r'[\s-]'), '');
  if (text.isEmpty) return '';
  if (!RegExp(r'^\d{16}$').hasMatch(text)) return null;
  return text;
}
