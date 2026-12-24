import 'package:flutter/foundation.dart';

import '../../core/api/api_error.dart';
import '../../core/format/jalali_format.dart';
import '../../core/storage/offline_cache.dart';
import '../../data/models/installment.dart';
import '../../data/models/plan.dart';
import '../../data/repositories/plans_repository.dart';
import 'plan_permissions.dart';

class PlansActionResult {
  const PlansActionResult._({
    required this.ok,
    this.errorMessage,
    this.planCompleted = false,
    this.completedPlanTitle,
    this.planId,
  });

  factory PlansActionResult.success({
    bool planCompleted = false,
    String? completedPlanTitle,
    int? planId,
  }) =>
      PlansActionResult._(
        ok: true,
        planCompleted: planCompleted,
        completedPlanTitle: completedPlanTitle,
        planId: planId,
      );

  factory PlansActionResult.failure(String message) => PlansActionResult._(
        ok: false,
        errorMessage: message,
      );

  final bool ok;
  final String? errorMessage;
  final bool planCompleted;
  final String? completedPlanTitle;
  final int? planId;
}

/// Owns the accessible plans/installments lists with atomic server-confirmed
/// replacement and a safe read-only offline cache.
class PlansController extends ChangeNotifier {
  PlansController({
    required this.repository,
    required this.offlineCache,
  });

  final PlansRepository repository;
  final OfflineCache offlineCache;

  static const String offlineMutationMessage =
      'در حالت آفلاین امکان تغییر داده‌ها وجود ندارد. برای ویرایش، اتصال اینترنت را برقرار کرده و دوباره تلاش کنید.';
  static const String viewerReadOnlyMessage =
      'شما به این طرح فقط دسترسی مشاهده دارید و امکان ویرایش آن را ندارید.';
  static const String shareOwnerOnlyMessage =
      'فقط مالک طرح می‌تواند لینک دعوت بسازد یا اشتراک را لغو کند.';

  List<Plan> _plans = const <Plan>[];
  List<Installment> _installments = const <Installment>[];
  bool _loading = false;
  bool _refreshing = false;
  bool _offline = false;
  bool _initialLoaded = false;
  String? _errorMessage;
  DateTime? _cachedAt;
  int _epoch = 0;
  int _loadSeq = 0;

  List<Plan> get plans => _plans;
  List<Installment> get installments => _installments;
  bool get loading => _loading;
  bool get refreshing => _refreshing;
  bool get offline => _offline;
  bool get isOfflineReadOnly => _offline;
  bool get hasLoaded => _initialLoaded;
  String? get errorMessage => _errorMessage;
  DateTime? get cachedAt => _cachedAt;

  /// Loads plans once after authenticated startup.
  Future<void> loadInitial() async {
    if (_initialLoaded || _loading) return;
    final epoch = _epoch;
    _loading = true;
    notifyListeners();
    try {
      await _loadFromServerOrCache();
    } finally {
      if (epoch == _epoch) {
        _loading = false;
        _initialLoaded = true;
        notifyListeners();
      }
    }
  }

  /// Pull-to-refresh / manual retry. Keeps cached data visible when offline.
  Future<void> refresh() async {
    if (_refreshing) return;
    _refreshing = true;
    _errorMessage = null;
    notifyListeners();
    try {
      await _loadFromServerOrCache();
    } finally {
      _refreshing = false;
      _initialLoaded = true;
      notifyListeners();
    }
  }

  Future<void> _loadFromServerOrCache() async {
    final seq = ++_loadSeq;
    final epoch = _epoch;
    try {
      PlansListResponse response;
      try {
        response = await repository.fetchPlans();
      } on ApiError catch (error) {
        if (error.code == ApiErrorCodes.notFound) {
          // Stale cached state: drop cache and try one clean fetch.
          await offlineCache.clear();
          if (seq != _loadSeq || epoch != _epoch) return;
          response = await repository.fetchPlans();
        } else {
          rethrow;
        }
      }
      if (seq != _loadSeq || epoch != _epoch) return;
      await _replaceFromServer(response);
    } on ApiError catch (error) {
      if (seq != _loadSeq || epoch != _epoch) return;
      if (error.isNetworkError) {
        _enterOfflineFallback(error.message);
      } else {
        _errorMessage = error.message.isEmpty
            ? ApiErrorMessages.unknown
            : error.message;
        notifyListeners();
      }
    } catch (_) {
      if (seq != _loadSeq || epoch != _epoch) return;
      _errorMessage = ApiErrorMessages.unknown;
      notifyListeners();
    }
  }

