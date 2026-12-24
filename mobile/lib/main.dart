import 'dart:async';

import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'core/api/api_client.dart';
import 'core/config.dart';
import 'core/deep_links/deep_link_service.dart';
import 'core/storage/offline_cache.dart';
import 'core/storage/prefs_store.dart';
import 'core/storage/secure_store.dart';
import 'core/theme/theme_controller.dart';
import 'data/repositories/analytics_repository.dart';
import 'data/repositories/auth_repository.dart';
import 'data/repositories/plans_repository.dart';
import 'data/repositories/settings_repository.dart';
import 'data/repositories/shares_repository.dart';
import 'features/analytics/analytics_controller.dart';
import 'features/auth/auth_controller.dart';
import 'features/plans/plans_controller.dart';
import 'features/settings/settings_controller.dart';
import 'features/shares/share_accept_controller.dart';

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

  // Logout / 401 wipes in-memory and cached plans/analytics/invite state.
  authController.onLocalDataWiped = () async {
    shareAcceptController.clearAfterLogout();
    analyticsController.reset();
    await plansController.clearAfterLogout();
  };

  // Global logout ONLY on authenticated 401 UNAUTHORIZED.
  apiClient.onUnauthorized = authController.handleSessionExpired;

  runApp(
    GhestamApp(
      themeController: themeController,
      authController: authController,
      plansController: plansController,
      analyticsController: analyticsController,
      settingsController: settingsController,
      sharesRepository: sharesRepository,
      shareAcceptController: shareAcceptController,
    ),
  );

  unawaited(
    deepLinkService.start(
      onShareToken: shareAcceptController.submitToken,
    ),
  );
  unawaited(authController.bootstrap());
}
