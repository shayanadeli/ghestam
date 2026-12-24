/// Application-wide configuration.
class ApiConfig {
  ApiConfig._();

  /// Production API base URL; override with
  /// `--dart-define=API_BASE_URL=http://127.0.0.1:8787` for local dev.
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://ghestam.wandering-queen-6be1.workers.dev',
  );

  /// Canonical in-app legal document URLs.
  static const String privacyPolicyUrl = '$baseUrl/privacy';
  static const String termsUrl = '$baseUrl/terms';

  /// Canonical Telegram support handle.
  static const String supportTelegram = '@ghestmbot';

  /// User-visible app version (keep in sync with pubspec.yaml).
  static const String appVersion = '2.0.0';
}
