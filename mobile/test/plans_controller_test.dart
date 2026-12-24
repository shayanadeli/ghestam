import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/api/api_client.dart';
import 'package:ghestam_mobile/core/api/api_error.dart';
import 'package:ghestam_mobile/core/storage/offline_cache.dart';
import 'package:ghestam_mobile/core/storage/prefs_store.dart';
import 'package:ghestam_mobile/data/models/installment.dart';
import 'package:ghestam_mobile/data/models/plan.dart';
import 'package:ghestam_mobile/data/repositories/plans_repository.dart';
import 'package:ghestam_mobile/features/plans/plans_controller.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakePlansRepository extends PlansRepository {
  FakePlansRepository()
      : super(
          client: ApiClient(
            client: MockClient((_) async => http.Response('{}', 200)),
            baseUrl: 'https://example.test',
          ),
        );

  Future<PlansListResponse> Function()? onFetch;
  Future<PlanCreateResponse> Function(Map<String, dynamic> payload)? onCreate;
  Future<PlansListResponse> Function(int id, Map<String, dynamic> payload)?
      onUpdate;
  Future<PlansListResponse> Function(int id)? onDelete;
  Future<InstallmentPatchResponse> Function(
    int id,
    Map<String, dynamic> payload,
  )? onPatchInstallment;

  int fetchCalls = 0;
  final List<Map<String, dynamic>> createCalls = [];
  final List<(int, Map<String, dynamic>)> updateCalls = [];
  final List<int> deleteCalls = [];
  final List<(int, Map<String, dynamic>)> patchInstallmentCalls = [];

  @override
  Future<PlansListResponse> fetchPlans() {
    fetchCalls++;
    final handler = onFetch;
    if (handler == null) throw StateError('fetchPlans not configured');
    return handler();
  }

  @override
  Future<PlanCreateResponse> createPlan(Map<String, dynamic> payload) {
    createCalls.add(Map<String, dynamic>.from(payload));
    final handler = onCreate;
    if (handler == null) throw StateError('createPlan not configured');
    return handler(payload);
  }

  @override
  Future<PlansListResponse> updatePlan(
    int id,
    Map<String, dynamic> payload,
  ) {
    updateCalls.add((id, Map<String, dynamic>.from(payload)));
    final handler = onUpdate;
    if (handler == null) throw StateError('updatePlan not configured');
    return handler(id, payload);
  }

  @override
  Future<PlansListResponse> deletePlan(int id) {
    deleteCalls.add(id);
    final handler = onDelete;
    if (handler == null) throw StateError('deletePlan not configured');
    return handler(id);
  }

  @override
  Future<InstallmentPatchResponse> patchInstallment(
    int id,
    Map<String, dynamic> payload,
  ) {
    patchInstallmentCalls.add((id, Map<String, dynamic>.from(payload)));
    final handler = onPatchInstallment;
    if (handler == null) {
      throw StateError('patchInstallment not configured');
    }
    return handler(id, payload);
  }
}

Plan _plan({
  int id = 1,
  String title = 'گوشی موبایل',
  PlanRole role = PlanRole.owner,
  bool archived = false,
  int count = 3,
}) =>
    Plan(
      id: id,
      userId: 1,
      title: title,
      provider: 'store',
      planType: PlanType.installment,
      sayadiId: '',
      recipientName: '',
      paymentInfo: '',
      installmentCount: count,
      firstDueDate: '2026-12-10',
      intervalMonths: 1,
      defaultAmount: 100000,
      note: '',
      archived: archived,
      createdAt: DateTime.utc(2026, 12, 3),
      accessRole: role,
      shareRatio: 1,
      ownerName: role == PlanRole.owner ? null : 'مالک دیگر',
    );

Installment _installment({
  required int id,
  required int planId,
  required String dueDate,
  int amount = 100000,
  DateTime? paidAt,
}) =>
    Installment(
      id: id,
      planId: planId,
      dueDate: dueDate,
      amount: amount,
      paidAt: paidAt,
      snoozedUntil: null,
      planTitle: 'گوشی موبایل',
      provider: 'store',
      archived: false,
      receiptNote: '',
      receiptFileId: null,
      hasReceipt: false,
    );

