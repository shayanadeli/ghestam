import '../../core/api/api_client.dart';
import '../../core/lock/pin_code.dart';
import '../models/json_helpers.dart';

/// Privacy-PIN endpoints from `docs/API_CONTRACT.md` §5.8.
///
/// PINs are sent only in JSON request bodies (never URLs/query strings) and
/// are never logged by this repository or [ApiClient].
class PinRepository {
  PinRepository({required this.client});

  final ApiClient client;

  /// `POST /api/auth/verify-pin` → `200 { valid: boolean }`.
  Future<bool> verifyPin(String pin) async {
    final normalized = normalizePinInput(pin);
    final data = await client.postJson(
      '/api/auth/verify-pin',
      body: <String, dynamic>{'pin': normalized},
    );
    return asBool(data['valid']);
  }

  /// `POST /api/settings/pin` — sets a PIN or changes the current one.
  /// Returns the server-reported `pin_enabled` flag.
  Future<bool> setOrChangePin({
    required String newPin,
    String? currentPin,
  }) async {
    final normalizedNew = normalizePinInput(newPin);
    final normalizedCurrent = currentPin == null
        ? null
        : normalizePinInput(currentPin);
    final body = <String, dynamic>{'pin': normalizedNew};
    if (normalizedCurrent != null && normalizedCurrent.isNotEmpty) {
      body['current_pin'] = normalizedCurrent;
    }
    final data = await client.postJson('/api/settings/pin', body: body);
    return asBool(data['pin_enabled'], fallback: true);
  }

  /// `DELETE /api/settings/pin` with a JSON body (never a query parameter).
  /// `ApiClient.deleteJson` builds an explicit `http.Request('DELETE', ...)`.
  Future<bool> removePin({required String currentPin}) async {
    final normalized = normalizePinInput(currentPin);
    final data = await client.deleteJson(
      '/api/settings/pin',
      body: <String, dynamic>{'current_pin': normalized},
    );
    return asBool(data['pin_enabled'], fallback: false);
  }
}
