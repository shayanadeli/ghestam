/// Application-wide configuration.
class ApiConfig {
  ApiConfig._();

  /// Production API base URL; override with
  /// `--dart-define=API_BASE_URL=http://127.0.0.1:8787` for local dev.
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://ghestam.wandering-queen-6be1.workers.dev',
  );
}