const ApiError _networkError = ApiError(
  code: ApiErrorCodes.network,
  message: ApiErrorMessages.network,
);

const ApiError _notFoundError = ApiError(
  code: ApiErrorCodes.notFound,
  message: 'پلن پیدا نشد.',
  httpStatus: 404,
);

PlansListResponse _baseResponse() => PlansListResponse(
      plans: [_plan()],
      installments: [
        _installment(
          id: 10,
          planId: 1,
          dueDate: '2026-12-20',
          amount: 100000,
        ),
        _installment(
          id: 11,
          planId: 1,
          dueDate: '2026-12-10',
          amount: 50000,
          paidAt: DateTime.utc(2026, 12, 9),
        ),
        _installment(
          id: 12,
          planId: 1,
          dueDate: '2026-12-31',
          amount: 70000,
        ),
      ],
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  late FakePlansRepository repo;
  late OfflineCache cache;
  late PlansController controller;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final prefs = await SharedPreferences.getInstance();
    final store = PrefsStore(prefs);
    cache = OfflineCache(store);
    repo = FakePlansRepository();
    controller = PlansController(repository: repo, offlineCache: cache);
  });

  group('load and derived state', () {
    test('loadInitial fetches, derives dashboard values, and caches snapshot',
        () async {
      final archivedPlan = _plan(
        id: 2,
        title: 'بایگانی',
        archived: true,
        count: 1,
      );
      repo.onFetch = () async => PlansListResponse(
            plans: [_plan(), archivedPlan],
            installments: [
              ..._baseResponse().installments,
              _installment(
                id: 20,
                planId: 2,
                dueDate: '2026-12-15',
                amount: 999000,
              ),
            ],
          );

      await controller.loadInitial();

      expect(controller.hasLoaded, isTrue);
      expect(controller.loading, isFalse);
      expect(controller.offline, isFalse);
      expect(controller.errorMessage, isNull);
      expect(controller.plans, hasLength(2));
      expect(controller.installments, hasLength(4));

      // Archived plan/installment is excluded from active totals/lists.
      expect(controller.totalRemainingAmount, 170000);
      expect(controller.totalPaidAmount, 50000);
      expect(controller.totalActiveAmount, 220000);
      expect(controller.paidProgress, closeTo(50000 / 220000, 1e-9));
      // Only active installments falling in the current Jalali month (Dey).
      expect(controller.thisMonthDueTotal('2026-12-24'), 70000);
      expect(controller.thisMonthDueTotal('2027-02-01'), 0);
      expect(controller.unpaidUpcoming.map((i) => i.id), [10, 12]);

      expect(controller.installmentsForPlan(1).map((i) => i.id), [11, 10, 12]);
      expect(controller.paidCountForPlan(controller.plans.first), 1);
      expect(controller.totalCountForPlan(controller.plans.first), 3);
      expect(controller.remainingAmountForPlan(controller.plans.first), 170000);
      expect(
        controller.nextDueDateForPlan(controller.plans.first),
        '2026-12-20',
      );
      expect(controller.planById(2)?.title, 'بایگانی');
      expect(controller.installmentById(12)?.amount, 70000);

      final snapshot = cache.readPlans();
      expect(snapshot, isNotNull);
      expect(snapshot!.plans, hasLength(2));
      expect(snapshot.installments, hasLength(4));
    });

    test('non-network error surfaces message without marking offline', () async {
      repo.onFetch = () async => throw const ApiError(
            code: ApiErrorCodes.unknown,
            message: 'خطای سرور',
            httpStatus: 500,
          );

      await controller.loadInitial();

      expect(controller.offline, isFalse);
      expect(controller.errorMessage, 'خطای سرور');
      expect(controller.plans, isEmpty);
      expect(controller.hasLoaded, isTrue);
    });
  });

  group('offline read-only cache', () {
    test('NETWORK falls back to cached snapshot and blocks all mutations',
        () async {
      final cachedResponse = _baseResponse();
      await cache.writePlans(
        plans: cachedResponse.plans,
        installments: cachedResponse.installments,
      );
      repo.onFetch = () async => throw _networkError;

      await controller.loadInitial();

      expect(controller.offline, isTrue);
      expect(controller.isOfflineReadOnly, isTrue);
      expect(controller.cachedAt, isNotNull);
      expect(controller.errorMessage, isNull);
      expect(controller.plans, hasLength(1));
      expect(controller.installments, hasLength(3));
      expect(controller.totalRemainingAmount, 170000);

      final plan = controller.plans.single;
      final installment = controller.installments.first;
      expect(controller.canEditPlan(plan), isFalse);
      expect(controller.canEditInstallment(installment), isFalse);

      final createResult = await controller.createPlan({
        'title': 'جدید',
        'plan_type': 'single',
        'next_due_date': '2026-12-30',
        'default_amount': 1000,
      });
      final updateResult =
          await controller.updatePlan(plan.id, {'title': 'تغییر'});
      final archiveResult = await controller.archivePlan(plan.id, true);
      final deleteResult = await controller.deletePlan(plan.id);
      final patchResult = await controller.togglePaid(installment.id, true);

      for (final result in [
        createResult,
        updateResult,
        archiveResult,
        deleteResult,
        patchResult,
      ]) {
        expect(result.ok, isFalse);
        expect(result.errorMessage, PlansController.offlineMutationMessage);
      }
      expect(repo.createCalls, isEmpty);
      expect(repo.updateCalls, isEmpty);
      expect(repo.deleteCalls, isEmpty);
      expect(repo.patchInstallmentCalls, isEmpty);
    });

    test('NETWORK without cache marks offline and exposes network error',
        () async {
      repo.onFetch = () async => throw _networkError;

      await controller.loadInitial();

      expect(controller.offline, isTrue);
      expect(controller.cachedAt, isNull);
      expect(controller.plans, isEmpty);
      expect(controller.errorMessage, ApiErrorMessages.network);

      // A later successful refresh recovers online mode.
      repo.onFetch = () async => _baseResponse();
      await controller.refresh();

      expect(controller.offline, isFalse);
      expect(controller.cachedAt, isNull);
      expect(controller.errorMessage, isNull);
      expect(controller.plans, hasLength(1));
    });

    test('failed refresh keeps cached data visible and read-only', () async {
      repo.onFetch = () async => _baseResponse();
      await controller.loadInitial();
      expect(controller.offline, isFalse);

      repo.onFetch = () async => throw _networkError;
      await controller.refresh();

      expect(controller.offline, isTrue);
      expect(controller.plans, hasLength(1));
      expect(controller.errorMessage, isNull);
      expect(controller.cachedAt, isNotNull);
    });
  });

  group('atomic server replacement', () {
    test('create/update/delete replace lists from response and update cache',
        () async {
      repo.onFetch = () async => _baseResponse();
      await controller.loadInitial();

      final createdPlan = _plan(id: 9, title: 'طرح تازه', count: 1);
      final createdInstallment = _installment(
        id: 90,
        planId: 9,
        dueDate: '2026-12-28',
        amount: 400000,
      );
      repo.onCreate = (_) async => PlanCreateResponse(
            planId: 9,
            plans: [..._baseResponse().plans, createdPlan],
            installments: [
              ..._baseResponse().installments,
              createdInstallment,
            ],
          );

      final createResult = await controller.createPlan({'title': 'طرح تازه'});
      expect(createResult.ok, isTrue);
      expect(createResult.planId, 9);
      expect(controller.planById(9)?.title, 'طرح تازه');
      expect(controller.installmentById(90)?.amount, 400000);
      expect(cache.readPlans()!.plans, hasLength(2));

      final updatedPlan = _plan(id: 9, title: 'طرح ویرایش‌شده', count: 1);
      repo.onUpdate = (id, payload) async => PlansListResponse(
            plans: [_plan(), updatedPlan],
            installments: [
              ..._baseResponse().installments,
              createdInstallment,
            ],
          );
      final updateResult = await controller.updatePlan(9, {'title': 'جدید'});
      expect(updateResult.ok, isTrue);
      expect(controller.planById(9)?.title, 'طرح ویرایش‌شده');
      expect(repo.updateCalls.single.$1, 9);
      expect(repo.updateCalls.single.$2, {'title': 'جدید'});
      expect(cache.readPlans()!.plans.last.title, 'طرح ویرایش‌شده');

      repo.onDelete = (_) async => _baseResponse();
      final deleteResult = await controller.deletePlan(9);
      expect(deleteResult.ok, isTrue);
      expect(controller.planById(9), isNull);
      expect(controller.installmentById(90), isNull);
      expect(cache.readPlans()!.plans, hasLength(1));
    });

    test('patchInstallment returns completion metadata and replaces lists',
        () async {
      repo.onFetch = () async => _baseResponse();
      await controller.loadInitial();

      final paidInstallments = _baseResponse().installments.map((i) {
        if (i.id != 10) return i;
        return _installment(
          id: i.id,
          planId: i.planId,
          dueDate: i.dueDate,
          amount: i.amount,
          paidAt: DateTime.utc(2026, 12, 24),
        );
      }).toList(growable: false);

      repo.onPatchInstallment = (id, payload) async =>
          InstallmentPatchResponse(
            plans: _baseResponse().plans,
            installments: paidInstallments,
            planCompleted: true,
            completedPlanTitle: 'گوشی موبایل',
          );

      final result = await controller.togglePaid(10, true);

      expect(result.ok, isTrue);
      expect(result.planCompleted, isTrue);
      expect(result.completedPlanTitle, 'گوشی موبایل');
      expect(repo.patchInstallmentCalls.single.$1, 10);
      expect(repo.patchInstallmentCalls.single.$2, {'paid': true});
      expect(controller.installmentById(10)!.isPaid, isTrue);
      expect(cache.readPlans()!.installments.last.isPaid, isFalse);

      repo.onPatchInstallment = (id, payload) async =>
          InstallmentPatchResponse(
            plans: _baseResponse().plans,
            installments: paidInstallments,
            planCompleted: false,
            completedPlanTitle: null,
          );
      final updated = await controller.updateInstallment(
        10,
        amount: 123000,
        dueDate: '2026-12-29',
        paid: false,
      );
      expect(updated.ok, isTrue);
      expect(repo.patchInstallmentCalls.last.$2, {
        'amount': 123000,
        'due_date': '2026-12-29',
        'paid': false,
      });
    });

    test('failed mutation exposes server message and leaves lists unchanged',
        () async {
      repo.onFetch = () async => _baseResponse();
      await controller.loadInitial();
      final snapshotBefore = cache.readPlans()!.plans.single.title;

      repo.onUpdate = (_, _) async => throw const ApiError(
            code: ApiErrorCodes.validationError,
            message: 'عنوان طرح نامعتبر است.',
            httpStatus: 400,
          );

      final result = await controller.updatePlan(1, {'title': 'x'});

      expect(result.ok, isFalse);
      expect(result.errorMessage, 'عنوان طرح نامعتبر است.');
      expect(controller.plans.single.title, 'گوشی موبایل');
      expect(cache.readPlans()!.plans.single.title, snapshotBefore);
    });
  });

  group('404 NOT_FOUND handling', () {
    test('load clears cache before retrying a fresh fetch', () async {
      await cache.writePlans(plans: [_plan(id: 77)], installments: const []);
      var calls = 0;
      repo.onFetch = () async {
        calls++;
        if (calls == 1) {
          expect(cache.readPlans(), isNotNull);
          throw _notFoundError;
        }
        // Cache must have been cleared before the retry.
        expect(cache.readPlans(), isNull);
        return PlansListResponse(
          plans: [_plan(id: 5, title: 'طرح تازه سرور')],
          installments: const [],
        );
      };

      await controller.loadInitial();

      expect(calls, 2);
      expect(controller.offline, isFalse);
      expect(controller.plans.single.id, 5);
      expect(controller.plans.single.title, 'طرح تازه سرور');
      expect(cache.readPlans()!.plans.single.id, 5);
    });

    test('mutation 404 clears cache, refetches fresh lists, and reports error',
        () async {
      repo.onFetch = () async => _baseResponse();
      await controller.loadInitial();
      expect(cache.readPlans(), isNotNull);

      repo.onUpdate = (_, _) async => throw _notFoundError;
      final freshPlans = [_plan(id: 3, title: 'فهرست تازه')];
      repo.onFetch = () async => PlansListResponse(
            plans: freshPlans,
            installments: const [],
          );

      final result = await controller.updatePlan(1, {'title': 'تغییر'});

      expect(result.ok, isFalse);
      expect(result.errorMessage, 'پلن پیدا نشد.');
      expect(controller.plans.single.id, 3);
      expect(cache.readPlans()!.plans.single.title, 'فهرست تازه');
    });
  });

  group('permissions', () {
    test('viewer plans/installments are read-only and never call mutations',
        () async {
      final viewerPlan = _plan(id: 3, role: PlanRole.viewer, count: 1);
      final editorPlan = _plan(id: 4, role: PlanRole.editor, count: 1);
      repo.onFetch = () async => PlansListResponse(
            plans: [viewerPlan, editorPlan],
            installments: [
              _installment(id: 30, planId: 3, dueDate: '2026-12-20'),
              _installment(id: 40, planId: 4, dueDate: '2026-12-21'),
            ],
          );
      await controller.loadInitial();

      final viewerInstallment = controller.installmentById(30)!;
      final editorInstallment = controller.installmentById(40)!;
      expect(controller.canEditPlan(viewerPlan), isFalse);
      expect(controller.canEditPlan(editorPlan), isTrue);
      expect(controller.canEditInstallment(viewerInstallment), isFalse);
      expect(controller.canEditInstallment(editorInstallment), isTrue);

      final updateViewer =
          await controller.updatePlan(3, <String, dynamic>{'title': 'x'});
      final patchViewer =
          await controller.patchInstallment(30, <String, dynamic>{'paid': true});
      final deleteViewer = await controller.deletePlan(3);
      final deleteEditor = await controller.deletePlan(4);

      expect(updateViewer.ok, isFalse);
      expect(updateViewer.errorMessage, PlansController.viewerReadOnlyMessage);
      expect(patchViewer.ok, isFalse);
      expect(patchViewer.errorMessage, PlansController.viewerReadOnlyMessage);
      expect(deleteViewer.ok, isFalse);
      expect(deleteViewer.errorMessage, contains('فقط مالک'));
      expect(deleteEditor.ok, isFalse);
      expect(deleteEditor.errorMessage, contains('فقط مالک'));

      expect(repo.updateCalls, isEmpty);
      expect(repo.patchInstallmentCalls, isEmpty);
      expect(repo.deleteCalls, isEmpty);
    });
  });

  group('logout / session change', () {
    test('clearAfterLogout wipes data/cache and ignores in-flight responses',
        () async {
      await cache.writePlans(plans: [_plan()], installments: const []);
      final completer = Completer<PlansListResponse>();
      repo.onFetch = () => completer.future;

      final pendingLoad = controller.loadInitial();
      await Future<void>.delayed(Duration.zero);
      expect(controller.loading, isTrue);

      await controller.clearAfterLogout();

      expect(controller.plans, isEmpty);
      expect(controller.installments, isEmpty);
      expect(controller.offline, isFalse);
      expect(controller.hasLoaded, isFalse);
      expect(controller.cachedAt, isNull);
      expect(cache.readPlans(), isNull);

      completer.complete(_baseResponse());
      await pendingLoad;

      expect(controller.plans, isEmpty);
      expect(controller.installments, isEmpty);
      expect(controller.hasLoaded, isFalse);
      expect(cache.readPlans(), isNull);

      // A fresh login can load again.
      repo.onFetch = () async => _baseResponse();
      await controller.loadInitial();
      expect(controller.plans, hasLength(1));
      expect(controller.hasLoaded, isTrue);
    });

    test('mutations rejected without calling repo after logout', () async {
      repo.onFetch = () async => _baseResponse();
      await controller.loadInitial();

      await controller.clearAfterLogout();
      final updateResult =
          await controller.updatePlan(1, <String, dynamic>{'title': 'x'});
      final patchResult =
          await controller.patchInstallment(10, <String, dynamic>{'paid': true});

      expect(updateResult.ok, isFalse);
      expect(updateResult.errorMessage, contains('پیدا نشد'));
      expect(patchResult.ok, isFalse);
      expect(patchResult.errorMessage, contains('پیدا نشد'));
      expect(repo.updateCalls, isEmpty);
      expect(repo.patchInstallmentCalls, isEmpty);
    });
  });
}
