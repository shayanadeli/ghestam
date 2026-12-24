import 'package:flutter/foundation.dart';

import '../../core/api/api_error.dart';
import '../../core/format/jalali_format.dart';
import '../../data/models/analytics.dart';
import '../../data/repositories/analytics_repository.dart';
import '../auth/auth_controller.dart';
import '../plans/plans_controller.dart';
import 'analytics_engine.dart';

/// Local-first analytics state.
///
/// Computes the 12-month load, debt-freedom summary and milestones immediately
/// from [PlansController] plans/installments plus the authenticated user's
/// monthly income (so offline and post-mutation updates are instant). On
/// explicit refresh it optionally fetches `GET /api/analytics` and only adopts
/// the server payload when it matches the current local snapshot cleanly.
/// Logout and `401 UNAUTHORIZED` reset all derived state.
class AnalyticsController extends ChangeNotifier {
  AnalyticsController({
    required this.repository,
    required this.plansController,
    required this.authController,
    String Function()? todayProvider,
  }) : _todayProvider = todayProvider ?? tehranTodayIso {
    plansController.addListener(_onPlansChanged);
    authController.addListener(_onAuthChanged);
    if (_isAuthenticated) {
      _lastUserId = authController.user!.id;
      _analytics = _computeLocal();
    }
  }

  final AnalyticsRepository repository;
  final PlansController plansController;
  final AuthController authController;
  final String Function() _todayProvider;

  AnalyticsResponse? _analytics;
  String? _syncError;
  bool _syncing = false;
  bool _suspended = false;
  int _epoch = 0;
  int? _lastUserId;

  /// Latest analytics payload, or `null` when unauthenticated/reset.
  AnalyticsResponse? get analytics => _analytics;
  String? get syncError => _syncError;
  bool get syncing => _syncing;

  bool get hasIncome {
    final income = authController.user?.monthlyIncome;
    return income != null && income > 0;
  }

  bool get _isAuthenticated =>
      authController.status == AuthStatus.authenticated &&
      authController.user != null;

  void _onPlansChanged() {
    if (_suspended || !_isAuthenticated) return;
    _analytics = _computeLocal();
    notifyListeners();
  }

  void _onAuthChanged() {
    final user = authController.user;
    if (authController.status != AuthStatus.authenticated || user == null) {
      _invalidateSession();
      return;
    }
    if (_lastUserId != null && _lastUserId != user.id) {
      _epoch++;
    }
    _lastUserId = user.id;
    _suspended = false;
    _analytics = _computeLocal();
    notifyListeners();
  }

  void _invalidateSession() {
    _epoch++;
    _lastUserId = null;
    _suspended = false;
    final hadState =
        _analytics != null || _syncError != null || _syncing;
    _analytics = null;
    _syncError = null;
    _syncing = false;
    if (hadState) notifyListeners();
  }

  /// Immediate synchronous reset used during logout / session-expiry wipes.
  void reset() {
    _epoch++;
    _lastUserId = null;
    _suspended = true;
    final hadState =
        _analytics != null || _syncError != null || _syncing;
    _analytics = null;
    _syncError = null;
    _syncing = false;
    if (hadState) notifyListeners();
  }

  AnalyticsResponse? _computeLocal() {
    final user = authController.user;
    if (!_isAuthenticated || user == null) return null;
    return AnalyticsEngine.compute(
      plans: plansController.plans,
      installments: plansController.installments,
      monthlyIncome: user.monthlyIncome,
      todayIso: _todayProvider(),
    );
  }

  /// Refreshes plans, recomputes local analytics, and optionally reconciles
  /// with the server analytics endpoint when online.
  Future<void> refresh() async {
    if (_syncing || !_isAuthenticated || _suspended) return;
    final epoch = _epoch;
    _syncing = true;
    _syncError = null;
    notifyListeners();

    try {
      await plansController.refresh();
      if (epoch != _epoch || !_isAuthenticated || _suspended) return;
      _analytics = _computeLocal();
      if (plansController.offline) {
        notifyListeners();
        return;
      }

      final beforeFingerprint = _fingerprint();
      final server = await repository.fetchAnalytics();
      if (epoch != _epoch || !_isAuthenticated || _suspended) return;

      final local = _computeLocal();
      if (_fingerprint() == beforeFingerprint &&
          local != null &&
          _matchesLocal(server, local)) {
        _analytics = server;
      } else {
        // Local data changed while the request was in flight, or the server
        // snapshot disagrees: local computation stays authoritative.
        _analytics = local;
      }
      _syncError = null;
    } on ApiError catch (error) {
      if (epoch != _epoch || !_isAuthenticated || _suspended) return;
      if (error.isUnauthorized) return;
      _syncError = error.message.isEmpty
          ? ApiErrorMessages.unknown
          : error.message;
      _analytics = _computeLocal();
    } catch (_) {
      if (epoch != _epoch || !_isAuthenticated || _suspended) return;
      _syncError = ApiErrorMessages.unknown;
      _analytics = _computeLocal();
    } finally {
      if (epoch == _epoch) {
        _syncing = false;
        if (_isAuthenticated && !_suspended) notifyListeners();
      }
    }
  }

