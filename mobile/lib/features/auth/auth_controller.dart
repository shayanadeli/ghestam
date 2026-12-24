import 'package:flutter/foundation.dart';

import '../../core/api/api_error.dart';
import '../../core/storage/offline_cache.dart';
import '../../core/storage/prefs_store.dart';
import '../../core/storage/secure_store.dart';
import '../../core/theme/theme_controller.dart';
import '../../data/models/user.dart';
import '../../data/repositories/auth_repository.dart';

enum AuthStatus { initializing, unauthenticated, authenticated, connectionError }

class AuthController extends ChangeNotifier {
  AuthController({
    required this.repository,
    required this.secureStore,
    required this.prefsStore,
    required this.themeController,
    this.offlineCache,
  });

  final AuthRepository repository;
  final SecureStore secureStore;
  final PrefsStore prefsStore;
  final ThemeController themeController;
  final OfflineCache? offlineCache;

  /// Invoked during logout/session-expiry wipe (e.g. clear in-memory plans).
  Future<void> Function()? onLocalDataWiped;

  /// Invoked immediately when logout/session expiry begins (e.g. cancel local
  /// notifications before the server revoke request can time out).
  Future<void> Function()? onSessionEnding;

  AuthStatus _status = AuthStatus.initializing;
  User? _user;
  String? _errorMessage;
  bool _busy = false;
  bool _handlingUnauthorized = false;
  int _generation = 0;

  AuthStatus get status => _status;
  User? get user => _user;
  String? get errorMessage => _errorMessage;
  bool get busy => _busy;

  Future<void> bootstrap() async {
    final generation = ++_generation;
    _status = AuthStatus.initializing;
    _errorMessage = null;
    notifyListeners();

    final AuthSession? session;
    try {
      session = await secureStore.readSession();
    } catch (_) {
      if (generation == _generation) {
        _setUnauthenticated(
          message: 'خواندن اطلاعات ورود ناموفق بود. لطفاً دوباره تلاش کنید.',
        );
      }
      return;
    }
    if (generation != _generation) return;

    if (session == null) {
      // No active session: never leave stale cached plans/profile behind.
      try {
        await offlineCache?.clear();
      } catch (_) {
        // Best-effort.
      }
      if (generation != _generation) return;
      _setUnauthenticated();
      return;
    }

    try {
      await repository.rotateTokenIfNeeded();
      if (generation != _generation) return;

      // A failed rotation with 401 clears the session via the global hook.
      final current = await secureStore.readSession();
      if (generation != _generation) return;
      if (current == null) {
        _setUnauthenticated(message: _errorMessage);
        return;
      }

      final user = await repository.fetchMe();
      if (generation != _generation) return;
      await _applyUser(user);
    } on ApiError catch (error) {
      if (generation != _generation) return;
      if (error.isUnauthorized) {
        // Global hook has already wiped the session.
        if (_status != AuthStatus.unauthenticated) {
          await _wipeLocalData();
          _setUnauthenticated(
            message: 'نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.',
          );
        } else {
          notifyListeners();
        }
        return;
      }
      if (error.isNetworkError) {
        // Cold-start offline: fall back to the sanitized, non-secret profile
        // mirror and enter read-only offline mode instead of hard failing.
        final cachedProfile = offlineCache?.readProfile();
        if (cachedProfile != null) {
          await _applyUser(cachedProfile.toUser());
          return;
        }
      }
      if (error.isNetworkError ||
          error.httpStatus == null ||
          error.httpStatus! >= 500) {
        _status = AuthStatus.connectionError;
        _errorMessage = error.message;
        notifyListeners();
        return;
      }
      await _wipeLocalData();
      _setUnauthenticated(
        message: error.message.isEmpty
            ? 'ورود ناموفق بود. لطفاً دوباره تلاش کنید.'
            : error.message,
      );
    } catch (_) {
      if (generation != _generation) return;
      _status = AuthStatus.connectionError;
      _errorMessage = ApiErrorMessages.unknown;
      notifyListeners();
    }
  }

