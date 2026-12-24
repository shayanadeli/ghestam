import 'package:flutter/foundation.dart';

import '../../data/models/user.dart';
import '../../data/repositories/pin_repository.dart';
import '../../features/auth/auth_controller.dart';
import '../api/api_error.dart';
import '../storage/prefs_store.dart';
import 'biometric_service.dart';
import 'pin_code.dart';

/// Owns the PIN/biometric app lock state and privacy-PIN mutations.
///
/// Locks on cold start and on `resumed` when the server PIN is enabled or the
/// local biometric lock is enabled. A failed PIN never logs the user out and
/// never hard-locks the account; it only enforces a short retry backoff.
class AppLockController extends ChangeNotifier {
  AppLockController({
    required this.authController,
    required this.pinRepository,
    required this.biometricService,
    required this.prefsStore,
    this.isOffline,
    DateTime Function()? clock,
    this.backoffDuration = const Duration(milliseconds: 500),
  }) : _clock = clock ?? DateTime.now,
       _biometricEnabled = prefsStore.biometricEnabled {
    _locked = _shouldLock(authController.user);
    _lastStatus = authController.status;
    _lastUserId = authController.user?.id;
    authController.addListener(_onAuthChanged);
  }

  final AuthController authController;
  final PinRepository pinRepository;
  final BiometricService biometricService;
  final PrefsStore prefsStore;
  final bool Function()? isOffline;
  final DateTime Function() _clock;
  final Duration backoffDuration;

  static const String offlinePinMessage =
      'در حالت آفلاین امکان بررسی رمز وجود ندارد. برای باز کردن قفل، به اینترنت متصل شوید یا از اثر انگشت/قفل دستگاه استفاده کنید.';
  static const String offlineMutationMessage =
      'در حالت آفلاین امکان تغییر رمز وجود ندارد. برای ویرایش، اتصال اینترنت را برقرار کنید.';

  bool _locked = false;
  bool _verifying = false;
  bool _pinMutationBusy = false;
  bool _biometricEnabled = false;
  String? _errorMessage;
  DateTime? _backoffUntil;
  AuthStatus _lastStatus = AuthStatus.initializing;
  int? _lastUserId;

  bool get locked => _locked;
  bool get biometricEnabled => _biometricEnabled;
  bool get verifying => _verifying;
  bool get pinMutationBusy => _pinMutationBusy;
  String? get errorMessage => _errorMessage;

  bool get _offline => isOffline?.call() ?? false;

  bool _shouldLock(User? user) =>
      user != null && (user.pinEnabled || _biometricEnabled);

  void _onAuthChanged() {
    final user = authController.user;
    final status = authController.status;
    final storedBiometric = prefsStore.biometricEnabled;
    var changed = false;

    if (storedBiometric != _biometricEnabled) {
      _biometricEnabled = storedBiometric;
      changed = true;
    }

    if (status == AuthStatus.authenticated) {
      final newSession =
          _lastStatus != AuthStatus.authenticated || _lastUserId != user?.id;
      if (newSession) {
        _errorMessage = null;
        _backoffUntil = null;
        if (_shouldLock(user) && !_locked) {
          _locked = true;
          changed = true;
        }
      } else if (_locked && !_shouldLock(user)) {
        _locked = false;
        _errorMessage = null;
        changed = true;
      }
    } else if (status == AuthStatus.unauthenticated) {
      if (_locked || _errorMessage != null || _backoffUntil != null) {
        _locked = false;
        _errorMessage = null;
        _backoffUntil = null;
        changed = true;
      }
    } else if (status == AuthStatus.connectionError) {
      if (_locked) {
        _locked = false;
        changed = true;
      }
    }

    _lastStatus = status;
    _lastUserId = user?.id;
    if (changed) notifyListeners();
  }

  /// Called when the app returns to the foreground. Re-locks if configured.
  void onAppResumed() {
    if (_verifying) return;
    if (authController.status != AuthStatus.authenticated) return;
    if (!_shouldLock(authController.user)) return;
    if (_locked) return;
    _locked = true;
    _errorMessage = null;
    _backoffUntil = null;
    notifyListeners();
  }

