import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_localizations/flutter_localizations.dart'
    show GlobalWidgetsLocalizations;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'core/lock/app_lock_controller.dart';
import 'core/notifications/notification_service.dart';
import 'core/theme/theme_controller.dart';
import 'data/repositories/shares_repository.dart';
import 'features/analytics/analytics_controller.dart';
import 'features/auth/auth_controller.dart';
import 'features/auth/auth_gate.dart';
import 'features/plans/plan_detail_screen.dart';
import 'features/plans/plans_controller.dart';
import 'features/settings/settings_controller.dart';
import 'features/shares/share_accept_controller.dart';
import 'features/shares/share_accept_prompt.dart';
import 'features/shell/home_tab_controller.dart';

class GhestamApp extends StatefulWidget {
  const GhestamApp({
    super.key,
    required this.themeController,
    required this.authController,
    required this.appLockController,
    required this.homeTabController,
    required this.notificationService,
    required this.plansController,
    required this.analyticsController,
    required this.settingsController,
    required this.sharesRepository,
    required this.shareAcceptController,
  });

  final ThemeController themeController;
  final AuthController authController;
  final AppLockController appLockController;
  final HomeTabController homeTabController;
  final NotificationService notificationService;
  final PlansController plansController;
  final AnalyticsController analyticsController;
  final SettingsController settingsController;
  final SharesRepository sharesRepository;
  final ShareAcceptController shareAcceptController;

  @override
  State<GhestamApp> createState() => _GhestamAppState();
}

class _GhestamAppState extends State<GhestamApp> with WidgetsBindingObserver {
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();
  late bool _wasLocked;
  late AuthStatus _lastAuthStatus;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _wasLocked = widget.appLockController.locked;
    _lastAuthStatus = widget.authController.status;
    widget.appLockController.addListener(_handleAppLockChanged);
    widget.authController.addListener(_handleAuthChanged);
  }

  @override
  void dispose() {
    widget.appLockController.removeListener(_handleAppLockChanged);
    widget.authController.removeListener(_handleAuthChanged);
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      widget.appLockController.onAppResumed();
    }
  }

  /// Pops pushed pages, sheets, and dialogs so the lock screen (or login) can
  /// never be bypassed by a route left above the home route.
  void _dismissRoutesAboveHome() {
    _navigatorKey.currentState?.popUntil((route) => route.isFirst);
  }

  void _handleAppLockChanged() {
    final locked = widget.appLockController.locked;
    if (locked && !_wasLocked) {
      _dismissRoutesAboveHome();
    }
    _wasLocked = locked;
  }

  void _handleAuthChanged() {
    final status = widget.authController.status;
    if (_lastAuthStatus == AuthStatus.authenticated &&
        status != AuthStatus.authenticated) {
      _dismissRoutesAboveHome();
    }
    _lastAuthStatus = status;
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<ThemeController>.value(
          value: widget.themeController,
        ),
        ChangeNotifierProvider<AuthController>.value(
          value: widget.authController,
        ),
        ChangeNotifierProvider<AppLockController>.value(
          value: widget.appLockController,
        ),
        ChangeNotifierProvider<HomeTabController>.value(
          value: widget.homeTabController,
        ),
        ChangeNotifierProvider<PlansController>.value(
          value: widget.plansController,
        ),
        ChangeNotifierProvider<AnalyticsController>.value(
          value: widget.analyticsController,
        ),
        ChangeNotifierProvider<SettingsController>.value(
          value: widget.settingsController,
        ),
        Provider<SharesRepository>.value(value: widget.sharesRepository),
        Provider<NotificationService>.value(value: widget.notificationService),
        ChangeNotifierProvider<ShareAcceptController>.value(
          value: widget.shareAcceptController,
        ),
      ],
      child: Consumer<ThemeController>(
        builder: (context, themeController, _) {
          return MaterialApp(
            navigatorKey: _navigatorKey,
            title: 'قسطم',
            debugShowCheckedModeBanner: false,
            theme: themeController.lightTheme,
            darkTheme: themeController.darkTheme,
            themeMode: themeController.themeMode,
            locale: const Locale('fa'),
            supportedLocales: const [Locale('fa')],
            localizationsDelegates: const [
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            builder: (context, child) {
              return Directionality(
                textDirection: TextDirection.rtl,
                child: child ?? const SizedBox.shrink(),
              );
            },
            home: _NotificationTapHost(
              notificationService: widget.notificationService,
              child: const ShareAcceptPromptHost(child: AuthGate()),
            ),
          );
        },
      ),
    );
  }
}

/// Routes a notification tap to the target plan (or Dashboard fallback) once
/// the user is authenticated and the app lock is unlocked.
class _NotificationTapHost extends StatefulWidget {
  const _NotificationTapHost({
    required this.notificationService,
    required this.child,
  });

  final NotificationService notificationService;
  final Widget child;

  @override
  State<_NotificationTapHost> createState() => _NotificationTapHostState();
}

class _NotificationTapHostState extends State<_NotificationTapHost> {
  @override
  void initState() {
    super.initState();
    widget.notificationService.tapTarget.addListener(_handleTarget);
    WidgetsBinding.instance.addPostFrameCallback((_) => _handleTarget());
  }

  @override
  void dispose() {
    widget.notificationService.tapTarget.removeListener(_handleTarget);
    super.dispose();
  }

  void _handleTarget() {
    if (!mounted) return;
    final target = widget.notificationService.tapTarget.value;
    if (target == null) return;
    final status = context.read<AuthController>().status;
    final locked = context.read<AppLockController>().locked;
    if (status != AuthStatus.authenticated || locked) return;

    widget.notificationService.tapTarget.value = null;
    final navigator = Navigator.of(context);
    navigator.popUntil((route) => route.isFirst);
    final planId = target.planId;
    if (planId != null) {
      navigator.push(
        MaterialPageRoute<void>(
          builder: (_) => PlanDetailScreen(planId: planId),
        ),
      );
      return;
    }
    context.read<HomeTabController>().select(0);
  }

  @override
  Widget build(BuildContext context) {
    final status = context.watch<AuthController>().status;
    final locked = context.watch<AppLockController>().locked;
    if (status == AuthStatus.authenticated && !locked) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _handleTarget());
    }
    return widget.child;
  }
}