  String _fingerprint() {
    final buffer = StringBuffer()
      ..write('today=${_todayProvider()};')
      ..write('income=${authController.user?.monthlyIncome};');

    final plans = AnalyticsEngine.ownerActivePlans(plansController.plans)
        .toList()
      ..sort((a, b) => a.id.compareTo(b.id));
    for (final plan in plans) {
      buffer.write(
        'P${plan.id}:${plan.title}:${plan.defaultAmount}:'
        '${plan.firstDueDate}:${plan.installmentCount}:${plan.intervalMonths};',
      );
    }

    final installments = AnalyticsEngine.ownerActiveInstallments(
      plansController.plans,
      plansController.installments,
    ).toList()
      ..sort((a, b) => a.id.compareTo(b.id));
    for (final installment in installments) {
      buffer.write(
        'I${installment.id}:${installment.planId}:${installment.dueDate}:'
        '${installment.amount}:${installment.paidAt?.toIso8601String() ?? 'null'}:'
        '${installment.archived};',
      );
    }
    return buffer.toString();
  }

  bool _matchesLocal(AnalyticsResponse server, AnalyticsResponse local) {
    if (server.todayIso != local.todayIso) return false;
    if (server.monthlyIncome != local.monthlyIncome) return false;
    if (server.months.length != local.months.length) return false;
    for (var i = 0; i < local.months.length; i++) {
      final a = local.months[i];
      final b = server.months[i];
      if (a.monthKey != b.monthKey ||
          a.label != b.label ||
          a.jalaliYear != b.jalaliYear ||
          a.jalaliMonth != b.jalaliMonth ||
          a.totalAmount != b.totalAmount ||
          a.paidAmount != b.paidAmount ||
          a.unpaidAmount != b.unpaidAmount ||
          a.installmentCount != b.installmentCount ||
          a.status != b.status ||
          a.isRedMonth != b.isRedMonth ||
          !_sameRatio(a.incomeRatio, b.incomeRatio)) {
        return false;
      }
    }
    return _sameFreedom(server.freedom, local.freedom);
  }

  bool _sameRatio(double? a, double? b) {
    if (a == null || b == null) return a == b;
    return (a - b).abs() < 0.0000001;
  }

  bool _sameFreedom(DebtFreedomSummary a, DebtFreedomSummary b) {
    if (a.isDebtFree != b.isDebtFree ||
        a.debtFreeDate != b.debtFreeDate ||
        a.debtFreeJalali != b.debtFreeJalali ||
        a.daysRemaining != b.daysRemaining ||
        a.totalRemainingDebt != b.totalRemainingDebt ||
        a.totalPaidDebt != b.totalPaidDebt ||
        a.progressPercent != b.progressPercent) {
      return false;
    }
    if (!_sameMilestone(a.nextRelief, b.nextRelief)) return false;
    if (a.reliefMilestones.length != b.reliefMilestones.length) return false;
    for (var i = 0; i < a.reliefMilestones.length; i++) {
      if (!_sameMilestone(
        a.reliefMilestones[i],
        b.reliefMilestones[i],
      )) {
        return false;
      }
    }
    return true;
  }

  bool _sameMilestone(ReliefMilestone? a, ReliefMilestone? b) {
    if (a == null || b == null) return a == b;
    if (a.monthKey != b.monthKey ||
        a.label != b.label ||
        a.freedAmount != b.freedAmount ||
        a.finishedPlanTitles.length != b.finishedPlanTitles.length) {
      return false;
    }
    for (var i = 0; i < a.finishedPlanTitles.length; i++) {
      if (a.finishedPlanTitles[i] != b.finishedPlanTitles[i]) return false;
    }
    return true;
  }

  @override
  void dispose() {
    plansController.removeListener(_onPlansChanged);
    authController.removeListener(_onAuthChanged);
    super.dispose();
  }
}