  Future<bool> submitPin(String input) async {
    if (!_locked) return true;
    if (_verifying) return false;

    final now = _clock();
    final backoffUntil = _backoffUntil;
    if (backoffUntil != null && now.isBefore(backoffUntil)) {
      _errorMessage = 'کمی صبر کنید و دوباره تلاش کنید.';
      notifyListeners();
      return false;
    }

    final normalized = normalizePinInput(input);
    if (!isValidPinFormat(normalized)) {
      _errorMessage = pinFormatErrorMessage;
      notifyListeners();
      return false;
    }

    _verifying = true;
    _errorMessage = null;
    notifyListeners();
    try {
      final valid = await pinRepository.verifyPin(normalized);
      if (!valid) {
        _registerFailedAttempt();
        return false;
      }
      _unlock();
      return true;
    } on ApiError catch (error) {
      _handleUnlockApiError(error);
      return false;
    } catch (_) {
      _errorMessage = ApiErrorMessages.unknown;
      return false;
    } finally {
      _verifying = false;
      notifyListeners();
    }
  }

  Future<bool> unlockWithBiometric() async {
    if (!_locked) return true;
    if (_verifying) return false;
    if (!_biometricEnabled) {
      _errorMessage = 'ورود با اثر انگشت یا قفل دستگاه فعال نیست.';
      notifyListeners();
      return false;
    }

    _verifying = true;
    _errorMessage = null;
    notifyListeners();
    try {
      final ok = await biometricService.authenticate();
      if (ok) {
        _unlock();
        return true;
      }
      _errorMessage = 'احراز هویت انجام نشد. دوباره تلاش کنید.';
      return false;
    } catch (_) {
      _errorMessage = 'احراز هویت انجام نشد. دوباره تلاش کنید.';
      return false;
    } finally {
      _verifying = false;
      notifyListeners();
    }
  }

  Future<String?> setBiometricEnabled(bool enabled) async {
    if (enabled == _biometricEnabled) return null;
    if (enabled) {
      final available = await biometricService.isAvailable();
      if (!available) {
        return 'این دستگاه از احراز هویت بیومتریک یا قفل امن پشتیبانی نمی‌کند.';
      }
    }
    try {
      await prefsStore.setBiometricEnabled(enabled);
    } catch (_) {
      return 'ذخیره تنظیمات قفل انجام نشد. دوباره تلاش کنید.';
    }
    _biometricEnabled = enabled;
    if (!enabled && _locked && !(authController.user?.pinEnabled ?? false)) {
      _locked = false;
      _errorMessage = null;
    }
    notifyListeners();
    return null;
  }

  Future<String?> setOrChangePin({
    required String newPin,
    String? currentPin,
  }) async {
    if (_pinMutationBusy) {
      return 'در حال ذخیره تغییرات؛ لطفاً چند لحظه صبر کنید.';
    }
    final normalizedNew = normalizePinInput(newPin);
    if (!isValidPinFormat(normalizedNew)) {
      return pinFormatErrorMessage;
    }
    final normalizedCurrent = currentPin == null
        ? null
        : normalizePinInput(currentPin);
    if (normalizedCurrent != null &&
        normalizedCurrent.isNotEmpty &&
        !isValidPinFormat(normalizedCurrent)) {
      return pinFormatErrorMessage;
    }
    final pinEnabled = authController.user?.pinEnabled ?? false;
    if (pinEnabled &&
        (normalizedCurrent == null || normalizedCurrent.isEmpty)) {
      return 'برای تغییر رمز، رمز فعلی را وارد کنید.';
    }
    if (_offline) return offlineMutationMessage;

    _pinMutationBusy = true;
    notifyListeners();
    try {
      final enabled = await pinRepository.setOrChangePin(
        newPin: normalizedNew,
        currentPin: normalizedCurrent,
      );
      await _applyPinEnabled(enabled);
      return null;
    } on ApiError catch (error) {
      return _mutationErrorMessage(error);
    } catch (_) {
      return ApiErrorMessages.unknown;
    } finally {
      _pinMutationBusy = false;
      notifyListeners();
    }
  }

