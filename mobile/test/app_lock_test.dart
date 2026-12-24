import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/api/api_client.dart';
import 'package:ghestam_mobile/core/lock/app_lock_controller.dart';
import 'package:ghestam_mobile/core/lock/biometric_service.dart';
import 'package:ghestam_mobile/core/lock/pin_code.dart';
import 'package:ghestam_mobile/core/storage/prefs_store.dart';
import 'package:ghestam_mobile/core/storage/secure_store.dart';
import 'package:ghestam_mobile/core/theme/theme_controller.dart';
import 'package:ghestam_mobile/data/repositories/auth_repository.dart';
import 'package:ghestam_mobile/data/repositories/pin_repository.dart';
import 'package:ghestam_mobile/features/auth/auth_controller.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

http.Response _jsonResponse(Object body, int status) => http.Response(
  jsonEncode(body),
  status,
  headers: {'content-type': 'application/json; charset=utf-8'},
);

String? _header(http.BaseRequest request, String name) {
  final lower = name.toLowerCase();
  for (final entry in request.headers.entries) {
    if (entry.key.toLowerCase() == lower) return entry.value;
  }
  return null;
}

class _MemorySecureStore extends SecureStore {
  AuthSession? _session;

  @override
  Future<AuthSession?> readSession() async => _session;

  @override
  Future<void> writeSession(AuthSession session) async {
    _session = session;
  }

  @override
  Future<void> clear() async {
    _session = null;
  }
}

class _FakeBiometricService extends BiometricService {
  bool available = true;
  bool authenticateResult = true;
  int authenticateCalls = 0;

  @override
  Future<bool> isAvailable() async => available;

  @override
  Future<bool> authenticate({
    String reason = 'برای باز کردن قفل قسطم احراز هویت کنید',
  }) async {
    authenticateCalls++;
    return authenticateResult;
  }
}

class _MutableClock {
  DateTime value = DateTime.utc(2026, 12, 24, 12);
}

class _Flag {
  bool value = false;
}

class _Harness {
  _Harness({
    required this.prefs,
    required this.secure,
    required this.requests,
    required this.auth,
    required this.pinRepository,
    required this.biometric,
    required this.lock,
    required this.clock,
    required this.offline,
    required this.userJson,
  });

  final PrefsStore prefs;
  final _MemorySecureStore secure;
  final List<http.Request> requests;
  final AuthController auth;
  final PinRepository pinRepository;
  final _FakeBiometricService biometric;
  final AppLockController lock;
  final _MutableClock clock;
  final _Flag offline;
  final Map<String, dynamic> userJson;

  List<http.Request> requestsTo(String path) =>
      requests.where((request) => request.url.path == path).toList();
}