  void _enterOfflineFallback(String networkMessage) {
    final cached = offlineCache.readPlans();
    if (cached != null) {
      _plans = List<Plan>.unmodifiable(cached.plans);
      _installments = List<Installment>.unmodifiable(cached.installments);
      _offline = true;
      _cachedAt = cached.cachedAt;
      _errorMessage = null;
      notifyListeners();
      return;
    }
    _offline = true;
    _cachedAt = null;
    if (_plans.isEmpty) {
      _errorMessage = networkMessage;
    } else {
      _errorMessage = null;
    }
    notifyListeners();
  }

  /// Atomically replaces local lists with the full server payload and persists
  /// a sanitized snapshot. Never mutates rows piecemeal.
  Future<void> _replaceFromServer(PlansListResponse response) async {
    _plans = List<Plan>.unmodifiable(response.plans);
    _installments = List<Installment>.unmodifiable(response.installments);
    _offline = false;
    _cachedAt = null;
    _errorMessage = null;
    try {
      await offlineCache.writePlans(
        plans: _plans,
        installments: _installments,
      );
    } catch (_) {
      // Cache write failures must not break online data.
    }
    notifyListeners();
  }

  Plan? planById(int id) {
    for (final plan in _plans) {
      if (plan.id == id) return plan;
    }
    return null;
  }

  Installment? installmentById(int id) {
    for (final installment in _installments) {
      if (installment.id == id) return installment;
    }
    return null;
  }

  List<Installment> installmentsForPlan(int planId) {
    final list = _installments
        .where((installment) => installment.planId == planId)
        .toList();
    list.sort((a, b) {
      final byDate = a.dueDate.compareTo(b.dueDate);
      return byDate != 0 ? byDate : a.id.compareTo(b.id);
    });
    return list;
  }

  bool canEditPlan(Plan plan) => !_offline && plan.canEdit;

  bool canEditInstallment(Installment installment) {
    if (_offline) return false;
    final plan = planById(installment.planId);
    return plan != null && plan.canEdit;
  }

  Set<int> get _activePlanIds => {
        for (final plan in _plans)
          if (!plan.archived) plan.id,
      };

  List<Installment> get activeInstallments {
    final activeIds = _activePlanIds;
    return _installments
        .where(
          (installment) =>
              !installment.archived && activeIds.contains(installment.planId),
        )
        .toList(growable: false);
  }

  /// Unpaid active installments ordered by Tehran due date (`YYYY-MM-DD`).
  List<Installment> get unpaidUpcoming {
    final list = activeInstallments
        .where((installment) => !installment.isPaid)
        .toList();
    list.sort((a, b) {
      final byDate = a.dueDate.compareTo(b.dueDate);
      return byDate != 0 ? byDate : a.id.compareTo(b.id);
    });
    return list;
  }

  int get totalRemainingAmount {
    var total = 0;
    for (final installment in activeInstallments) {
      if (!installment.isPaid) total += installment.amount;
    }
    return total;
  }

  int get totalActiveAmount {
    var total = 0;
    for (final installment in activeInstallments) {
      total += installment.amount;
    }
    return total;
  }

  int get totalPaidAmount {
    var total = 0;
    for (final installment in activeInstallments) {
      if (installment.isPaid) total += installment.amount;
    }
    return total;
  }

  double get paidProgress {
    final total = totalActiveAmount;
    if (total <= 0) return 0;
    return (totalPaidAmount / total).clamp(0, 1).toDouble();
  }

  /// Sum of active installments due in the current Tehran Jalali month.
  int thisMonthDueTotal(String todayIso) {
    final todayParts = tryParseIsoDate(todayIso);
    if (todayParts == null) return 0;
    final todayJalali = gregorianToJalaliParts(todayParts);
    var total = 0;
    for (final installment in activeInstallments) {
      final parts = tryParseIsoDate(installment.dueDate);
      if (parts == null) continue;
      final jalali = gregorianToJalaliParts(parts);
      if (jalali.jy == todayJalali.jy && jalali.jm == todayJalali.jm) {
        total += installment.amount;
      }
    }
    return total;
  }

