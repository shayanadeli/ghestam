import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:local_auth/local_auth.dart';

/// Thin, failure-safe wrapper around `local_auth`.
///
/// Unsupported platforms, missing plugins (unit tests) and platform errors
/// are treated as "unavailable"/"not authenticated" instead of throwing.
class BiometricService {
  BiometricService({LocalAuthentication? auth})
    : _auth = auth ?? LocalAuthentication();

  final LocalAuthentication _auth;

  bool get _supportedPlatform =>
      !kIsWeb && (Platform.isAndroid || Platform.isIOS);

  /// Whether this device can currently perform biometric authentication.
  Future<bool> isAvailable() async {
    if (!_supportedPlatform) return false;
    try {
      final supported = await _auth.isDeviceSupported();
      if (!supported) return false;
      if (await _auth.canCheckBiometrics) return true;
      final types = await _auth.getAvailableBiometrics();
      return types.isNotEmpty;
    } catch (_) {
      return false;
    }
  }

  /// Prompts for biometric authentication with device-credential fallback.
  Future<bool> authenticate({
    String reason = 'برای باز کردن قفل قسطم احراز هویت کنید',
  }) async {
    if (!_supportedPlatform) return false;
    try {
      return await _auth.authenticate(
        localizedReason: reason,
        biometricOnly: false,
        persistAcrossBackgrounding: true,
      );
    } catch (_) {
      return false;
    }
  }
}