Future<_Harness> _createHarness({
  bool pinEnabled = true,
  http.Response Function(http.Request request)? onVerifyPin,
  http.Response Function(http.Request request)? onSettingsPin,
}) async {
  SharedPreferences.setMockInitialValues({});
  final prefs = PrefsStore(await SharedPreferences.getInstance());
  final theme = ThemeController(prefs);
  final secure = _MemorySecureStore();
  final requests = <http.Request>[];
  final clock = _MutableClock();
  final offline = _Flag();
  final userJson = <String, dynamic>{
    'id': 7,
    'telegram_id': 12345,
    'chat_id': 12345,
    'name': 'کاربر قسطم',
    'monthly_income': 25000000,
    'remind_days': [3, 1, 0],
    'remind_hour': 9,
    'weekly_summary': true,
    'theme': 'navy',
    'color_mode': 'auto',
    'ics_token': 'a' * 32,
    'login_token': 'b' * 32,
    'overdue_reminder': true,
    'pin_enabled': pinEnabled,
    'created_at': '2026-12-01T00:00:00.000Z',
  };

  final client = MockClient((request) async {
    requests.add(request);
    final path = request.url.path;
    if (request.method == 'POST' && path == '/api/auth/token') {
      return _jsonResponse({
        'token': 'c' * 48,
        'expires_at': '2028-01-01T00:00:00.000Z',
        'user': userJson,
      }, 200);
    }
    if (request.method == 'GET' && path == '/api/me') {
      return _jsonResponse({'user': userJson}, 200);
    }
    if (request.method == 'POST' && path == '/api/auth/revoke') {
      return _jsonResponse({'ok': true}, 200);
    }
    if (request.method == 'POST' && path == '/api/auth/verify-pin') {
      final handler = onVerifyPin;
      if (handler != null) return handler(request);
      return _jsonResponse({'valid': true}, 200);
    }
    if (path == '/api/settings/pin') {
      final handler = onSettingsPin;
      if (handler != null) return handler(request);
      return _jsonResponse({
        'ok': true,
        'pin_enabled': request.method != 'DELETE',
      }, 200);
    }
    return _jsonResponse({'error': 'پیدا نشد.', 'code': 'NOT_FOUND'}, 404);
  });

  final api = ApiClient(
    client: client,
    baseUrl: 'https://example.test/',
    tokenProvider: () async => (await secure.readSession())?.token,
  );
  final auth = AuthController(
    repository: AuthRepository(client: api, secureStore: secure),
    secureStore: secure,
    prefsStore: prefs,
    themeController: theme,
  );
  api.onUnauthorized = auth.handleSessionExpired;

  final pinRepository = PinRepository(client: api);
  final biometric = _FakeBiometricService();
  final lock = AppLockController(
    authController: auth,
    pinRepository: pinRepository,
    biometricService: biometric,
    prefsStore: prefs,
    isOffline: () => offline.value,
    clock: () => clock.value,
  );

  return _Harness(
    prefs: prefs,
    secure: secure,
    requests: requests,
    auth: auth,
    pinRepository: pinRepository,
    biometric: biometric,
    lock: lock,
    clock: clock,
    offline: offline,
    userJson: userJson,
  );
}

