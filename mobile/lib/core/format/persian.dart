/// Persian digits and Toman formatting mirrored from `src/shared/persian.ts`.
library;

const List<String> persianDigits = [
  '۰',
  '۱',
  '۲',
  '۳',
  '۴',
  '۵',
  '۶',
  '۷',
  '۸',
  '۹',
];

/// Replaces ASCII digits with Persian digits.
String toPersianDigits(Object? input) {
  final text = '$input';
  final buffer = StringBuffer();
  for (final rune in text.runes) {
    if (rune >= 0x30 && rune <= 0x39) {
      buffer.write(persianDigits[rune - 0x30]);
    } else {
      buffer.writeCharCode(rune);
    }
  }
  return buffer.toString();
}

/// Converts Persian (U+06F0–U+06F9) and Arabic-Indic (U+0660–U+0669) digits
/// to ASCII digits.
String toEnglishDigits(String input) {
  final buffer = StringBuffer();
  for (final rune in input.runes) {
    if (rune >= 0x06F0 && rune <= 0x06F9) {
      buffer.write(rune - 0x06F0);
    } else if (rune >= 0x0660 && rune <= 0x0669) {
      buffer.write(rune - 0x0660);
    } else {
      buffer.writeCharCode(rune);
    }
  }
  return buffer.toString();
}

String _groupThousands(String asciiInteger) {
  final negative = asciiInteger.startsWith('-');
  final digits = negative ? asciiInteger.substring(1) : asciiInteger;
  final buffer = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 == 0) {
      buffer.write(',');
    }
    buffer.write(digits[i]);
  }
  return negative ? '-$buffer' : buffer.toString();
}

/// Rounds and formats an integer value with US-style grouping and Persian digits.
String formatNumberFa(int value) {
  return toPersianDigits(_groupThousands(value.toString()));
}

/// Formats Toman amounts; Quick Blur masks every amount as `•••,••• تومان`.
String formatToman(int amount, {bool blurred = false}) {
  if (blurred) {
    return '•••,••• تومان';
  }
  return '${formatNumberFa(amount)} تومان';
}