  int paidCountForPlan(Plan plan) {
    var count = 0;
    for (final installment in _installments) {
      if (installment.planId == plan.id && installment.isPaid) count++;
    }
    return count;
  }

  int totalCountForPlan(Plan plan) {
    var count = 0;
    for (final installment in _installments) {
      if (installment.planId == plan.id) count++;
    }
    return count > 0 ? count : plan.installmentCount;
  }

  int remainingAmountForPlan(Plan plan) {
    var total = 0;
    for (final installment in _installments) {
      if (installment.planId == plan.id && !installment.isPaid) {
        total += installment.amount;
      }
    }
    return total;
  }

  String? nextDueDateForPlan(Plan plan) {
    String? earliest;
    for (final installment in _installments) {
      if (installment.planId != plan.id || installment.isPaid) continue;
      if (earliest == null || installment.dueDate.compareTo(earliest) < 0) {
        earliest = installment.dueDate;
      }
    }
    return earliest;
  }

  Future<PlansActionResult> createPlan(Map<String, dynamic> payload) async {
    if (_offline) return PlansActionResult.failure(offlineMutationMessage);
    final epoch = _epoch;
    try {
      final response = await repository.createPlan(payload);
      if (epoch != _epoch) return _sessionChangedFailure();
      await _replaceFromServer(response);
      return PlansActionResult.success(planId: response.planId);
    } on ArgumentError catch (_) {
      return PlansActionResult.failure('مقادیر واردشده برای طرح نامعتبر است.');
    } on ApiError catch (error) {
      if (epoch != _epoch) return _sessionChangedFailure();
      return _handleMutationError(error);
    } catch (_) {
      return PlansActionResult.failure(ApiErrorMessages.unknown);
    }
  }

  Future<PlansActionResult> updatePlan(
    int planId,
    Map<String, dynamic> payload,
  ) async {
    if (_offline) return PlansActionResult.failure(offlineMutationMessage);
    final plan = planById(planId);
    if (plan == null) {
      return PlansActionResult.failure('طرح موردنظر پیدا نشد.');
    }
    if (!plan.canEdit) {
      return PlansActionResult.failure(viewerReadOnlyMessage);
    }
    final epoch = _epoch;
    try {
      final response = await repository.updatePlan(planId, payload);
      if (epoch != _epoch) return _sessionChangedFailure();
      await _replaceFromServer(response);
      return PlansActionResult.success(planId: planId);
    } on ArgumentError catch (_) {
      return PlansActionResult.failure('مقادیر واردشده برای طرح نامعتبر است.');
    } on ApiError catch (error) {
      if (epoch != _epoch) return _sessionChangedFailure();
      return _handleMutationError(error);
    } catch (_) {
      return PlansActionResult.failure(ApiErrorMessages.unknown);
    }
  }

  Future<PlansActionResult> archivePlan(int planId, bool archived) =>
      updatePlan(planId, <String, dynamic>{'archived': archived});

  Future<PlansActionResult> deletePlan(int planId) async {
    if (_offline) return PlansActionResult.failure(offlineMutationMessage);
    final plan = planById(planId);
    if (plan == null) {
      return PlansActionResult.failure('طرح موردنظر پیدا نشد.');
    }
    if (!plan.isOwner) {
      return PlansActionResult.failure(
        'فقط مالک طرح می‌تواند آن را حذف کند.',
      );
    }
    final epoch = _epoch;
    try {
      final response = await repository.deletePlan(planId);
      if (epoch != _epoch) return _sessionChangedFailure();
      await _replaceFromServer(response);
      return PlansActionResult.success(planId: planId);
    } on ApiError catch (error) {
      if (epoch != _epoch) return _sessionChangedFailure();
      return _handleMutationError(error);
    } catch (_) {
      return PlansActionResult.failure(ApiErrorMessages.unknown);
    }
  }