  Future<String?> removePin({required String currentPin}) async {
    if (_pinMutationBusy) {
      return 'در حال ذخیره تغییرات؛ لطفاً چند لحظه صبر کنید.';
    }
    final normalized = normalizePinInput(currentPin);
    if (normalized.isEmpty) return 'رمز فعلی را وارد کنید.';
    if (!isValidPinFormat(normalized)) return pinFormatErrorMessage;
    if (_offline) return offlineMutationMessage;

    _pinMutationBusy = true;
    notifyListeners();
    try {
      final enabled = await pinRepository.removePin(currentPin: normalized);
      await _applyPinEnabled(enabled);
      return null;
    } on ApiError catch (error) {
      return _mutationErrorMessage(error);
    } catch (_) {
      return ApiErrorMessages.unknown;
    } finally {
      _pinMutationBusy = false;
      notifyListeners();
    }
  }

  Future<void> _applyPinEnabled(bool enabled) async {
    final current = authController.user;
    if (current == null) return;
    await authController.applySettingsUser(
      current.copyWith(pinEnabled: enabled),
    );
  }

  void _registerFailedAttempt({String? message}) {
    _errorMessage = message ?? 'رمز اشتباه است. دوباره تلاش کنید.';
    _backoffUntil = _clock().add(backoffDuration);
  }

  void _handleUnlockApiError(ApiError error) {
    switch (error.code) {
      case ApiErrorCodes.pinInvalid:
        _registerFailedAttempt(
          message: error.message.trim().isNotEmpty
              ? error.message
              : 'رمز واردشده اشتباه است. دوباره تلاش کنید.',
        );
        return;
      case ApiErrorCodes.pinRequired:
        _errorMessage = error.message.trim().isNotEmpty
            ? error.message
            : 'برای ادامه، رمز فعلی را وارد کنید.';
        return;
      case ApiErrorCodes.tooManyAttempts:
        _errorMessage = error.message.trim().isNotEmpty ? error.message : 'تلاش‌های بیش از حد برای ورود رمز. لطفاً کمی بعد دوباره تلاش کنید.';
        _backoffUntil = _clock().add(backoffDuration);
        return;
      default:
        if (error.isNetworkError) {
          _errorMessage = offlinePinMessage;
        } else if (error.httpStatus == 429) {
          _errorMessage = error.message.trim().isNotEmpty ? error.message : 'تلاش‌های بیش از حد برای ورود رمز. لطفاً کمی بعد دوباره تلاش کنید.';
          _backoffUntil = _clock().add(backoffDuration);
        } else {
          _errorMessage = error.message.trim().isNotEmpty
              ? error.message
              : 'رمز واردشده اشتباه است. دوباره تلاش کنید.';
        }
        return;
    }
  }

  String _mutationErrorMessage(ApiError error) {
    if (error.code == ApiErrorCodes.pinRequired) {
      return error.message.trim().isNotEmpty
          ? error.message
          : 'برای تغییر رمز، رمز فعلی را وارد کنید.';
    }
    if (error.code == ApiErrorCodes.pinInvalid) {
      return error.message.trim().isNotEmpty
          ? error.message
          : 'رمز فعلی اشتباه است.';
    }
    if (error.code == ApiErrorCodes.tooManyAttempts ||
        error.httpStatus == 429) {
      return error.message.trim().isNotEmpty
          ? error.message
          : 'تلاش‌های بیش از حد. لطفاً کمی بعد دوباره تلاش کنید.';
    }
    if (error.isNetworkError) return offlineMutationMessage;
    return error.message.trim().isNotEmpty
        ? error.message
        : ApiErrorMessages.unknown;
  }

  void _unlock() {
    _locked = false;
    _errorMessage = null;
    _backoffUntil = null;
  }

  @override
  void dispose() {
    authController.removeListener(_onAuthChanged);
    super.dispose();
  }
}