void main() {
  group('PIN normalization and local validation', () {
    test('normalizes Persian and Arabic-Indic digits to ASCII', () {
      expect(normalizePinInput('۱۲۳۴'), '1234');
      expect(normalizePinInput('١٢٣٤٥٦'), '123456');
      expect(normalizePinInput(' ۱۲٣٤ '), '1234');
      expect(normalizePinInput('12a4'), '12a4');
    });

    test('accepts only 4 to 8 digits', () {
      expect(isValidPinFormat('1234'), isTrue);
      expect(isValidPinFormat('۱۲۳۴۵۶۷۸'), isTrue);
      expect(isValidPinFormat('١٢٣٤'), isTrue);
      expect(isValidPinFormat('123'), isFalse);
      expect(isValidPinFormat('123456789'), isFalse);
      expect(isValidPinFormat('12a4'), isFalse);
      expect(isValidPinFormat(''), isFalse);
      expect(isValidPinFormat('۱۲ ۳۴'), isFalse);
    });
  });

  group('PinRepository', () {
    test(
      'verifyPin and setOrChangePin normalize digits in JSON bodies',
      () async {
        final captured = <http.Request>[];
        final client = MockClient((request) async {
          captured.add(request);
          if (request.url.path == '/api/auth/verify-pin') {
            return _jsonResponse({'valid': true}, 200);
          }
          if (request.url.path == '/api/settings/pin') {
            return _jsonResponse({'ok': true, 'pin_enabled': true}, 200);
          }
          return _jsonResponse({'ok': true}, 200);
        });
        final api = ApiClient(
          client: client,
          baseUrl: 'https://example.test',
          tokenProvider: () async => 'session-token',
        );
        final repository = PinRepository(client: api);

        expect(await repository.verifyPin('۱۲٣٤'), isTrue);
        expect(
          await repository.setOrChangePin(newPin: '۵۶۷۸', currentPin: '١٢٣٤'),
          isTrue,
        );

        expect(captured, hasLength(2));
        final verify = captured[0];
        expect(verify.method, 'POST');
        expect(
          verify.url.toString(),
          'https://example.test/api/auth/verify-pin',
        );
        expect(jsonDecode(verify.body), {'pin': '1234'});
        expect(_header(verify, 'Authorization'), 'Bearer session-token');

        final settings = captured[1];
        expect(settings.method, 'POST');
        expect(
          settings.url.toString(),
          'https://example.test/api/settings/pin',
        );
        expect(jsonDecode(settings.body), {
          'pin': '5678',
          'current_pin': '1234',
        });
      },
    );

    test(
      'removePin sends DELETE with JSON body and never puts PIN in URL',
      () async {
        http.Request? captured;
        final client = MockClient((request) async {
          captured = request;
          return _jsonResponse({'ok': true, 'pin_enabled': false}, 200);
        });
        final api = ApiClient(
          client: client,
          baseUrl: 'https://example.test',
          tokenProvider: () async => 'session-token',
        );
        final repository = PinRepository(client: api);

        final enabled = await repository.removePin(currentPin: '۱۲۳۴');

        expect(enabled, isFalse);
        expect(captured, isNotNull);
        expect(captured!.method, 'DELETE');
        expect(captured!.url.path, '/api/settings/pin');
        expect(captured!.url.query, isEmpty);
        expect(captured!.url.toString().contains('1234'), isFalse);
        expect(captured!.url.toString().contains('۱۲۳۴'), isFalse);
        expect(jsonDecode(captured!.body), {'current_pin': '1234'});
        expect(
          _header(captured!, 'Content-Type'),
          contains('application/json'),
        );
        expect(_header(captured!, 'Authorization'), 'Bearer session-token');
      },
    );
  });

  group('AppLockController', () {
    test(
      'locks on start/resume, normalizes PIN, and unlocks on valid PIN',
      () async {
        final harness = await _createHarness(pinEnabled: true);
        final loginOk = await harness.auth.login('a' * 32);
        expect(loginOk, isTrue);
        expect(harness.auth.status, AuthStatus.authenticated);
        expect(harness.lock.locked, isTrue);

        final unlocked = await harness.lock.submitPin('۱۲٣٤');
        expect(unlocked, isTrue);
        expect(harness.lock.locked, isFalse);
        expect(harness.lock.errorMessage, isNull);
        final verifyRequests = harness.requestsTo('/api/auth/verify-pin');
        expect(verifyRequests, hasLength(1));
        expect(jsonDecode(verifyRequests.single.body), {'pin': '1234'});

        harness.lock.onAppResumed();
        expect(harness.lock.locked, isTrue);

        final invalid = await harness.lock.submitPin('12');
        expect(invalid, isFalse);
        expect(harness.lock.locked, isTrue);
        expect(harness.lock.errorMessage, pinFormatErrorMessage);
        expect(harness.requestsTo('/api/auth/verify-pin'), hasLength(1));

        harness.lock.dispose();
      },
    );

    test('403 PIN_INVALID is shown inline without logout', () async {
      final harness = await _createHarness(
        pinEnabled: true,
        onVerifyPin: (_) => _jsonResponse({
          'error': 'رمز فعلی اشتباه است.',
          'code': 'PIN_INVALID',
        }, 403),
      );
      await harness.auth.login('a' * 32);
      expect(harness.lock.locked, isTrue);

      final ok = await harness.lock.submitPin('1234');

      expect(ok, isFalse);
      expect(harness.lock.locked, isTrue);
      expect(harness.lock.errorMessage, 'رمز فعلی اشتباه است.');
      expect(harness.auth.status, AuthStatus.authenticated);
      expect(harness.auth.user, isNotNull);
      expect(harness.requestsTo('/api/auth/revoke'), isEmpty);
      expect(await harness.secure.readSession(), isNotNull);

      // Immediate retry within the backoff window stays local (no new API call).
      final retry = await harness.lock.submitPin('1234');
      expect(retry, isFalse);
      expect(harness.requestsTo('/api/auth/verify-pin'), hasLength(1));

      harness.lock.dispose();
    });

    test(
      '429 TOO_MANY_ATTEMPTS is inline and does not hard-lock account',
      () async {
        var tooMany = true;
        final harness = await _createHarness(
          pinEnabled: true,
          onVerifyPin: (_) {
            if (tooMany) {
              return _jsonResponse({
                'error': 'تعداد تلاش‌های ناموفق زیاد است. لطفاً کمی بعد دوباره تلاش کنید.',
                'code': 'TOO_MANY_ATTEMPTS',
              }, 429);
            }
            return _jsonResponse({'valid': true}, 200);
          },
        );
        await harness.auth.login('a' * 32);

        final blocked = await harness.lock.submitPin('1234');
        expect(blocked, isFalse);
        expect(harness.lock.locked, isTrue);
        expect(harness.lock.errorMessage, contains('تلاش‌های ناموفق'));
        expect(harness.auth.status, AuthStatus.authenticated);
        expect(harness.requestsTo('/api/auth/revoke'), isEmpty);

        harness.clock.value = harness.clock.value.add(
          const Duration(milliseconds: 500),
        );
        tooMany = false;
        final unlocked = await harness.lock.submitPin('1234');
        expect(unlocked, isTrue);
        expect(harness.lock.locked, isFalse);
        expect(harness.auth.status, AuthStatus.authenticated);

        harness.lock.dispose();
      },
    );

    test(
      'offline PIN verification fails with Persian notice; biometric works',
      () async {
        late final _Harness harness;
        harness = await _createHarness(
          pinEnabled: true,
          onVerifyPin: (_) {
            if (harness.offline.value) {
              throw http.ClientException('offline');
            }
            return _jsonResponse({'valid': true}, 200);
          },
        );
        await harness.auth.login('a' * 32);
        harness.offline.value = true;

        final ok = await harness.lock.submitPin('1234');
        expect(ok, isFalse);
        expect(harness.lock.locked, isTrue);
        expect(harness.lock.errorMessage, AppLockController.offlinePinMessage);
        expect(harness.auth.status, AuthStatus.authenticated);

        expect(await harness.lock.setBiometricEnabled(true), isNull);
        final unlocked = await harness.lock.unlockWithBiometric();
        expect(unlocked, isTrue);
        expect(harness.lock.locked, isFalse);
        expect(harness.auth.status, AuthStatus.authenticated);

        harness.lock.dispose();
      },
    );

    test(
      'change PIN requires current_pin when enabled and updates user',
      () async {
        final harness = await _createHarness(pinEnabled: true);
        await harness.auth.login('a' * 32);

        final missingCurrent = await harness.lock.setOrChangePin(
          newPin: '۱۲۳۴',
        );
        expect(missingCurrent, isNotNull);
        expect(harness.requestsTo('/api/settings/pin'), isEmpty);

        final changed = await harness.lock.setOrChangePin(
          newPin: '۵۶۷۸',
          currentPin: '۱۲۳۴',
        );
        expect(changed, isNull);
        final requests = harness.requestsTo('/api/settings/pin');
        expect(requests, hasLength(1));
        expect(requests.single.method, 'POST');
        expect(jsonDecode(requests.single.body), {
          'pin': '5678',
          'current_pin': '1234',
        });
        expect(harness.auth.user?.pinEnabled, isTrue);

        harness.lock.dispose();
      },
    );

    test('biometric toggle checks capability, persists, and wipes on logout', () async {
      final harness = await _createHarness(pinEnabled: false);
      await harness.auth.login('a' * 32);
      expect(harness.lock.locked, isFalse);

      harness.biometric.available = false;
      expect(await harness.lock.setBiometricEnabled(true), isNotNull);
      expect(harness.lock.biometricEnabled, isFalse);
      expect(harness.prefs.biometricEnabled, isFalse);

      harness.biometric.available = true;
      expect(await harness.lock.setBiometricEnabled(true), isNull);
      expect(harness.lock.biometricEnabled, isTrue);
      expect(harness.prefs.biometricEnabled, isTrue);
      expect(
        (await SharedPreferences.getInstance()).getBool('biometric_enabled'),
        isTrue,
      );

      // A fresh controller (simulating cold start) reads the persisted opt-in.
      final restarted = AppLockController(
        authController: harness.auth,
        pinRepository: harness.pinRepository,
        biometricService: harness.biometric,
        prefsStore: harness.prefs,
      );
      expect(restarted.biometricEnabled, isTrue);
      expect(restarted.locked, isTrue);

      expect(await restarted.unlockWithBiometric(), isTrue);
      expect(restarted.locked, isFalse);
      expect(harness.biometric.authenticateCalls, 1);

      await harness.auth.logout();

      expect(harness.auth.status, AuthStatus.unauthenticated);
      expect(harness.prefs.biometricEnabled, isFalse);
      expect(
        (await SharedPreferences.getInstance()).getBool('biometric_enabled'),
        isNull,
      );
      expect(harness.lock.biometricEnabled, isFalse);
      expect(restarted.biometricEnabled, isFalse);

      restarted.dispose();
      harness.lock.dispose();
    });
  });
}
