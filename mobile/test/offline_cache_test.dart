import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/storage/offline_cache.dart';
import 'package:ghestam_mobile/core/storage/prefs_store.dart';
import 'package:ghestam_mobile/data/models/installment.dart';
import 'package:ghestam_mobile/data/models/plan.dart';
import 'package:ghestam_mobile/data/models/user.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _loginToken = 'login-secret-0123456789abcdef0123456789abcdef01234567';
const String _icsToken = 'ics-secret-0123456789abcdef01234567';
const String _shareToken = 'share-secret-0123456789abcdef01234567';

User _sampleUser() => User(
      id: 1,
      telegramId: 12345,
      chatId: 12345,
      name: 'کاربر قسطم',
      monthlyIncome: 25000000,
      remindDays: const [3, 1, 0],
      remindHour: 9,
      weeklySummary: true,
      theme: 'green',
      colorMode: 'dark',
      icsToken: _icsToken,
      loginToken: _loginToken,
      overdueReminder: false,
      pinEnabled: true,
      createdAt: DateTime.utc(2026, 12, 3),
    );

Plan _samplePlan({int id = 1}) => Plan(
      id: id,
      userId: 1,
      title: 'گوشی موبایل',
      provider: 'store',
      planType: PlanType.installment,
      sayadiId: '',
      recipientName: '',
      paymentInfo: 'IR123',
      installmentCount: 2,
      firstDueDate: '2026-12-23',
      intervalMonths: 1,
      defaultAmount: 3500000,
      note: '',
      archived: false,
      createdAt: DateTime.utc(2026, 12, 3),
      accessRole: PlanRole.owner,
      shareRatio: 1,
      ownerName: null,
    );

