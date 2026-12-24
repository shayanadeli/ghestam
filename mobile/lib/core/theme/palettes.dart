import 'package:material_ui/material_ui.dart';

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

/// Exact hex values from `THEME_LIST` in `src/shared/persian.ts`.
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
    lightPrimary: Color(0xFF1F6F5C),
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
