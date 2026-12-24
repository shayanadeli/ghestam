import 'dart:async';

import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'core/api/api_client.dart';
import 'core/config.dart';
import 'core/deep_links/deep_link_service.dart';
import 'core/lock/app_lock_controller.dart';
import 'core/lock/biometric_service.dart';
import 'core/notifications/notification_coordinator.dart';
import 'core/notifications/notification_service.dart';
import 'core/storage/offline_cache.dart';
import 'core/storage/prefs_store.dart';
import 'core/storage/secure_store.dart';
import 'core/theme/theme_controller.dart';
import 'data/repositories/analytics_repository.dart';
import 'data/repositories/auth_repository.dart';
import 'data/repositories/pin_repository.dart';
import 'data/repositories/plans_repository.dart';
import 'data/repositories/settings_repository.dart';
import 'data/repositories/shares_repository.dart';
import 'features/analytics/analytics_controller.dart';
import 'features/auth/auth_controller.dart';
import 'features/plans/plans_controller.dart';
import 'features/settings/settings_controller.dart';
import 'features/shares/share_accept_controller.dart';
import 'features/shell/home_tab_controller.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final prefs = await SharedPreferences.getInstance();
  final prefsStore = PrefsStore(prefs);
  final offlineCache = OfflineCache(prefsStore);
  final themeController = ThemeController(prefsStore);
  final secureStore = SecureStore();

  final apiClient = ApiClient(
    client: http.Client(),
    baseUrl: ApiConfig.baseUrl,
    tokenProvider: () async => (await secureStore.readSession())?.token,
  );

  final authRepository = AuthRepository(
    client: apiClient,
    secureStore: secureStore,
  );
  final pinRepository = PinRepository(client: apiClient);
  final plansRepository = PlansRepository(client: apiClient);
  final sharesRepository = SharesRepository(client: apiClient);
  final settingsRepository = SettingsRepository(client: apiClient);
  final analyticsRepository = AnalyticsRepository(client: apiClient);

  final plansController = PlansController(
    repository: plansRepository,
    offlineCache: offlineCache,
  );

  final authController = AuthController(
    repository: authRepository,
    secureStore: secureStore,
    prefsStore: prefsStore,
    themeController: themeController,
    offlineCache: offlineCache,
  );

  final appLockController = AppLockController(
    authController: authController,
    pinRepository: pinRepository,
    biometricService: BiometricService(),
    prefsStore: prefsStore,
    isOffline: () => plansController.offline,
  );

  final analyticsController = AnalyticsController(
    repository: analyticsRepository,
    plansController: plansController,
    authController: authController,
  );

  final settingsController = SettingsController(
    repository: settingsRepository,
    authController: authController,
    themeController: themeController,
    isOffline: () => plansController.offline,
  );

  final shareAcceptController = ShareAcceptController(
    repository: sharesRepository,
    plansController: plansController,
    authController: authController,
  );
  final deepLinkService = DeepLinkService();
  final notificationService = NotificationService();
  final homeTabController = HomeTabController();

  final notificationCoordinator = NotificationCoordinator(
    notificationService: notificationService,
    authController: authController,
    plansController: plansController,
    themeController: themeController,
  );

  // Logout / 401 wipes in-memory and cached plans/analytics/invite state.
  authController.onLocalDataWiped = () async {
    shareAcceptController.clearAfterLogout();
    analyticsController.reset();
    await plansController.clearAfterLogout();
  };

  // Cancel ALL local reminders immediately on logout / 401 session expiry.
  authController.onSessionEnding = notificationService.cancelAll;

  // Global logout ONLY on authenticated 401 UNAUTHORIZED.
  apiClient.onUnauthorized = authController.handleSessionExpired;

  runApp(
    GhestamApp(
      themeController: themeController,
      authController: authController,
      appLockController: appLockController,
      homeTabController: homeTabController,
      notificationService: notificationService,
      plansController: plansController,
      analyticsController: analyticsController,
      settingsController: settingsController,
      sharesRepository: sharesRepository,
      shareAcceptController: shareAcceptController,
    ),
  );

  unawaited(notificationService.initialize());
  notificationCoordinator.start();
  unawaited(
    deepLinkService.start(
      onShareToken: shareAcceptController.submitToken,
    ),
  );
  unawaited(authController.bootstrap());
}
