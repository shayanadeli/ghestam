import '../../data/models/analytics.dart';
import '../../data/models/installment.dart';
import '../../data/models/plan.dart';
import 'jalali_math.dart';

/// Verdict of the live what-if plan simulator.
enum SimulationVerdict {
  safe,
  caution,
  risky;

  String get labelFa => switch (this) {
        SimulationVerdict.safe => 'امن',
        SimulationVerdict.caution => 'احتیاط',
        SimulationVerdict.risky => 'پرریسک',
      };
}

/// Input for `simulateNewPlan`.
class SimulationDraft {
  const SimulationDraft({
    required this.amount,
    required this.installmentCount,
    required this.firstDueDate,
    this.intervalMonths = 1,
    this.title,
  });

  final int amount;
  final int installmentCount;
  final String firstDueDate;
  final int intervalMonths;
  final String? title;
}

/// Result of `simulateNewPlan`.
class SimulationResult {
  const SimulationResult({
    required this.months,
    required this.redMonthsCount,
    required this.newRedMonthsCount,
    required this.maxRatio,
    required this.verdict,
  });

  final List<MonthlyLoadBucket> months;
  final int redMonthsCount;
  final int newRedMonthsCount;
  final double? maxRatio;
  final SimulationVerdict verdict;
}

class _MilestoneGroup {
  _MilestoneGroup({
    required this.jy,
    required this.jm,
    required this.freedAmount,
    required this.finishedPlanTitles,
  });

  final int jy;
  final int jm;
  int freedAmount;
  final List<String> finishedPlanTitles;
}

/// Pure Dart mirror of `src/shared/analytics.ts`.
///
/// All money values are integer Toman; dates are date-only Gregorian ISO
/// `YYYY-MM-DD`; month bucketing and installment stepping reuse the Jalali
/// calendar helpers (identical to the server engine).
class AnalyticsEngine {
  AnalyticsEngine._();

  static const double redMonthThreshold = 0.5;
  static const double warningThreshold = 0.35;
  static const int defaultMonthWindow = 12;

  /// Owner-scoped active plans (accepted shared plans are excluded, matching
  /// `GET /api/analytics`).
  static List<Plan> ownerActivePlans(List<Plan> plans) => plans
      .where((plan) => plan.accessRole == PlanRole.owner && !plan.archived)
      .toList(growable: false);

  /// Installments belonging to the caller's owned, non-archived plans.
  static List<Installment> ownerActiveInstallments(
    List<Plan> plans,
    List<Installment> installments,
  ) {
    final ids = ownerActivePlans(plans).map((plan) => plan.id).toSet();
    return installments
        .where(
          (installment) =>
              !installment.archived && ids.contains(installment.planId),
        )
        .toList(growable: false);
  }

  static double roundRatio(double value) => (value * 10000).round() / 10000;

  static MonthlyLoadStatus classifyRatio(double? ratio) {
    if (ratio == null) return MonthlyLoadStatus.safe;
    if (ratio < warningThreshold) return MonthlyLoadStatus.safe;
    if (ratio <= redMonthThreshold) return MonthlyLoadStatus.warning;
    return MonthlyLoadStatus.danger;
  }

  static MonthlyLoadBucket _applyFinancialFields(
    MonthlyLoadBucket bucket,
    int? monthlyIncome,
  ) {
    final unpaid = bucket.totalAmount - bucket.paidAmount;
    final double? ratio = (monthlyIncome != null && monthlyIncome > 0)
        ? roundRatio(bucket.totalAmount / monthlyIncome)
        : null;
    return MonthlyLoadBucket(
      monthKey: bucket.monthKey,
      label: bucket.label,
      jalaliYear: bucket.jalaliYear,
      jalaliMonth: bucket.jalaliMonth,
      totalAmount: bucket.totalAmount,
      paidAmount: bucket.paidAmount,
      unpaidAmount: unpaid,
      installmentCount: bucket.installmentCount,
      incomeRatio: ratio,
      status: classifyRatio(ratio),
      isRedMonth: ratio != null && ratio > redMonthThreshold,
    );
  }

