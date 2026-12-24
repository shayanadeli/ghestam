import 'dart:async';

import '../../features/auth/auth_controller.dart';
import '../../features/plans/plans_controller.dart';
import '../theme/theme_controller.dart';
import 'notification_service.dart';

/// Keeps local notifications in sync with authenticated user settings,
/// plans/installments and Quick Blur.
class NotificationCoordinator {
  NotificationCoordinator({
    required this.notificationService,
    required this.authController,
    required this.plansController,
    required this.themeController,
  });

  final NotificationService notificationService;
  final AuthController authController;
  final PlansController plansController;
  final ThemeController themeController;

  Timer? _timer;
  String? _lastSignature;
  bool _started = false;

  void start() {
    if (_started) return;
    _started = true;
    plansController.addListener(_scheduleSync);
    authController.addListener(_scheduleSync);
    themeController.addListener(_scheduleSync);
    _scheduleSync();
  }

  void dispose() {
    _timer?.cancel();
    if (!_started) return;
    _started = false;
    plansController.removeListener(_scheduleSync);
    authController.removeListener(_scheduleSync);
    themeController.removeListener(_scheduleSync);
  }

  void _scheduleSync() {
    if (authController.status != AuthStatus.authenticated) {
      if (_lastSignature != null) {
        _lastSignature = null;
        unawaited(notificationService.cancelAll());
      }
      _timer?.cancel();
      return;
    }
    _timer?.cancel();
    _timer = Timer(const Duration(milliseconds: 250), _syncNow);
  }

  Future<void> _syncNow() async {
    final user = authController.user;
    if (authController.status != AuthStatus.authenticated || user == null) {
      return;
    }
    // Wait for the first plans load so we don't wipe reminders with an empty
    // initial list during cold start.
    if (!plansController.hasLoaded && plansController.installments.isEmpty) {
      return;
    }
    final installments = plansController.installments;
    final signature = StringBuffer()
      ..write(user.id)
      ..write('|')
      ..write(user.remindDays.join(','))
      ..write('|')
      ..write(user.remindHour)
      ..write('|')
      ..write(user.overdueReminder)
      ..write('|')
      ..write(themeController.quickBlur)
      ..write('|');
    for (final installment in installments) {
      signature
        ..write(installment.id)
        ..write(':')
        ..write(installment.planId)
        ..write(':')
        ..write(installment.dueDate)
        ..write(':')
        ..write(installment.amount)
        ..write(':')
        ..write(installment.isPaid)
        ..write(':')
        ..write(installment.archived)
        ..write(':')
        ..write(installment.snoozedUntil?.toUtc().toIso8601String() ?? '')
        ..write(':')
        ..write(installment.planTitle)
        ..write(';');
    }
    final value = signature.toString();
    if (value == _lastSignature) return;
    _lastSignature = value;
    await notificationService.syncReminders(
      installments: installments,
      user: user,
      quickBlur: themeController.quickBlur,
    );
  }
}
