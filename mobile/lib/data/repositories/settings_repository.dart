import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../models/json_helpers.dart';
import '../models/user.dart';

/// Settings, link regeneration, and profile endpoints (§5.7–5.9).
class SettingsRepository {
  SettingsRepository({required this.client});

  final ApiClient client;

  static const Set<String> _allowedKeys = {
    'theme',
    'color_mode',
    'name',
    'monthly_income',
    'remind_days',
    'remind_hour',
    'weekly_summary',
    'overdue_reminder',
  };

  Future<User> updateSettings(Map<String, dynamic> payload) async {
    final clean = <String, dynamic>{};
    for (final entry in payload.entries) {
      if (!_allowedKeys.contains(entry.key)) continue;
      final value = entry.value;
      if (value == null) {
        // Only `monthly_income` accepts explicit null to clear the value.
        if (entry.key == 'monthly_income') clean[entry.key] = null;
        continue;
      }
      if (entry.key == 'monthly_income' && value is num) {
        clean[entry.key] = value.toInt();
      } else if (entry.key == 'remind_hour' && value is num) {
        clean[entry.key] = value.toInt();
      } else if (entry.key == 'remind_days' && value is List) {
        clean[entry.key] =
            value.whereType<int>().toList(growable: false);
      } else {
        clean[entry.key] = value;
      }
    }
    final data = await client.patchJson('/api/settings', body: clean);
    return User.fromJson(asJsonMap(data['user']));
  }

  /// `POST /api/login-link/regenerate` per `docs/API_CONTRACT.md` §5.9.
  Future<String> regenerateLoginLink() async {
    final data = await client.postJson(
      '/api/login-link/regenerate',
      body: const <String, dynamic>{},
    );
    final token = asString(data['login_token']);
    if (token.isEmpty) {
      throw const ApiError(
        code: ApiErrorCodes.unknown,
        message: 'پاسخ سرور نامعتبر بود. لطفاً دوباره تلاش کنید.',
      );
    }
    return token;
  }

  /// `POST /api/ics/regenerate` per `docs/API_CONTRACT.md` §5.9.
  Future<String> regenerateIcsLink() async {
    final data = await client.postJson(
      '/api/ics/regenerate',
      body: const <String, dynamic>{},
    );
    final token = asString(data['ics_token']);
    if (token.isEmpty) {
      throw const ApiError(
        code: ApiErrorCodes.unknown,
        message: 'پاسخ سرور نامعتبر بود. لطفاً دوباره تلاش کنید.',
      );
    }
    return token;
  }
}