  /// Exchanges the pasted login link/token, persists the session, loads user.
  Future<bool> login(String input) async {
    if (_busy) return false;
    _generation++;
    _busy = true;
    _errorMessage = null;
    notifyListeners();

    try {
      final result = await repository.exchangeLoginToken(input);
      await _applyUser(result.user);
      // Refresh the profile; a network hiccup keeps the token-response user.
      try {
        final fresh = await repository.fetchMe();
        await _applyUser(fresh);
      } on ApiError catch (error) {
        if (error.isUnauthorized) {
          // Global hook already signed out; surface its message.
        }
      }
      return _status == AuthStatus.authenticated;
    } on ApiError catch (error) {
      if (error.isUnauthorized) {
        _errorMessage ??= 'نشست منقضی شده است؛ لطفاً دوباره وارد شوید.';
        _status = AuthStatus.unauthenticated;
      } else {
        _errorMessage = _friendlyLoginMessage(error);
        _status = AuthStatus.unauthenticated;
      }
      return false;
    } catch (_) {
      _errorMessage = ApiErrorMessages.unknown;
      _status = AuthStatus.unauthenticated;
      return false;
    } finally {
      _busy = false;
      notifyListeners();
    }
  }

  String _friendlyLoginMessage(ApiError error) {
    if (error.isInvalidCredentials) {
      return 'لینک یا کد ورود نامعتبر یا منقضی شده است.';
    }
    if (error.message.isEmpty) {
      return 'ورود ناموفق بود. لطفاً دوباره تلاش کنید.';
    }
    return error.message;
  }

  /// Global session-expiry handler wired to `ApiClient.onUnauthorized`.
  /// Invoked ONLY on `401 UNAUTHORIZED`; guarded against retry loops.
  Future<void> handleSessionExpired() async {
    if (_handlingUnauthorized) return;
    _handlingUnauthorized = true;
    _generation++;
    try {
      await _notifySessionEnding();
      await _wipeLocalData();
      _user = null;
      _status = AuthStatus.unauthenticated;
      _errorMessage = 'نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.';
      notifyListeners();
    } finally {
      _handlingUnauthorized = false;
    }
  }

  /// Revokes server-side (best-effort) and ALWAYS wipes local session/cache.
  Future<void> logout() async {
    if (_busy) return;
    _busy = true;
    _generation++;
    notifyListeners();
    try {
      await _notifySessionEnding();
      await repository.revoke();
      await _wipeLocalData();
    } finally {
      _user = null;
      _errorMessage = null;
      _status = AuthStatus.unauthenticated;
      _busy = false;
      notifyListeners();
    }
  }

  Future<void> retryConnection() => bootstrap();

  /// Leaves the connection-error state while keeping the stored session.
  /// The user can retry from the login screen; this only clears the banner.
  void clearError() {
    if (_errorMessage == null) return;
    _errorMessage = null;
    notifyListeners();
  }

  /// Applies a fresh server user returned by `PATCH /api/settings` or link
  /// regeneration, syncing theme/color mode and the non-secret profile cache.
  Future<void> applySettingsUser(User user) async {
    _user = user;
    _errorMessage = null;
    await themeController.applyFromUser(
      theme: user.theme,
      colorMode: user.colorMode,
    );
    try {
      await offlineCache?.writeProfile(user);
    } catch (_) {
      // Cache failures must not break settings updates.
    }
    notifyListeners();
  }

  Future<void> _applyUser(User user) async {
    _user = user;
    _status = AuthStatus.authenticated;
    _errorMessage = null;
    await themeController.applyFromUser(
      theme: user.theme,
      colorMode: user.colorMode,
    );
    try {
      await offlineCache?.writeProfile(user);
    } catch (_) {
      // Cache failures must not block sign-in.
    }
    notifyListeners();
  }

  Future<void> _notifySessionEnding() async {
    try {
      await onSessionEnding?.call();
    } catch (_) {
      // Best-effort; never block logout/session expiry.
    }
  }

  Future<void> _wipeLocalData() async {
    try {
      await secureStore.clear();
    } catch (_) {
      // Best-effort; continue wiping other local data.
    }
    try {
      await onLocalDataWiped?.call();
    } catch (_) {
      // Best-effort; continue wiping prefs.
    }
    try {
      await prefsStore.clearAll();
    } catch (_) {
      // Best-effort.
    }
    try {
      await themeController.resetToDefaults();
    } catch (_) {
      // Best-effort.
    }
  }

  void _setUnauthenticated({String? message}) {
    _user = null;
    _status = AuthStatus.unauthenticated;
    _errorMessage = message;
    notifyListeners();
  }
}
