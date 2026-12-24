import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;

import '../../data/models/installment.dart';
import '../../data/models/user.dart';
import 'reminder_planner.dart';

/// Parsed notification payload. A missing/unknown target routes to Dashboard.
class NotificationTarget {
  const NotificationTarget({this.planId});

  final int? planId;

  static NotificationTarget? parse(String? payload) {
    if (payload == null || payload.isEmpty) return null;
    if (payload == 'dashboard') return const NotificationTarget();
    if (payload.startsWith('plan:')) {
      final id = int.tryParse(payload.substring('plan:'.length));
      if (id != null && id > 0) return NotificationTarget(planId: id);
    }
    return const NotificationTarget();
  }
}

/// Wraps `flutter_local_notifications` in `Asia/Tehran`.
///
/// Safe on unsupported platforms/tests (all plugin calls are guarded). Uses
/// exact alarms when allowed and transparently falls back to inexact alarms.
class NotificationService {
  NotificationService({FlutterLocalNotificationsPlugin? plugin})
    : _plugin = plugin ?? FlutterLocalNotificationsPlugin();

  final FlutterLocalNotificationsPlugin _plugin;

  /// Pending notification tap route consumed by the app shell.
  final ValueNotifier<NotificationTarget?> tapTarget = ValueNotifier(null);

  static const String _channelId = 'ghestam_reminders';
  static const String _channelName = 'یادآوری اقساط';
  static const String _channelDescription = 'یادآوری سررسید اقساط قسطم';

  bool _initialized = false;
  bool _initAttempted = false;
  bool _permissionRequested = false;
  tz.Location? _tehran;
  Future<void> _queue = Future<void>.value();
  int _syncGeneration = 0;

  bool get _mobilePlatform => !kIsWeb && (Platform.isAndroid || Platform.isIOS);

  Future<void> initialize() async {
    if (_initialized || _initAttempted) return;
    _initAttempted = true;
    if (!_mobilePlatform) return;
    try {
      tz_data.initializeTimeZones();
      _tehran = tz.getLocation('Asia/Tehran');
      tz.setLocalLocation(_tehran!);
      const settings = InitializationSettings(
        android: AndroidInitializationSettings('ic_notification'),
        iOS: DarwinInitializationSettings(
          requestAlertPermission: false,
          requestBadgePermission: false,
          requestSoundPermission: false,
        ),
      );
      final ok = await _plugin.initialize(
        settings: settings,
        onDidReceiveNotificationResponse: (response) {
          _handlePayload(response.payload);
        },
      );
      _initialized = ok ?? true;
      if (_initialized) {
        try {
          final launch = await _plugin.getNotificationAppLaunchDetails();
          if (launch?.didNotificationLaunchApp == true) {
            _handlePayload(launch?.notificationResponse?.payload);
          }
        } catch (_) {
          // Launch details are best-effort.
        }
      }
    } catch (_) {
      _initialized = false;
    }
  }

  void _handlePayload(String? payload) {
    final target = NotificationTarget.parse(payload);
    if (target != null) {
      tapTarget.value = target;
    }
  }

  /// Requests notification permission (Android 13+ / iOS). Safe to call
  /// repeatedly; the OS only prompts once.
  Future<bool> requestPermissions() async {
    if (!_initialized) await initialize();
    if (!_initialized) return false;
    try {
      if (Platform.isAndroid) {
        final android = _plugin
            .resolvePlatformSpecificImplementation<
              AndroidFlutterLocalNotificationsPlugin
            >();
        return await android?.requestNotificationsPermission() ?? false;
      }
      if (Platform.isIOS) {
        final ios = _plugin
            .resolvePlatformSpecificImplementation<
              IOSFlutterLocalNotificationsPlugin
            >();
        return await ios?.requestPermissions(
              alert: true,
              badge: true,
              sound: true,
            ) ??
            false;
      }
    } catch (_) {
      // Permission APIs are unavailable on some test/emulator setups.
    }
    return false;
  }

  /// Cancels pending reminders and schedules the deterministic plan.
  Future<void> syncReminders({
    required List<Installment> installments,
    required User user,
    required bool quickBlur,
    DateTime? nowUtc,
  }) {
    final generation = ++_syncGeneration;
    _queue = _queue.then((_) async {
      if (generation != _syncGeneration) return;
      await initialize();
      if (!_initialized || generation != _syncGeneration) return;
      final location = _tehran;
      if (location == null) return;

      final items = ReminderPlanner.plan(
        installments: installments,
        remindDays: user.remindDays,
        remindHour: user.remindHour,
        overdueReminder: user.overdueReminder,
        nowUtc: nowUtc ?? DateTime.now().toUtc(),
        quickBlur: quickBlur,
      );

      if (!_permissionRequested) {
        _permissionRequested = true;
        await requestPermissions();
      }
      if (generation != _syncGeneration) return;

      await _cancelPending();
      if (generation != _syncGeneration) return;

      final exactAllowed = await _canScheduleExact();
      for (final item in items) {
        if (generation != _syncGeneration) return;
        await _scheduleItem(
          item: item,
          location: location,
          preferExact: exactAllowed,
        );
      }
    });
    return _queue;
  }

  /// Cancels ALL scheduled and shown notifications (logout / 401 / offline wipe).
  Future<void> cancelAll() {
    _syncGeneration++;
    _queue = _queue.then((_) async {
      if (!_mobilePlatform) return;
      try {
        await _plugin.cancelAll();
      } catch (_) {
        // Best-effort; never block logout/session expiry.
      }
    });
    return _queue;
  }

  Future<void> _cancelPending() async {
    try {
      await _plugin.cancelAllPendingNotifications();
    } catch (_) {
      try {
        await _plugin.cancelAll();
      } catch (_) {
        // Best-effort.
      }
    }
  }

  Future<bool> _canScheduleExact() async {
    if (!Platform.isAndroid) return true;
    try {
      final android = _plugin
          .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin
          >();
      final can = await android?.canScheduleExactNotifications();
      return can ?? true;
    } catch (_) {
      return false;
    }
  }

  Future<void> _scheduleItem({
    required ReminderPlanItem item,
    required tz.Location location,
    required bool preferExact,
  }) async {
    final scheduled = tz.TZDateTime.from(item.scheduledUtc, location);
    final details = NotificationDetails(
      android: const AndroidNotificationDetails(
        _channelId,
        _channelName,
        channelDescription: _channelDescription,
        importance: Importance.high,
        priority: Priority.high,
        icon: 'ic_notification',
      ),
      iOS: const DarwinNotificationDetails(),
    );
    final match = item.repeatsDaily ? DateTimeComponents.time : null;

    Future<void> scheduleWith(AndroidScheduleMode mode) {
      return _plugin.zonedSchedule(
        id: item.notificationId,
        title: item.title,
        body: item.body,
        scheduledDate: scheduled,
        notificationDetails: details,
        androidScheduleMode: mode,
        matchDateTimeComponents: match,
        payload: item.payload,
      );
    }

    final preferred = preferExact
        ? AndroidScheduleMode.exactAllowWhileIdle
        : AndroidScheduleMode.inexactAllowWhileIdle;
    try {
      await scheduleWith(preferred);
    } catch (_) {
      if (preferred != AndroidScheduleMode.inexactAllowWhileIdle) {
        try {
          await scheduleWith(AndroidScheduleMode.inexactAllowWhileIdle);
        } catch (_) {
          // One failed reminder must not prevent the rest from scheduling.
        }
      }
    }
  }

  void dispose() {
    tapTarget.dispose();
  }
}