  /// Builds `monthCount` consecutive Jalali monthly load buckets starting at
  /// the current Jalali month of `todayIso`. Callers should pass owner-scoped,
  /// non-archived installments (see [ownerActiveInstallments] / [compute]).
  static List<MonthlyLoadBucket> buildMonthlyLoad(
    List<Installment> installments,
    int? monthlyIncome,
    String todayIso, {
    int monthCount = defaultMonthWindow,
  }) {
    final today = gregorianIsoToJalali(todayIso);
    final keys = <String>[];
    final totals = <int>[];
    final paids = <int>[];
    final counts = <int>[];
    final indexByKey = <String, int>{};

    for (var i = 0; i < monthCount; i++) {
      final shifted = shiftJalaliYearMonth(today.jy, today.jm, i);
      final key = getJalaliMonthKey(shifted.jy, shifted.jm);
      indexByKey[key] = i;
      keys.add(key);
      totals.add(0);
      paids.add(0);
      counts.add(0);
    }

    for (final inst in installments) {
      final due = gregorianIsoToJalali(inst.dueDate);
      final key = getJalaliMonthKey(due.jy, due.jm);
      final index = indexByKey[key];
      if (index == null) continue;
      final amount = inst.amount;
      totals[index] += amount;
      if (inst.isPaid) paids[index] += amount;
      counts[index] += 1;
    }

    final months = <MonthlyLoadBucket>[];
    for (var i = 0; i < monthCount; i++) {
      final shifted = shiftJalaliYearMonth(today.jy, today.jm, i);
      final bucket = MonthlyLoadBucket(
        monthKey: keys[i],
        label: formatJalaliMonthLabel(shifted.jy, shifted.jm),
        jalaliYear: shifted.jy,
        jalaliMonth: shifted.jm,
        totalAmount: totals[i],
        paidAmount: paids[i],
        unpaidAmount: 0,
        installmentCount: counts[i],
        incomeRatio: null,
        status: MonthlyLoadStatus.safe,
        isRedMonth: false,
      );
      months.add(_applyFinancialFields(bucket, monthlyIncome));
    }
    return months;
  }

  /// Summarizes debt freedom for active (non-archived) plans: latest unpaid
  /// due date, countdown, progress and monthly relief milestones.
  static DebtFreedomSummary calculateDebtFreedom(
    List<Plan> plans,
    List<Installment> installments,
    String todayIso,
  ) {
    final activePlans =
        plans.where((plan) => !plan.archived).toList(growable: false);
    final activeIds = activePlans.map((plan) => plan.id).toSet();
    final scoped = installments
        .where(
          (installment) =>
              !installment.archived && activeIds.contains(installment.planId),
        )
        .toList(growable: false);

    var totalPaid = 0;
    var totalRemaining = 0;
    String? debtFreeDate;
    for (final inst in scoped) {
      final amount = inst.amount;
      if (inst.isPaid) {
        totalPaid += amount;
      } else {
        totalRemaining += amount;
        if (debtFreeDate == null || inst.dueDate.compareTo(debtFreeDate) > 0) {
          debtFreeDate = inst.dueDate;
        }
      }
    }

    final isDebtFree = debtFreeDate == null;
    final totalDebt = totalPaid + totalRemaining;
    final progressPercent = totalDebt > 0
        ? ((totalPaid / totalDebt) * 100).round().clamp(0, 100).toInt()
        : 100;

    final milestoneMap = <String, _MilestoneGroup>{};
    for (final plan in activePlans) {
      final planInstallments = scoped
          .where((installment) => installment.planId == plan.id)
          .toList(growable: false);
      String? finalUnpaidDue;
      for (final inst in planInstallments) {
        if (inst.isPaid) continue;
        if (finalUnpaidDue == null ||
            inst.dueDate.compareTo(finalUnpaidDue) > 0) {
          finalUnpaidDue = inst.dueDate;
        }
      }
      if (finalUnpaidDue == null) continue;
      final finalMonth = gregorianIsoToJalali(finalUnpaidDue);
      final relief = shiftJalaliYearMonth(finalMonth.jy, finalMonth.jm, 1);
      final key = getJalaliMonthKey(relief.jy, relief.jm);
      final existing = milestoneMap[key];
      final freed = plan.defaultAmount;
      if (existing != null) {
        existing.freedAmount += freed;
        existing.finishedPlanTitles.add(plan.title);
      } else {
        milestoneMap[key] = _MilestoneGroup(
          jy: relief.jy,
          jm: relief.jm,
          freedAmount: freed,
          finishedPlanTitles: [plan.title],
        );
      }
    }

    final reliefMilestones = milestoneMap.entries
        .map(
          (entry) => ReliefMilestone(
            monthKey: entry.key,
            label: formatJalaliMonthLabel(
              entry.value.jy,
              entry.value.jm,
            ),
            freedAmount: entry.value.freedAmount,
            finishedPlanTitles: List<String>.unmodifiable(
              entry.value.finishedPlanTitles,
            ),
          ),
        )
        .toList()
      ..sort((a, b) => a.monthKey.compareTo(b.monthKey));

    final todayJalali = gregorianIsoToJalali(todayIso);
    final todayMonthKey = getJalaliMonthKey(todayJalali.jy, todayJalali.jm);
    ReliefMilestone? nextRelief;
    for (final milestone in reliefMilestones) {
      if (milestone.monthKey.compareTo(todayMonthKey) >= 0) {
        nextRelief = milestone;
        break;
      }
    }

    var daysRemaining = 0;
    if (debtFreeDate != null) {
      final rawDays = diffDaysIso(todayIso, debtFreeDate);
      daysRemaining = rawDays < 0 ? 0 : rawDays;
    }

    return DebtFreedomSummary(
      isDebtFree: isDebtFree,
      debtFreeDate: debtFreeDate,
      debtFreeJalali: debtFreeDate != null
          ? formatJalaliDate(debtFreeDate)
          : null,
      daysRemaining: daysRemaining,
      totalRemainingDebt: totalRemaining,
      totalPaidDebt: totalPaid,
      progressPercent: progressPercent,
      nextRelief: nextRelief,
      reliefMilestones: List<ReliefMilestone>.unmodifiable(reliefMilestones),
    );
  }