Installment _sampleInstallment({
  int id = 10,
  int planId = 1,
  int amount = 3500000,
  DateTime? paidAt,
  String receiptFileId = '',
}) =>
    Installment(
      id: id,
      planId: planId,
      dueDate: '2026-12-23',
      amount: amount,
      paidAt: paidAt,
      snoozedUntil: null,
      planTitle: 'گوشی موبایل',
      provider: 'store',
      archived: false,
      receiptNote: '',
      receiptFileId: receiptFileId.isEmpty ? null : receiptFileId,
      hasReceipt: receiptFileId.isNotEmpty,
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late SharedPreferences prefs;
  late PrefsStore store;
  late OfflineCache cache;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    prefs = await SharedPreferences.getInstance();
    store = PrefsStore(prefs);
    cache = OfflineCache(store);
  });

  group('sanitizeJsonForCache', () {
    test('strips secret token keys recursively but keeps other fields', () {
      final sanitized = sanitizeJsonForCache(<String, dynamic>{
        'login_token': _loginToken,
        'ics_token': _icsToken,
        'share_token': _shareToken,
        'share_url': 'https://example.test/share/$_shareToken',
        'pin_hash': 'hash',
        'name': 'کاربر',
        'nested': <String, dynamic>{
          'login_token': _loginToken,
          'items': <Object?>[
            <String, dynamic>{'ics_token': _icsToken, 'ok': 1},
            'plain',
          ],
        },
      }) as Map<String, dynamic>;

      expect(sanitized.containsKey('login_token'), isFalse);
      expect(sanitized.containsKey('ics_token'), isFalse);
      expect(sanitized.containsKey('share_token'), isFalse);
      expect(sanitized.containsKey('share_url'), isFalse);
      expect(sanitized.containsKey('pin_hash'), isFalse);
      expect(sanitized['name'], 'کاربر');
      final nested = sanitized['nested'] as Map<String, dynamic>;
      expect(nested.containsKey('login_token'), isFalse);
      final items = nested['items'] as List<dynamic>;
      expect((items[0] as Map<String, dynamic>).containsKey('ics_token'), isFalse);
      expect((items[0] as Map<String, dynamic>)['ok'], 1);
    });
  });

  group('OfflineCache profile', () {
    test('writes only non-secret profile fields and never tokens', () async {
      await cache.writeProfile(_sampleUser());

      final keys = prefs.getKeys().where((k) => k.startsWith('cache_'));
      expect(keys, contains('cache_profile'));
      for (final key in keys) {
        final raw = prefs.getString(key) ?? '';
        expect(raw, isNot(contains(_loginToken)));
        expect(raw, isNot(contains(_icsToken)));
        expect(raw, isNot(contains(_shareToken)));
        expect(raw, isNot(contains('login_token')));
        expect(raw, isNot(contains('ics_token')));
        expect(raw, isNot(contains('share_token')));
      }

      final profile = cache.readProfile();
      expect(profile, isNotNull);
      expect(profile!.name, 'کاربر قسطم');
      expect(profile.monthlyIncome, 25000000);
      expect(profile.theme, 'green');
      expect(profile.colorMode, 'dark');
      expect(profile.remindDays, [3, 1, 0]);
      expect(profile.remindHour, 9);
      expect(profile.weeklySummary, isTrue);
      expect(profile.overdueReminder, isFalse);
      expect(profile.pinEnabled, isTrue);

      final restored = profile.toUser();
      expect(restored.loginToken, isEmpty);
      expect(restored.icsToken, isEmpty);
      expect(restored.name, 'کاربر قسطم');
    });

    test('returns null for corrupt profile cache instead of throwing', () async {
      await store.writeCache(OfflineCache.profileKey, '{not-json');
      expect(cache.readProfile(), isNull);

      await store.writeCache(OfflineCache.profileKey, jsonEncode('[]'));
      expect(cache.readProfile(), isNull);
    });
  });

  group('OfflineCache plans', () {
    test('round-trips plans and installments and strips any secret fields',
        () async {
      await cache.writePlans(
        plans: [_samplePlan()],
        installments: [
          _sampleInstallment(),
          _sampleInstallment(
            id: 11,
            amount: 1200000,
            paidAt: DateTime.utc(2026, 12, 20),
            receiptFileId: 'file-123',
          ),
        ],
      );

      final raw = prefs.getString('cache_plans') ?? '';
      expect(raw, isNotEmpty);
      expect(raw, isNot(contains('login_token')));
      expect(raw, isNot(contains('ics_token')));
      expect(raw, isNot(contains('share_token')));

      final snapshot = cache.readPlans();
      expect(snapshot, isNotNull);
      expect(snapshot!.plans, hasLength(1));
      expect(snapshot.plans.single.title, 'گوشی موبایل');
      expect(snapshot.plans.single.planType, PlanType.installment);
      expect(snapshot.installments, hasLength(2));
      expect(snapshot.installments[0].isPaid, isFalse);
      expect(snapshot.installments[1].isPaid, isTrue);
      expect(snapshot.installments[1].amount, 1200000);
      expect(snapshot.installments[1].hasReceipt, isTrue);
      expect(snapshot.cachedAt.isUtc, isTrue);
      expect(
        snapshot.cachedAt.isAfter(DateTime.utc(2000)),
        isTrue,
      );
    });

    test('returns null for corrupt plans cache instead of throwing', () async {
      await store.writeCache(OfflineCache.plansKey, '{"plans": "oops"}');
      expect(cache.readPlans(), isNull);

      await store.writeCache(OfflineCache.plansKey, '<<<bad');
      expect(cache.readPlans(), isNull);
    });

    test('clear removes cache entries but preserves UI preferences', () async {
      await store.setThemeId('teal');
      await store.setColorModeId('dark');
      await store.setQuickBlur(true);
      await cache.writeProfile(_sampleUser());
      await cache.writePlans(
        plans: [_samplePlan()],
        installments: [_sampleInstallment()],
      );

      await cache.clear();

      expect(prefs.getKeys().where((k) => k.startsWith('cache_')), isEmpty);
      expect(store.themeId, 'teal');
      expect(store.colorModeId, 'dark');
      expect(store.quickBlur, isTrue);
    });

    test('PrefsStore.clearAll wipes UI preferences and cache', () async {
      await store.setThemeId('teal');
      await store.setColorModeId('dark');
      await store.setQuickBlur(true);
      await cache.writeProfile(_sampleUser());
      await cache.writePlans(
        plans: [_samplePlan()],
        installments: [_sampleInstallment()],
      );

      await store.clearAll();

      expect(prefs.getKeys(), isEmpty);
    });
  });
}
