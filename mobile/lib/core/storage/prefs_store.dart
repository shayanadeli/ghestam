import 'package:shared_preferences/shared_preferences.dart';

/// Non-secret UI preferences and read-only data cache.
///
/// MUST NEVER store `login_token`, `ics_token`, `share_token`, PINs, or the
/// Bearer session token (those live in [SecureStore] or memory only).
class PrefsStore {
  PrefsStore(this._prefs);

  final SharedPreferences _prefs;

  static const String _themeKey = 'ui_theme';
  static const String _colorModeKey = 'ui_color_mode';
  static const String _quickBlurKey = 'ui_quick_blur';
  static const String _biometricEnabledKey = 'biometric_enabled';
  static const String _cachePrefix = 'cache_';

  String? get themeId => _prefs.getString(_themeKey);

  Future<void> setThemeId(String id) => _prefs.setString(_themeKey, id);

  String? get colorModeId => _prefs.getString(_colorModeKey);

  Future<void> setColorModeId(String id) => _prefs.setString(_colorModeKey, id);

  bool get quickBlur => _prefs.getBool(_quickBlurKey) ?? false;

  Future<void> setQuickBlur(bool value) => _prefs.setBool(_quickBlurKey, value);

  /// Per-device, non-secret opt-in for local biometric/device-credential lock.
  bool get biometricEnabled => _prefs.getBool(_biometricEnabledKey) ?? false;

  Future<void> setBiometricEnabled(bool value) =>
      _prefs.setBool(_biometricEnabledKey, value);

  /// Reads a non-secret cached JSON string (e.g. last `GET /api/plans`).
  String? readCache(String key) => _prefs.getString('$_cachePrefix$key');

  /// Writes a non-secret cached JSON string. Callers must strip secrets.
  Future<void> writeCache(String key, String json) =>
      _prefs.setString('$_cachePrefix$key', json);

  /// Removes cached API/data mirrors only.
  Future<void> clearAllCache() async {
    final keys = _prefs
        .getKeys()
        .where((key) => key.startsWith(_cachePrefix))
        .toList(growable: false);
    for (final key in keys) {
      await _prefs.remove(key);
    }
  }

  /// Full local wipe used on logout / revoke / session expiry.
  Future<void> clearAll() async {
    for (final key in const [
      _themeKey,
      _colorModeKey,
      _quickBlurKey,
      _biometricEnabledKey,
    ]) {
      await _prefs.remove(key);
    }
    await clearAllCache();
  }
}