  /// Simulates adding a hypothetical plan on top of current monthly buckets.
  /// Input buckets are never mutated.
  static SimulationResult simulateNewPlan(
    List<MonthlyLoadBucket> currentMonths,
    int? monthlyIncome,
    SimulationDraft draft,
  ) {
    final months = currentMonths.map((bucket) => bucket.copyWith()).toList();
    final indexByKey = <String, int>{
      for (var i = 0; i < months.length; i++) months[i].monthKey: i,
    };

    final dueDates = generateInstallmentDates(
      draft.firstDueDate,
      draft.installmentCount,
      draft.intervalMonths,
    );
    final amount = draft.amount;
    for (final dueDate in dueDates) {
      final due = gregorianIsoToJalali(dueDate);
      final key = getJalaliMonthKey(due.jy, due.jm);
      final index = indexByKey[key];
      if (index == null) continue;
      final bucket = months[index];
      months[index] = bucket.copyWith(
        totalAmount: bucket.totalAmount + amount,
        installmentCount: bucket.installmentCount + 1,
      );
    }

    for (var i = 0; i < months.length; i++) {
      months[i] = _applyFinancialFields(months[i], monthlyIncome);
    }

    var redMonthsCount = 0;
    var newRedMonthsCount = 0;
    double? maxRatio;
    for (var i = 0; i < months.length; i++) {
      final month = months[i];
      if (month.isRedMonth) {
        redMonthsCount += 1;
        if (i < currentMonths.length && !currentMonths[i].isRedMonth) {
          newRedMonthsCount += 1;
        }
      }
      final ratio = month.incomeRatio;
      if (ratio != null && (maxRatio == null || ratio > maxRatio)) {
        maxRatio = ratio;
      }
    }

    final SimulationVerdict verdict;
    if (monthlyIncome == null || monthlyIncome <= 0) {
      verdict = SimulationVerdict.caution;
    } else if (redMonthsCount > 0) {
      verdict = SimulationVerdict.risky;
    } else if (maxRatio != null && maxRatio >= warningThreshold) {
      verdict = SimulationVerdict.caution;
    } else {
      verdict = SimulationVerdict.safe;
    }

    return SimulationResult(
      months: List<MonthlyLoadBucket>.unmodifiable(months),
      redMonthsCount: redMonthsCount,
      newRedMonthsCount: newRedMonthsCount,
      maxRatio: maxRatio,
      verdict: verdict,
    );
  }

  /// Computes the full local analytics payload scoped exactly like
  /// `GET /api/analytics`: owner plans only, non-archived plans/installments.
  static AnalyticsResponse compute({
    required List<Plan> plans,
    required List<Installment> installments,
    required int? monthlyIncome,
    required String todayIso,
    DateTime? generatedAt,
  }) {
    final scopedPlans = ownerActivePlans(plans);
    final scopedInstallments = ownerActiveInstallments(plans, installments);
    final months = buildMonthlyLoad(
      scopedInstallments,
      monthlyIncome,
      todayIso,
    );
    final freedom = calculateDebtFreedom(
      scopedPlans,
      scopedInstallments,
      todayIso,
    );
    return AnalyticsResponse(
      generatedAt: (generatedAt ?? DateTime.now().toUtc()).toUtc(),
      todayIso: todayIso,
      monthlyIncome: monthlyIncome,
      redMonthThreshold: redMonthThreshold,
      months: List<MonthlyLoadBucket>.unmodifiable(months),
      freedom: freedom,
    );
  }
}
