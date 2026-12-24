import '../format/persian.dart';

/// Persian validation message for a malformed PIN (matches the API contract).
const String pinFormatErrorMessage = 'رمز باید بین ۴ تا ۸ رقم باشد.';

final RegExp _pinPattern = RegExp(r'^\d{4,8}$');

/// Normalizes Persian/Arabic-Indic digits to ASCII and trims surrounding
/// whitespace. Never logs or otherwise exposes the value.
String normalizePinInput(String raw) => toEnglishDigits(raw).trim();

/// A normalized PIN is valid when it is 4–8 ASCII digits.
bool isValidPinFormat(String raw) =>
    _pinPattern.hasMatch(normalizePinInput(raw));

/// Returns the normalized PIN when valid, otherwise `null`.
String? normalizeValidPin(String raw) {
  final normalized = normalizePinInput(raw);
  return _pinPattern.hasMatch(normalized) ? normalized : null;
}
