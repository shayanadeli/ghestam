import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../config.dart';
import 'api_error.dart';

typedef JsonMap = Map<String, dynamic>;
typedef TokenProvider = Future<String?> Function();

/// Thin `http` wrapper:
/// - JSON UTF-8 only.
/// - Injects `Authorization: Bearer <token>` on authenticated calls.
/// - NEVER sends `X-Telegram-Init-Data`.
/// - Maps the `{ error, code }` envelope and synthesizes NETWORK/UNKNOWN.
/// - Calls [onUnauthorized] ONLY for `401 UNAUTHORIZED` on authenticated calls.
/// - Never logs headers, tokens, PINs, or bodies.
class ApiClient {
  ApiClient({
    required this.client,
    String baseUrl = ApiConfig.baseUrl,
    this.tokenProvider,
    this.onUnauthorized,
    this.timeout = const Duration(seconds: 18),
  }) : _baseUri = Uri.parse(baseUrl.endsWith('/') ? baseUrl : '$baseUrl/');

  final http.Client client;
  final Uri _baseUri;
  final Duration timeout;

  TokenProvider? tokenProvider;

  /// Global session-expiry hook. Invoked at most once per failed request.
  Future<void> Function()? onUnauthorized;

  Uri _uri(String path) {
    final normalized = path.startsWith('/') ? path.substring(1) : path;
    return _baseUri.resolve(normalized);
  }

  Future<JsonMap> getJson(String path, {bool authenticated = true}) =>
      send('GET', path, authenticated: authenticated);

  Future<JsonMap> postJson(
    String path, {
    JsonMap? body,
    bool authenticated = true,
  }) =>
      send('POST', path, body: body, authenticated: authenticated);

  Future<JsonMap> patchJson(
    String path, {
    JsonMap? body,
    bool authenticated = true,
  }) =>
      send('PATCH', path, body: body, authenticated: authenticated);

  Future<JsonMap> deleteJson(
    String path, {
    JsonMap? body,
    bool authenticated = true,
  }) =>
      send('DELETE', path, body: body, authenticated: authenticated);

  Future<JsonMap> send(
    String method,
    String path, {
    JsonMap? body,
    bool authenticated = true,
  }) async {
    final request = http.Request(method, _uri(path));
    request.headers['Accept'] = 'application/json';

    if (body != null) {
      request.headers['Content-Type'] = 'application/json; charset=utf-8';
      request.body = jsonEncode(body);
    }

    if (authenticated) {
      final token = await tokenProvider?.call();
      if (token != null && token.isNotEmpty) {
        request.headers['Authorization'] = 'Bearer $token';
      }
    }

    http.Response response;
    try {
      response = await _sendAndRead(request).timeout(timeout);
    } on TimeoutException {
      throw const ApiError(
        code: ApiErrorCodes.network,
        message: ApiErrorMessages.network,
      );
    } on IOException {
      throw const ApiError(
        code: ApiErrorCodes.network,
        message: ApiErrorMessages.network,
      );
    } on http.ClientException {
      throw const ApiError(
        code: ApiErrorCodes.network,
        message: ApiErrorMessages.network,
      );
    } catch (_) {
      throw const ApiError(
        code: ApiErrorCodes.unknown,
        message: ApiErrorMessages.unknown,
      );
    }

    final rawBody = utf8.decode(response.bodyBytes, allowMalformed: true);
    final status = response.statusCode;

    if (status >= 200 && status < 300) {
      final decoded = _tryDecodeObject(rawBody);
      if (decoded != null) {
        return decoded;
      }
      throw ApiError(
        code: ApiErrorCodes.unknown,
        httpStatus: status,
        message: ApiErrorMessages.unknown,
      );
    }

    final error = ApiError.fromResponse(status, rawBody);

    // Only a true authenticated-session expiry triggers global logout.
    // 403 (including PIN_*), 401 INVALID_TELEGRAM_AUTH and 401
    // INVALID_CREDENTIALS from the public token endpoint do NOT.
    if (authenticated && error.isUnauthorized) {
      final hook = onUnauthorized;
      if (hook != null) {
        try {
          await hook();
        } catch (_) {
          // The hook must never mask the original API error.
        }
      }
    }

    throw error;
  }

  Future<http.Response> _sendAndRead(http.Request request) async {
    final streamed = await client.send(request);
    return http.Response.fromStream(streamed);
  }

  JsonMap? _tryDecodeObject(String rawBody) {
    if (rawBody.trim().isEmpty) {
      return null;
    }
    try {
      final value = jsonDecode(rawBody);
      if (value is Map<String, dynamic>) {
        return value;
      }
    } catch (_) {
      // Non-JSON success body (e.g. proxy HTML page).
    }
    return null;
  }
}
