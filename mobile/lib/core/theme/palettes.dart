import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

/// Shared on-color tokens used by [buildAppTheme].
const Color appLightOnSurface = Color(0xFF1F2328);
const Color appDarkOnSurface = Color(0xFFE8E6E1);
const Color appLightOnPrimary = Colors.white;
const Color appDarkOnPrimary = Color(0xFF12161D);

/// WCAG relative luminance for an sRGB [Color].
double relativeLuminance(Color color) {
  double linearize(double channel) {
    if (channel <= 0.03928) return channel / 12.92;
    return math.pow((channel + 0.055) / 1.055, 2.4).toDouble();
  }

  return 0.2126 * linearize(color.r) +
      0.7152 * linearize(color.g) +
      0.0722 * linearize(color.b);
}

/// WCAG contrast ratio between [foreground] and [background] (1.0 to 21.0).
double contrastRatio(Color foreground, Color background) {
  final a = relativeLuminance(foreground);
  final b = relativeLuminance(background);
  final lighter = math.max(a, b);
  final darker = math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/// Composites a translucent foreground over an opaque background.
Color blendOver(Color foreground, Color background) =>
    Color.alphaBlend(foreground, background);

/// Mirrors `ThemeId` in `src/shared/types.ts`.
enum AppPaletteId {
  navy,
  green,
  teal,
  graphite;

  static AppPaletteId fromApi(String? value) {
    return switch (value) {
      'green' => AppPaletteId.green,
      'teal' => AppPaletteId.teal,
      'graphite' => AppPaletteId.graphite,
      _ => AppPaletteId.navy,
    };
  }
}

/// Mirrors `ColorMode` in `src/shared/types.ts`.
enum AppColorMode {
  auto,
  light,
  dark;

  static AppColorMode fromApi(String? value) {
    return switch (value) {
      'light' => AppColorMode.light,
      'dark' => AppColorMode.dark,
      _ => AppColorMode.auto,
    };
  }

  String get labelFa => switch (this) {
    AppColorMode.auto => 'خودکار',
    AppColorMode.light => 'روشن',
    AppColorMode.dark => 'تیره',
  };
}

class PaletteInfo {
  const PaletteInfo({
    required this.id,
    required this.label,
    required this.swatch,
    required this.lightBg,
    required this.lightPrimary,
    required this.darkBg,
    required this.darkPrimary,
  });

  final AppPaletteId id;
  final String label;
  final Color swatch;
  final Color lightBg;
  final Color lightPrimary;
  final Color darkBg;
  final Color darkPrimary;
}

/// Palette identities mirror `THEME_LIST` in `src/shared/persian.ts`.
/// Foreground shades are tuned slightly where needed to keep WCAG AA contrast
/// for text, buttons, and tinted badges without changing the brand identity.
const List<PaletteInfo> themeList = [
  PaletteInfo(
    id: AppPaletteId.navy,
    label: 'سرمه‌ای',
    swatch: Color(0xFF2A4365),
    lightBg: Color(0xFFF5F3EE),
    lightPrimary: Color(0xFF2A4365),
    darkBg: Color(0xFF12161D),
    darkPrimary: Color(0xFF7FA3D1),
  ),
  PaletteInfo(
    id: AppPaletteId.green,
    label: 'سبز',
    swatch: Color(0xFF1F6F5C),
    lightBg: Color(0xFFF5F2EC),
    // Darkened from #1F6F5C so tinted badges clear WCAG AA 4.5:1.
    lightPrimary: Color(0xFF1C6857),
    darkBg: Color(0xFF171816),
    darkPrimary: Color(0xFF45A088),
  ),
  PaletteInfo(
    id: AppPaletteId.teal,
    label: 'فیروزه‌ای',
    swatch: Color(0xFF1B6B73),
    lightBg: Color(0xFFF4F2ED),
    lightPrimary: Color(0xFF1B6B73),
    darkBg: Color(0xFF141A1B),
    darkPrimary: Color(0xFF4DB0B8),
  ),
  PaletteInfo(
    id: AppPaletteId.graphite,
    label: 'گرافیت',
    swatch: Color(0xFF2C3033),
    lightBg: Color(0xFFF3F2EF),
    lightPrimary: Color(0xFF2C3033),
    darkBg: Color(0xFF121314),
    darkPrimary: Color(0xFFE8E6E1),
  ),
];

PaletteInfo paletteFor(AppPaletteId id) {
  for (final palette in themeList) {
    if (palette.id == id) {
      return palette;
    }
  }
  return themeList.first;
}
