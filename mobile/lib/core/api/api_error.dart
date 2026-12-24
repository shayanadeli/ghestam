import 'dart:convert';

/// Stable error codes from `docs/API_CONTRACT.md` plus client-synthesized ones.
class ApiErrorCodes {
  ApiErrorCodes._();

  static const String validationError = 'VALIDATION_ERROR';
  static const String invalidToken = 'INVALID_TOKEN';
  static const String unauthorized = 'UNAUTHORIZED';
  static const String invalidTelegramAuth = 'INVALID_TELEGRAM_AUTH';
  static const String invalidCredentials = 'INVALID_CREDENTIALS';
  static const String forbidden = 'FORBIDDEN';
  static const String pinRequired = 'PIN_REQUIRED';
  static const String pinInvalid = 'PIN_INVALID';
  static const String notFound = 'NOT_FOUND';
  static const String conflict = 'CONFLICT';
  static const String tooManyAttempts = 'TOO_MANY_ATTEMPTS';
  static const String internalError = 'INTERNAL_ERROR';

  /// Synthesized by the client on socket/timeout/connection failures.
  static const String network = 'NETWORK';

  /// Synthesized by the client for non-JSON/HTML bodies or missing envelopes.
  static const String unknown = 'UNKNOWN';
}

class ApiErrorMessages {
  ApiErrorMessages._();

  static const String network =
      'اتصال به سرور برقرار نشد. اتصال اینترنت خود را بررسی کنید.';
  static const String server =
      'خطای سرور رخ داد. لطفاً دوباره تلاش کنید.';
  static const String unknown = 'خطای نامشخصی رخ داد. لطفاً دوباره تلاش کنید.';
}

/// Normalized API failure across the app.
class ApiError implements Exception {
  const ApiError({
    required this.code,
    required this.message,
    this.httpStatus,
  });

  /// Server `code` field or a client-synthesized `NETWORK` / `UNKNOWN`.
  final String code;

  /// HTTP status, or `null` for client-side/network failures.
  final int? httpStatus;

  /// Persian, user-safe message (server `error` or a client fallback).
  final String message;

  bool get isUnauthorized =>
      httpStatus == 401 && code == ApiErrorCodes.unauthorized;

  bool get isNetworkError => code == ApiErrorCodes.network;

  bool get isValidationError => code == ApiErrorCodes.validationError;

  bool get isInvalidCredentials =>
      code == ApiErrorCodes.invalidCredentials ||
      code == ApiErrorCodes.invalidToken;

  /// Parses `{ "error": "...", "code": "..." }` defensively; never throws.
  factory ApiError.fromResponse(int status, String? body) {
    Map<String, dynamic>? decoded;
    if (body != null && body.trim().isNotEmpty) {
      try {
        final value = jsonDecode(body);
        if (value is Map<String, dynamic>) {
          decoded = value;
        }
      } catch (_) {
        // Non-JSON (HTML/plain text) from proxies or infrastructure.
      }
    }

    final rawCode = decoded?['code'];
    final rawMessage = decoded?['error'];
    final hasCode = rawCode is String && rawCode.trim().isNotEmpty;
    final hasMessage = rawMessage is String && rawMessage.trim().isNotEmpty;

    if (hasCode) {
      return ApiError(
        code: rawCode.trim(),
        httpStatus: status,
        message: hasMessage
            ? rawMessage
            : (status >= 500
                ? ApiErrorMessages.server
                : ApiErrorMessages.unknown),
      );
    }

    return ApiError(
      code: ApiErrorCodes.unknown,
      httpStatus: status,
      message: hasMessage
          ? rawMessage
          : (status >= 500
              ? ApiErrorMessages.server
              : ApiErrorMessages.unknown),
    );
  }

  @override
  String toString() => 'ApiError($code, status: $httpStatus)';
}
