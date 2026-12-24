import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/api/api_client.dart';
import 'package:ghestam_mobile/core/config.dart';
import 'package:ghestam_mobile/core/storage/prefs_store.dart';
import 'package:ghestam_mobile/core/storage/secure_store.dart';
import 'package:ghestam_mobile/core/theme/palettes.dart';
import 'package:ghestam_mobile/core/theme/theme_controller.dart';
import 'package:ghestam_mobile/data/repositories/auth_repository.dart';
import 'package:ghestam_mobile/features/auth/auth_controller.dart';
import 'package:ghestam_mobile/features/auth/login_screen.dart';
import 'package:ghestam_mobile/features/legal/legal_sheet.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _MemorySecureStore extends SecureStore {
  AuthSession? _session;

  @override
  Future<AuthSession?> readSession() async => _session;

  @override
  Future<void> writeSession(AuthSession session) async {
    _session = session;
  }

  @override
  Future<void> clear() async {
    _session = null;
  }
}

Future<AuthController> _buildAuthController() async {
  SharedPreferences.setMockInitialValues({});
  final prefs = PrefsStore(await SharedPreferences.getInstance());
  final theme = ThemeController(prefs);
  final secure = _MemorySecureStore();
  final client = MockClient(
    (_) async => http.Response(
      '{"error":"not found","code":"NOT_FOUND"}',
      404,
      headers: {'content-type': 'application/json; charset=utf-8'},
    ),
  );
  final api = ApiClient(
    client: client,
    baseUrl: 'https://example.test',
    tokenProvider: () async => null,
  );
  return AuthController(
    repository: AuthRepository(client: api, secureStore: secure),
    secureStore: secure,
    prefsStore: prefs,
    themeController: theme,
  );
}

