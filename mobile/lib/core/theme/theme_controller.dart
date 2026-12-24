import 'package:material_ui/material_ui.dart';

import '../storage/prefs_store.dart';
import 'palettes.dart';

/// Holds palette, color mode and Quick Blur state; persists non-secret prefs.
class ThemeController extends ChangeNotifier {
  ThemeController(this._prefs)
      : _paletteId = AppPaletteId.fromApi(_prefs.themeId),
        _colorMode = AppColorMode.fromApi(_prefs.colorModeId),
        _quickBlur = _prefs.quickBlur;

  final PrefsStore _prefs;

  AppPaletteId _paletteId;
  AppColorMode _colorMode;
  bool _quickBlur;

  AppPaletteId get paletteId => _paletteId;
  AppColorMode get colorMode => _colorMode;
  bool get quickBlur => _quickBlur;
  PaletteInfo get palette => paletteFor(_paletteId);

  ThemeMode get themeMode => switch (_colorMode) {
        AppColorMode.light => ThemeMode.light,
        AppColorMode.dark => ThemeMode.dark,
        AppColorMode.auto => ThemeMode.system,
      };

  ThemeData get lightTheme => buildAppTheme(palette, Brightness.light);

  ThemeData get darkTheme => buildAppTheme(palette, Brightness.dark);

  Future<void> setPalette(AppPaletteId id) async {
    if (_paletteId == id) return;
    _paletteId = id;
    notifyListeners();
    await _prefs.setThemeId(id.name);
  }

  Future<void> setColorMode(AppColorMode mode) async {
    if (_colorMode == mode) return;
    _colorMode = mode;
    notifyListeners();
    await _prefs.setColorModeId(mode.name);
  }

  Future<void> toggleQuickBlur() async {
    _quickBlur = !_quickBlur;
    notifyListeners();
    await _prefs.setQuickBlur(_quickBlur);
  }

  /// Applies server-side settings from `GET /api/me` / token response.
  Future<void> applyFromUser({required String? theme, required String? colorMode}) async {
    await setPalette(AppPaletteId.fromApi(theme));
    await setColorMode(AppColorMode.fromApi(colorMode));
  }

  Future<void> resetToDefaults() async {
    _paletteId = AppPaletteId.navy;
    _colorMode = AppColorMode.auto;
    _quickBlur = false;
    notifyListeners();
  }
}

ThemeData buildAppTheme(PaletteInfo palette, Brightness brightness) {
  final isDark = brightness == Brightness.dark;
  final background = isDark ? palette.darkBg : palette.lightBg;
  final primary = isDark ? palette.darkPrimary : palette.lightPrimary;
  final onSurface =
      isDark ? const Color(0xFFE8E6E1) : const Color(0xFF1F2328);

  final scheme = ColorScheme.fromSeed(
    seedColor: primary,
    brightness: brightness,
  ).copyWith(
    primary: primary,
    onPrimary: isDark ? const Color(0xFF12161D) : Colors.white,
    surface: background,
    onSurface: onSurface,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    fontFamily: 'Vazirmatn',
    colorScheme: scheme,
    scaffoldBackgroundColor: background,
    appBarTheme: AppBarTheme(
      backgroundColor: background,
      foregroundColor: onSurface,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: true,
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
      ),
      margin: EdgeInsets.zero,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide.none,
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(14),
        borderSide: BorderSide(color: primary, width: 1.5),
      ),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(50),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
        ),
        textStyle: const TextStyle(
          fontFamily: 'Vazirmatn',
          fontWeight: FontWeight.w700,
          fontSize: 15,
        ),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: background,
      indicatorColor: primary.withValues(alpha: 0.16),
      elevation: 0,
      labelTextStyle: WidgetStatePropertyAll(
        TextStyle(
          fontFamily: 'Vazirmatn',
          fontSize: 12,
          fontWeight: FontWeight.w500,
          color: onSurface,
        ),
      ),
    ),
    snackBarTheme: const SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      contentTextStyle: TextStyle(fontFamily: 'Vazirmatn'),
    ),
  );
}