  Future<PlansActionResult> patchInstallment(
    int installmentId,
    Map<String, dynamic> payload,
  ) async {
    if (_offline) return PlansActionResult.failure(offlineMutationMessage);
    final installment = installmentById(installmentId);
    if (installment == null) {
      return PlansActionResult.failure('قسط موردنظر پیدا نشد.');
    }
    final plan = planById(installment.planId);
    if (plan == null || !plan.canEdit) {
      return PlansActionResult.failure(viewerReadOnlyMessage);
    }
    final epoch = _epoch;
    try {
      final response = await repository.patchInstallment(
        installmentId,
        payload,
      );
      if (epoch != _epoch) return _sessionChangedFailure();
      await _replaceFromServer(response);
      return PlansActionResult.success(
        planCompleted: response.planCompleted,
        completedPlanTitle: response.completedPlanTitle,
      );
    } on ArgumentError catch (_) {
      return PlansActionResult.failure('مقادیر واردشده برای قسط نامعتبر است.');
    } on ApiError catch (error) {
      if (epoch != _epoch) return _sessionChangedFailure();
      return _handleMutationError(error);
    } catch (_) {
      return PlansActionResult.failure(ApiErrorMessages.unknown);
    }
  }

  Future<PlansActionResult> togglePaid(int installmentId, bool paid) =>
      patchInstallment(installmentId, <String, dynamic>{'paid': paid});

  /// Trims and validates a receipt tracking note (max 500 chars; empty
  /// clears it) before sending `PATCH /api/installments/:id`.
  Future<PlansActionResult> updateReceiptNote(
    int installmentId,
    String receiptNote,
  ) {
    final normalized = normalizeReceiptNoteInput(receiptNote);
    if (normalized == null) {
      return Future<PlansActionResult>.value(
        PlansActionResult.failure(receiptNoteTooLongMessage),
      );
    }
    return patchInstallment(
      installmentId,
      <String, dynamic>{'receipt_note': normalized},
    );
  }

  Future<PlansActionResult> updateInstallment(
    int installmentId, {
    required int amount,
    required String dueDate,
    required bool paid,
  }) =>
      patchInstallment(installmentId, <String, dynamic>{
        'amount': amount,
        'due_date': dueDate,
        'paid': paid,
      });

  Future<PlansActionResult> _handleMutationError(ApiError error) async {
    if (error.code == ApiErrorCodes.notFound) {
      // Stale local data: clear cache and trigger a fresh fetch.
      try {
        await offlineCache.clear();
      } catch (_) {
        // Best-effort.
      }
      final epoch = _epoch;
      try {
        final fresh = await repository.fetchPlans();
        if (epoch == _epoch) {
          await _replaceFromServer(fresh);
        }
      } on ApiError catch (refreshError) {
        if (epoch == _epoch) {
          _plans = const <Plan>[];
          _installments = const <Installment>[];
          _offline = false;
          _cachedAt = null;
          _errorMessage = refreshError.message.isEmpty
              ? ApiErrorMessages.unknown
              : refreshError.message;
          try {
            await offlineCache.clear();
          } catch (_) {
            // Best-effort.
          }
          notifyListeners();
        }
      } catch (_) {
        if (epoch == _epoch) {
          _plans = const <Plan>[];
          _installments = const <Installment>[];
          _offline = false;
          _cachedAt = null;
          _errorMessage = ApiErrorMessages.unknown;
          notifyListeners();
        }
      }
      return PlansActionResult.failure(
        error.message.isEmpty
            ? 'مورد موردنظر پیدا نشد یا دسترسی آن تغییر کرده است.'
            : error.message,
      );
    }
    return PlansActionResult.failure(
      error.message.isEmpty ? ApiErrorMessages.unknown : error.message,
    );
  }

  PlansActionResult _sessionChangedFailure() => PlansActionResult.failure(
        'نشست شما تغییر کرده است؛ لطفاً دوباره تلاش کنید.',
      );

  /// Immediately clears in-memory data and cached plans/installments.
  Future<void> clearAfterLogout() async {
    _epoch++;
    _loadSeq++;
    _plans = const <Plan>[];
    _installments = const <Installment>[];
    _offline = false;
    _initialLoaded = false;
    _loading = false;
    _refreshing = false;
    _errorMessage = null;
    _cachedAt = null;
    try {
      await offlineCache.clear();
    } catch (_) {
      // Best-effort; prefs wipe runs alongside this call.
    }
    notifyListeners();
  }
}