void main() {
  group('Palette contrast (WCAG AA)', () {
    test('contrastRatio helper matches black/white extremes', () {
      expect(
        contrastRatio(const Color(0xFF000000), const Color(0xFFFFFFFF)),
        closeTo(21.0, 0.01),
      );
      expect(
        contrastRatio(const Color(0xFF777777), const Color(0xFF777777)),
        closeTo(1.0, 0.001),
      );
    });

    test('all 4 palettes in light and dark meet readable contrast', () {
      expect(themeList.map((palette) => palette.id).toList(), [
        AppPaletteId.navy,
        AppPaletteId.green,
        AppPaletteId.teal,
        AppPaletteId.graphite,
      ]);

      for (final palette in themeList) {
        final light = buildAppTheme(palette, Brightness.light);
        final dark = buildAppTheme(palette, Brightness.dark);

        // Normal text and button labels: >= 4.5:1.
        expect(
          contrastRatio(
            light.colorScheme.onSurface,
            light.scaffoldBackgroundColor,
          ),
          greaterThanOrEqualTo(4.5),
          reason: '${palette.id.name} light body text',
        );
        expect(
          contrastRatio(light.colorScheme.onPrimary, light.colorScheme.primary),
          greaterThanOrEqualTo(4.5),
          reason: '${palette.id.name} light primary button label',
        );
        expect(
          contrastRatio(
            light.colorScheme.primary,
            light.scaffoldBackgroundColor,
          ),
          greaterThanOrEqualTo(4.5),
          reason: '${palette.id.name} light primary text/badge',
        );
        expect(
          contrastRatio(
            light.colorScheme.primary,
            blendOver(
              light.colorScheme.primary.withValues(alpha: 0.14),
              light.scaffoldBackgroundColor,
            ),
          ),
          greaterThanOrEqualTo(4.5),
          reason: '${palette.id.name} light tinted badge',
        );

        expect(
          contrastRatio(
            dark.colorScheme.onSurface,
            dark.scaffoldBackgroundColor,
          ),
          greaterThanOrEqualTo(4.5),
          reason: '${palette.id.name} dark body text',
        );
        expect(
          contrastRatio(dark.colorScheme.onPrimary, dark.colorScheme.primary),
          greaterThanOrEqualTo(4.5),
          reason: '${palette.id.name} dark primary button label',
        );
        expect(
          contrastRatio(dark.colorScheme.primary, dark.scaffoldBackgroundColor),
          greaterThanOrEqualTo(4.5),
          reason: '${palette.id.name} dark primary text/badge',
        );
        expect(
          contrastRatio(
            dark.colorScheme.primary,
            blendOver(
              dark.colorScheme.primary.withValues(alpha: 0.14),
              dark.scaffoldBackgroundColor,
            ),
          ),
          greaterThanOrEqualTo(4.5),
          reason: '${palette.id.name} dark tinted badge',
        );

        // Large/UI component minimum (non-text indicators, outlines, etc.).
        expect(
          contrastRatio(
            light.colorScheme.primary,
            light.scaffoldBackgroundColor,
          ),
          greaterThanOrEqualTo(3.0),
          reason: '${palette.id.name} light UI component',
        );
        expect(
          contrastRatio(dark.colorScheme.primary, dark.scaffoldBackgroundColor),
          greaterThanOrEqualTo(3.0),
          reason: '${palette.id.name} dark UI component',
        );
      }
    });
  });

  group('Login legal consent and LegalSheet', () {
    testWidgets('LoginScreen displays consent notice with legal links', (
      tester,
    ) async {
      final auth = await _buildAuthController();
      addTearDown(auth.dispose);

      await tester.pumpWidget(
        ChangeNotifierProvider<AuthController>.value(
          value: auth,
          child: MaterialApp(
            theme: buildAppTheme(themeList.first, Brightness.light),
            home: const LoginScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(
        find.text(
          'ورود به قسطم به معنای پذیرش قوانین استفاده و حریم خصوصی است.',
        ),
        findsOneWidget,
      );
      expect(find.text('قوانین استفاده'), findsOneWidget);
      expect(find.text('حریم خصوصی'), findsOneWidget);

      await tester.ensureVisible(find.text('قوانین استفاده'));
      await tester.tap(find.text('قوانین استفاده'));
      await tester.pumpAndSettle();

      expect(find.text('اسناد و پشتیبانی قسطم'), findsOneWidget);
      expect(find.textContaining('عدم وابستگی رسمی'), findsOneWidget);
      expect(find.textContaining('سامانه صیاد'), findsOneWidget);
    });

    testWidgets('LegalSheet renders Privacy and Financial Disclaimer tabs', (
      tester,
    ) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: buildAppTheme(themeList.first, Brightness.light),
          home: const Scaffold(
            body: Align(alignment: Alignment.bottomCenter, child: LegalSheet()),
          ),
        ),
      );
      await tester.pumpAndSettle();

      // Privacy view.
      expect(find.text('حریم خصوصی'), findsWidgets);
      expect(find.textContaining('هیچ SDK تبلیغاتی'), findsOneWidget);
      expect(find.textContaining('هیچ دسترسی غیرضروری'), findsOneWidget);
      expect(find.textContaining('درخواست حذف کامل داده‌ها'), findsOneWidget);
      expect(
        find.byWidgetPredicate(
          (widget) =>
              widget is SelectableText &&
              (widget.data ?? '').contains('/privacy'),
        ),
        findsOneWidget,
      );
      expect(
        find.byWidgetPredicate(
          (widget) => widget is SelectableText && widget.data == '@ghestmbot',
        ),
        findsOneWidget,
      );

      // Terms & financial disclaimer view.
      await tester.tap(find.text('قوانین استفاده و سلب مسئولیت'));
      await tester.pumpAndSettle();

      expect(
        find.textContaining('ابزار شخصی برای یادآوری و پیگیری'),
        findsOneWidget,
      );
      expect(find.textContaining('بانک مرکزی'), findsOneWidget);
      expect(find.textContaining('سامانه صیاد'), findsOneWidget);
      expect(find.textContaining('جریمه دیرکرد'), findsOneWidget);
      expect(
        find.byWidgetPredicate(
          (widget) =>
              widget is SelectableText &&
              (widget.data ?? '').contains('/terms'),
        ),
        findsOneWidget,
      );
      expect(ApiConfig.privacyPolicyUrl, endsWith('/privacy'));
      expect(ApiConfig.termsUrl, endsWith('/terms'));
    });
  });
}
