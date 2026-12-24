import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'core/api/api_client.dart';
import 'core/config.dart';
import 'core/storage/prefs_store.dart';
import 'core/storage/secure_store.dart';
import 'core/theme/theme_controller.dart';
import 'data/repositories/auth_repository.dart';
import 'features/auth/auth_controller.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();

  final prefs = await SharedPreferences.getInstance();
  final prefsStore = PrefsStore(prefs);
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

  final authController = AuthController(
    repository: authRepository,
    secureStore: secureStore,
    prefsStore: prefsStore,
    themeController: themeController,
  );

  // Global logout ONLY on authenticated 401 UNAUTHORIZED.
  apiClient.onUnauthorized = authController.handleSessionExpired;

  runApp(
    GhestamApp(
      themeController: themeController,
      authController: authController,
    ),
  );

  unawaited(authController.bootstrap());
}
