import 'package:cupertino_ui/cupertino_ui.dart';
import 'package:flutter_localizations/flutter_localizations.dart'
    show GlobalWidgetsLocalizations;
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'core/theme/theme_controller.dart';
import 'data/repositories/shares_repository.dart';
import 'features/analytics/analytics_controller.dart';
import 'features/auth/auth_controller.dart';
import 'features/auth/auth_gate.dart';
import 'features/plans/plans_controller.dart';
import 'features/settings/settings_controller.dart';
import 'features/shares/share_accept_controller.dart';
import 'features/shares/share_accept_prompt.dart';

class GhestamApp extends StatelessWidget {
  const GhestamApp({
    super.key,
    required this.themeController,
    required this.authController,
    required this.plansController,
    required this.analyticsController,
    required this.settingsController,
    required this.sharesRepository,
    required this.shareAcceptController,
  });

  final ThemeController themeController;
  final AuthController authController;
  final PlansController plansController;
  final AnalyticsController analyticsController;
  final SettingsController settingsController;
  final SharesRepository sharesRepository;
  final ShareAcceptController shareAcceptController;

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider<ThemeController>.value(value: themeController),
        ChangeNotifierProvider<AuthController>.value(value: authController),
        ChangeNotifierProvider<PlansController>.value(value: plansController),
        ChangeNotifierProvider<AnalyticsController>.value(
          value: analyticsController,
        ),
        ChangeNotifierProvider<SettingsController>.value(
          value: settingsController,
        ),
        Provider<SharesRepository>.value(value: sharesRepository),
        ChangeNotifierProvider<ShareAcceptController>.value(
          value: shareAcceptController,
        ),
      ],
      child: Consumer<ThemeController>(
        builder: (context, themeController, _) {
          return MaterialApp(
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
            home: const ShareAcceptPromptHost(child: AuthGate()),
          );
        },
      ),
    );
  }
}
