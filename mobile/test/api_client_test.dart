import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/api/api_client.dart';
import 'package:ghestam_mobile/core/api/api_error.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

String? _header(http.BaseRequest request, String name) {
  final lower = name.toLowerCase();
  for (final entry in request.headers.entries) {
    if (entry.key.toLowerCase() == lower) {
      return entry.value;
    }
  }
  return null;
}

Future<ApiError> _captureError(Future<Object?> future) async {
  try {
    await future;
  } on ApiError catch (error) {
    return error;
  }
  fail('Expected ApiError to be thrown');
}

http.Response _jsonResponse(Object body, int status) => http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );

void main() {
  group('ApiClient', () {
    test('injects Bearer + JSON headers and never X-Telegram-Init-Data',
        () async {
      http.Request? captured;
      final client = MockClient((request) async {
        captured = request;
        return _jsonResponse({'ok': true}, 200);
      });
      final api = ApiClient(
        client: client,
        baseUrl: 'https://example.test',
        tokenProvider: () async => 'session-token-123',
      );

      final data = await api.postJson('/api/plans', body: {'title': 'تست'});

      expect(data['ok'], true);
      expect(captured, isNotNull);
      expect(captured!.method, 'POST');
      expect(captured!.url.toString(), 'https://example.test/api/plans');
      expect(_header(captured!, 'Authorization'), 'Bearer session-token-123');
      expect(_header(captured!, 'Content-Type'), contains('application/json'));
      expect(_header(captured!, 'X-Telegram-Init-Data'), isNull);
      expect(jsonDecode(captured!.body)['title'], 'تست');
    });

    test('does not attach Authorization when authenticated is false', () async {
      http.Request? captured;
      final client = MockClient((request) async {
        captured = request;
        return _jsonResponse({'ok': true}, 200);
      });
      final api = ApiClient(
        client: client,
        baseUrl: 'https://example.test',
        tokenProvider: () async => 'session-token-123',
      );

      await api.postJson(
        '/api/auth/token',
        body: {'login_token': 'a' * 32},
        authenticated: false,
      );

      expect(_header(captured!, 'Authorization'), isNull);
      expect(_header(captured!, 'X-Telegram-Init-Data'), isNull);
    });

    test('maps { error, code } envelope into ApiError', () async {
      final client = MockClient((_) async {
        return _jsonResponse(
          {'error': 'عنوان لازم است.', 'code': 'VALIDATION_ERROR'},
          400,
        );
      });
      final api = ApiClient(client: client, baseUrl: 'https://example.test');

      final error = await _captureError(
        api.postJson('/api/plans', body: const {}),
      );

      expect(error.code, 'VALIDATION_ERROR');
      expect(error.httpStatus, 400);
      expect(error.message, 'عنوان لازم است.');
      expect(error.isValidationError, isTrue);
      expect(error.isUnauthorized, isFalse);
    });

    test('401 UNAUTHORIZED on authenticated call triggers logout hook once',
        () async {
      var logoutCalls = 0;
      final client = MockClient((_) async {
        return _jsonResponse(
          {
            'error': 'لطفاً از طریق ربات تلگرام یا لینک ورود وارد شوید.',
            'code': 'UNAUTHORIZED',
          },
          401,
        );
      });
      final api = ApiClient(
        client: client,
        baseUrl: 'https://example.test',
        tokenProvider: () async => 'expired-token',
        onUnauthorized: () async => logoutCalls++,
      );

      final error = await _captureError(api.getJson('/api/me'));

      expect(error.isUnauthorized, isTrue);
      expect(error.httpStatus, 401);
      expect(logoutCalls, 1);
    });

    test('401 UNAUTHORIZED with authenticated:false does not trigger hook',
        () async {
      var logoutCalls = 0;
      final client = MockClient((_) async {
        return _jsonResponse(
          {'error': 'ورود لازم است.', 'code': 'UNAUTHORIZED'},
          401,
        );
      });
      final api = ApiClient(
        client: client,
        baseUrl: 'https://example.test',
        onUnauthorized: () async => logoutCalls++,
      );

      final error = await _captureError(
        api.postJson('/api/auth/token', body: const {}, authenticated: false),
      );

      expect(error.code, 'UNAUTHORIZED');
      expect(logoutCalls, 0);
    });

    test('401 INVALID_CREDENTIALS does not trigger logout hook', () async {
      var logoutCalls = 0;
      final client = MockClient((_) async {
        return _jsonResponse(
          {'error': 'توکن ورود نامعتبر است.', 'code': 'INVALID_CREDENTIALS'},
          401,
        );
      });
      final api = ApiClient(
        client: client,
        baseUrl: 'https://example.test',
        onUnauthorized: () async => logoutCalls++,
      );

      final error = await _captureError(
        api.postJson(
          '/api/auth/token',
          body: {'login_token': 'a' * 32},
          authenticated: false,
        ),
      );

      expect(error.code, 'INVALID_CREDENTIALS');
      expect(error.isInvalidCredentials, isTrue);
      expect(error.isUnauthorized, isFalse);
      expect(logoutCalls, 0);
    });

    test('403 FORBIDDEN does not trigger logout hook', () async {
      var logoutCalls = 0;
      final client = MockClient((_) async {
        return _jsonResponse(
          {'error': 'شما اجازه دسترسی ندارید.', 'code': 'FORBIDDEN'},
          403,
        );
      });
      final api = ApiClient(
        client: client,
        baseUrl: 'https://example.test',
        tokenProvider: () async => 'valid-token',
        onUnauthorized: () async => logoutCalls++,
      );

      final error = await _captureError(
        api.patchJson('/api/plans/1', body: {'title': 'x'}),
      );

      expect(error.code, 'FORBIDDEN');
      expect(error.httpStatus, 403);
      expect(logoutCalls, 0);
    });

    test('non-JSON 5xx HTML body maps to UNKNOWN with server message',
        () async {
      final client = MockClient((_) async {
        return http.Response('<html><body>Bad Gateway</body></html>', 502);
      });
      final api = ApiClient(client: client, baseUrl: 'https://example.test');

      final error = await _captureError(api.getJson('/api/me'));

      expect(error.code, ApiErrorCodes.unknown);
      expect(error.httpStatus, 502);
      expect(error.message, ApiErrorMessages.server);
      expect(error.isNetworkError, isFalse);
    });

    test('non-JSON 404 maps to UNKNOWN', () async {
      final client = MockClient((_) async {
        return http.Response('Not Found', 404);
      });
      final api = ApiClient(client: client, baseUrl: 'https://example.test');

      final error = await _captureError(api.getJson('/api/unknown'));

      expect(error.code, ApiErrorCodes.unknown);
      expect(error.httpStatus, 404);
      expect(error.message, ApiErrorMessages.unknown);
    });

    test('non-JSON 200 success body maps to UNKNOWN', () async {
      final client = MockClient((_) async {
        return http.Response('<html>OK</html>', 200);
      });
      final api = ApiClient(client: client, baseUrl: 'https://example.test');

      final error = await _captureError(api.getJson('/api/me'));

      expect(error.code, ApiErrorCodes.unknown);
      expect(error.httpStatus, 200);
    });

    test('ClientException maps to NETWORK error', () async {
      final client = MockClient((_) async {
        throw http.ClientException('Connection refused');
      });
      final api = ApiClient(client: client, baseUrl: 'https://example.test');

      final error = await _captureError(api.getJson('/api/me'));

      expect(error.code, ApiErrorCodes.network);
      expect(error.httpStatus, isNull);
      expect(error.message, ApiErrorMessages.network);
      expect(error.isNetworkError, isTrue);
    });

    test('request timeout maps to NETWORK error', () async {
      final client = MockClient((_) async {
        await Future<void>.delayed(const Duration(milliseconds: 200));
        return _jsonResponse({'ok': true}, 200);
      });
      final api = ApiClient(
        client: client,
        baseUrl: 'https://example.test',
        timeout: const Duration(milliseconds: 20),
      );

      final error = await _captureError(api.getJson('/api/me'));

      expect(error.code, ApiErrorCodes.network);
      expect(error.httpStatus, isNull);
    });

    test('parses Persian error message from envelope with missing code', () async {
      final client = MockClient((_) async {
        return http.Response(
          jsonEncode({'error': 'خطای بدون کد'}),
          400,
          headers: {'content-type': 'application/json'},
        );
      });
      final api = ApiClient(client: client, baseUrl: 'https://example.test');

      final error = await _captureError(api.getJson('/api/me'));

      expect(error.code, ApiErrorCodes.unknown);
      expect(error.message, 'خطای بدون کد');
      expect(error.httpStatus, 400);
    });
  });
}
