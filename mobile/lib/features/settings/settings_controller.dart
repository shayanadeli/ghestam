import 'package:flutter/foundation.dart';

import '../../core/api/api_error.dart';
import '../../core/theme/palettes.dart';
import '../../core/theme/theme_controller.dart';
import '../../data/repositories/settings_repository.dart';
import '../auth/auth_controller.dart';

/// Handles settings mutations, syncing local theme state with the server and
/// updating the in-memory (never cached) secret links.
class SettingsController extends ChangeNotifier {
  SettingsController({
    required this.repository,
    required this.authController,
    required this.themeController,
    this.isOffline,
  });

  final SettingsRepository repository;
  final AuthController authController;
  final ThemeController themeController;
  final bool Function()? isOffline;

  bool _busy = false;

  bool get busy => _busy;

  static const String offlineMessage =
      'در حالت آفلاین امکان ذخیره تنظیمات وجود ندارد. برای ویرایش، اتصال اینترنت را برقرار کنید.';

  bool get _offline => isOffline?.call() ?? false;

  Future<String?> updateProfile({
    required String name,
    required int? monthlyIncome,
  }) async {
    final trimmedName = name.trim();
    if (trimmedName.isEmpty) {
      return 'نام نمایشی نمی‌تواند خالی باشد.';
    }
    if (monthlyIncome != null && monthlyIncome < 0) {
      return 'درآمد ماهانه باید عددی صحیح و نامنفی باشد.';
    }
    return _execute(() async {
      final user = await repository.updateSettings(<String, dynamic>{
        'name': trimmedName,
        'monthly_income': monthlyIncome,
      });
      await authController.applySettingsUser(user);
    });
  }

  Future<String?> updateTheme(AppPaletteId id) async {
    final guard = _mutationGuard();
    if (guard != null) return guard;
    if (themeController.paletteId == id) return null;

    final previous = themeController.paletteId;
    await themeController.setPalette(id);
    _busy = true;
    notifyListeners();
    try {
      final user = await repository.updateSettings(<String, dynamic>{
        'theme': id.name,
      });
      await authController.applySettingsUser(user);
      return null;
    } catch (error) {
      await themeController.setPalette(previous);
      return _messageFor(error);
    } finally {
      _busy = false;
      notifyListeners();
    }
  }

  Future<String?> updateColorMode(AppColorMode mode) async {
    final guard = _mutationGuard();
    if (guard != null) return guard;
    if (themeController.colorMode == mode) return null;

    final previous = themeController.colorMode;
    await themeController.setColorMode(mode);
    _busy = true;
    notifyListeners();
    try {
      final user = await repository.updateSettings(<String, dynamic>{
        'color_mode': mode.name,
      });
      await authController.applySettingsUser(user);
      return null;
    } catch (error) {
      await themeController.setColorMode(previous);
      return _messageFor(error);
    } finally {
      _busy = false;
      notifyListeners();
    }
  }

  Future<String?> updateReminders({
    required List<int> remindDays,
    required int remindHour,
    bool? weeklySummary,
    bool? overdueReminder,
  }) async {
    if (remindHour < 0 || remindHour > 23) {
      return 'ساعت یادآوری باید بین ۰ تا ۲۳ باشد.';
    }
    if (remindDays.any((day) => day < 0 || day > 30)) {
      return 'روزهای یادآوری باید بین ۰ تا ۳۰ باشند.';
    }
    final uniqueDays = remindDays.toSet().toList()..sort((a, b) => b.compareTo(a));
    final payload = <String, dynamic>{
      'remind_days': uniqueDays,
      'remind_hour': remindHour,
      'weekly_summary': ?weeklySummary,
      'overdue_reminder': ?overdueReminder,
    };
    return _execute(() async {
      final user = await repository.updateSettings(payload);
      await authController.applySettingsUser(user);
    });
  }

  Future<String?> updateWeeklySummary(bool value) => _execute(() async {
        final user = await repository.updateSettings(<String, dynamic>{
          'weekly_summary': value,
        });
        await authController.applySettingsUser(user);
      });

  Future<String?> updateOverdueReminder(bool value) => _execute(() async {
        final user = await repository.updateSettings(<String, dynamic>{
          'overdue_reminder': value,
        });
        await authController.applySettingsUser(user);
      });

  Future<String?> regenerateLoginLink() async {
    return _execute(() async {
      final token = await repository.regenerateLoginLink();
      final current = authController.user;
      if (current == null) return;
      await authController.applySettingsUser(
        current.copyWith(loginToken: token),
      );
    });
  }

  Future<String?> regenerateIcsLink() async {
    return _execute(() async {
      final token = await repository.regenerateIcsLink();
      final current = authController.user;
      if (current == null) return;
      await authController.applySettingsUser(
        current.copyWith(icsToken: token),
      );
    });
  }

  String? _mutationGuard() {
    if (_busy) return 'در حال ذخیره تغییرات؛ لطفاً چند لحظه صبر کنید.';
    if (_offline) return offlineMessage;
    return null;
  }

  Future<String?> _execute(Future<void> Function() action) async {
    final guard = _mutationGuard();
    if (guard != null) return guard;
    _busy = true;
    notifyListeners();
    try {
      await action();
      return null;
    } catch (error) {
      return _messageFor(error);
    } finally {
      _busy = false;
      notifyListeners();
    }
  }

  String _messageFor(Object error) {
    if (error is ApiError) {
      return error.message.isEmpty ? ApiErrorMessages.unknown : error.message;
    }
    if (error is ArgumentError) {
      return 'مقادیر واردشده نامعتبر است.';
    }
    return ApiErrorMessages.unknown;
  }
}
