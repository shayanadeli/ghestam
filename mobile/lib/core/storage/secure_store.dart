import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// In-memory representation of the persisted API session.
/// Only `token` and `expires_at` are ever stored in OS secure storage.
class AuthSession {
  const AuthSession({required this.token, required this.expiresAt});

  final String token;

  /// UTC expiry timestamp returned by `POST /api/auth/token`.
  final DateTime expiresAt;

  Duration timeUntilExpiry([DateTime? now]) =>
      expiresAt.difference((now ?? DateTime.now()).toUtc());

  bool isExpired([DateTime? now]) => !expiresAt.isAfter((now ?? DateTime.now()).toUtc());

  @override
  String toString() => 'AuthSession(expiresAt: ${expiresAt.toIso8601String()})';
}

/// Android Keystore / iOS Keychain wrapper for the Bearer session.
/// Never stores `login_token`, `ics_token`, PINs, or cached data.
class SecureStore {
  SecureStore({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;

  static const String _tokenKey = 'ghestam_auth_token';
  static const String _expiresAtKey = 'ghestam_auth_expires_at';

  Future<AuthSession?> readSession() async {
    final token = await _storage.read(key: _tokenKey);
    final expiresRaw = await _storage.read(key: _expiresAtKey);
    if (token == null || token.isEmpty || expiresRaw == null) {
      return null;
    }
    final expiresAt = DateTime.tryParse(expiresRaw)?.toUtc();
    if (expiresAt == null) {
      return null;
    }
    return AuthSession(token: token, expiresAt: expiresAt);
  }

  /// Writes expiry first and the token last; on any failure wipes the pair so
  /// a partially written session can never be read.
  Future<void> writeSession(AuthSession session) async {
    try {
      await _storage.write(
        key: _expiresAtKey,
        value: session.expiresAt.toUtc().toIso8601String(),
      );
      await _storage.write(key: _tokenKey, value: session.token);
    } catch (_) {
      try {
        await clear();
      } catch (_) {
        // Best-effort cleanup; rethrow the original failure.
      }
      rethrow;
    }
  }

  Future<void> clear() async {
    await _storage.delete(key: _tokenKey);
    await _storage.delete(key: _expiresAtKey);
  }
}
