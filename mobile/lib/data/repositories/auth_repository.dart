import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../../core/storage/secure_store.dart';
import '../models/json_helpers.dart';
import '../models/user.dart';

class AuthResult {
  const AuthResult({
    required this.token,
    required this.expiresAt,
    required this.user,
  });

  final String token;
  final DateTime expiresAt;
  final User user;
}

/// Bearer authentication against `POST /api/auth/token`, `GET /api/me`,
/// rotation and `POST /api/auth/revoke` (see `docs/API_CONTRACT.md` §2).
class AuthRepository {
  AuthRepository({
    required this.client,
    required this.secureStore,
  });

  final ApiClient client;
  final SecureStore secureStore;

  static final RegExp _tokenPattern =
      RegExp(r'^[a-f0-9]{32,}$', caseSensitive: false);
  static final RegExp _loginPathPattern =
      RegExp(r'^/u/([a-fA-F0-9]{32,})/?$');

  /// Accepts either a raw login token (`^[a-f0-9]{32,}$`, case-insensitive)
  /// or a pasted permanent login URL `https://host/u/<token>`.
  /// Returns the extracted token or `null` when the input is invalid.
  static String? extractLoginToken(String input) {
    final trimmed = input.trim();
    if (trimmed.isEmpty) return null;

    if (_tokenPattern.hasMatch(trimmed)) {
      return trimmed;
    }

    final uri = Uri.tryParse(trimmed);
    if (uri == null || !uri.hasScheme) return null;
    final scheme = uri.scheme.toLowerCase();
    if (scheme != 'http' && scheme != 'https') return null;

    final match = _loginPathPattern.firstMatch(uri.path);
    return match?.group(1);
  }

  /// Exchanges the permanent `login_token` for a Bearer session.
  /// Throws [ApiError] with `INVALID_TOKEN` locally for malformed input
  /// (no network call), or the server error for `INVALID_CREDENTIALS` etc.
  Future<AuthResult> exchangeLoginToken(String input) async {
    final token = extractLoginToken(input);
    if (token == null) {
      throw const ApiError(
        code: ApiErrorCodes.invalidToken,
        message: 'لینک یا کد ورود نامعتبر است. لطفاً لینک دائمی ورود را دوباره کپی کنید.',
      );
    }
    return _exchange(<String, dynamic>{'login_token': token});
  }

  /// Optional one-time `auth_token` exchange.
  Future<AuthResult> exchangeOneTimeToken(String authToken) async {
    final trimmed = authToken.trim();
    if (trimmed.isEmpty) {
      throw const ApiError(
        code: ApiErrorCodes.invalidToken,
        message: 'کد ورود یک‌بارمصرف نامعتبر است.',
      );
    }
    return _exchange(<String, dynamic>{'auth_token': trimmed});
  }

  Future<AuthResult> _exchange(Map<String, dynamic> body) async {
    // Public endpoint: never attach an existing Bearer header here.
    final data = await client.postJson(
      '/api/auth/token',
      body: body,
      authenticated: false,
    );
    return _persistExchange(data);
  }

  Future<AuthResult> _persistExchange(Map<String, dynamic> data) async {
    final token = asString(data['token']);
    final expiresAt = parseUtcTimestampOrNull(data['expires_at']);
    if (token.isEmpty || expiresAt == null) {
      throw const ApiError(
        code: ApiErrorCodes.unknown,
        message: 'پاسخ سرور نامعتبر بود. لطفاً دوباره تلاش کنید.',
      );
    }
    final user = User.fromJson(asJsonMap(data['user']));
    await secureStore.writeSession(
      AuthSession(token: token, expiresAt: expiresAt),
    );
    return AuthResult(token: token, expiresAt: expiresAt, user: user);
  }

  Future<User> fetchMe() async {
    final data = await client.getJson('/api/me');
    return User.fromJson(asJsonMap(data['user']));
  }

  /// Rotates the session when `expires_at` is within [threshold] (30 days).
  /// Non-fatal: any failure keeps the existing token valid.
  Future<bool> rotateTokenIfNeeded({
    Duration threshold = const Duration(days: 30),
  }) async {
    final session = await secureStore.readSession();
    if (session == null) return false;
    final now = DateTime.now().toUtc();
    if (session.isExpired(now) || session.timeUntilExpiry(now) > threshold) {
      return false;
    }
    try {
      // Empty body + current Bearer rotates; old token stays valid.
      final data = await client.postJson(
        '/api/auth/token',
        body: const <String, dynamic>{},
      );
      await _persistExchange(data);
      return true;
    } catch (_) {
      return false;
    }
  }

  /// Revokes the current session server-side, then ALWAYS wipes local secrets.
  /// Offline errors and `401` (already revoked/expired) are treated as success.
  Future<void> revoke() async {
    try {
      await client.postJson('/api/auth/revoke');
    } catch (_) {
      // Offline or already-revoked: local wipe must still succeed.
    } finally {
      await secureStore.clear();
    }
  }
}
