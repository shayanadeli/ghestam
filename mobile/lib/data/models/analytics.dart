import 'json_helpers.dart';

/// `MonthlyLoadStatus` from `src/shared/types.ts`.
enum MonthlyLoadStatus {
  safe,
  warning,
  danger;

  static MonthlyLoadStatus fromApi(String? value) {
    return switch (value) {
      'warning' => MonthlyLoadStatus.warning,
      'danger' => MonthlyLoadStatus.danger,
      _ => MonthlyLoadStatus.safe,
    };
  }
}

/// `MonthlyLoadBucket` from `src/shared/types.ts`.
class MonthlyLoadBucket {
  const MonthlyLoadBucket({
    required this.monthKey,
    required this.label,
    required this.jalaliYear,
    required this.jalaliMonth,
    required this.totalAmount,
    required this.paidAmount,
    required this.unpaidAmount,
    required this.installmentCount,
    required this.incomeRatio,
    required this.status,
    required this.isRedMonth,
  });

  final String monthKey;
  final String label;
  final int jalaliYear;
  final int jalaliMonth;
  final int totalAmount;
  final int paidAmount;
  final int unpaidAmount;
  final int installmentCount;
  final double? incomeRatio;
  final MonthlyLoadStatus status;
  final bool isRedMonth;

  MonthlyLoadBucket copyWith({
    int? totalAmount,
    int? paidAmount,
    int? unpaidAmount,
    int? installmentCount,
  }) {
    return MonthlyLoadBucket(
      monthKey: monthKey,
      label: label,
      jalaliYear: jalaliYear,
      jalaliMonth: jalaliMonth,
      totalAmount: totalAmount ?? this.totalAmount,
      paidAmount: paidAmount ?? this.paidAmount,
      unpaidAmount: unpaidAmount ?? this.unpaidAmount,
      installmentCount: installmentCount ?? this.installmentCount,
      incomeRatio: incomeRatio,
      status: status,
      isRedMonth: isRedMonth,
    );
  }

  factory MonthlyLoadBucket.fromJson(Map<String, dynamic> json) {
    return MonthlyLoadBucket(
      monthKey: asString(json['month_key']),
      label: asString(json['label']),
      jalaliYear: asInt(json['jalali_year']),
      jalaliMonth: asInt(json['jalali_month']),
      totalAmount: asInt(json['total_amount']),
      paidAmount: asInt(json['paid_amount']),
      unpaidAmount: asInt(json['unpaid_amount']),
      installmentCount: asInt(json['installment_count']),
      incomeRatio: asDoubleOrNull(json['income_ratio']),
      status: MonthlyLoadStatus.fromApi(json['status'] as String?),
      isRedMonth: asBool(json['is_red_month']),
    );
  }
}

/// `ReliefMilestone` from `src/shared/types.ts`.
class ReliefMilestone {
  const ReliefMilestone({
    required this.monthKey,
    required this.label,
    required this.freedAmount,
    required this.finishedPlanTitles,
  });

  final String monthKey;
  final String label;
  final int freedAmount;
  final List<String> finishedPlanTitles;

  factory ReliefMilestone.fromJson(Map<String, dynamic> json) {
    return ReliefMilestone(
      monthKey: asString(json['month_key']),
      label: asString(json['label']),
      freedAmount: asInt(json['freed_amount']),
      finishedPlanTitles: asStringList(json['finished_plan_titles']),
    );
  }
}

/// `DebtFreedomSummary` from `src/shared/types.ts`.
class DebtFreedomSummary {
  const DebtFreedomSummary({
    required this.isDebtFree,
    required this.debtFreeDate,
    required this.debtFreeJalali,
    required this.daysRemaining,
    required this.totalRemainingDebt,
    required this.totalPaidDebt,
    required this.progressPercent,
    required this.nextRelief,
    required this.reliefMilestones,
  });

  final bool isDebtFree;

  /// Date-only Gregorian `YYYY-MM-DD`, or `null` when debt-free.
  final String? debtFreeDate;
  final String? debtFreeJalali;
  final int daysRemaining;
  final int totalRemainingDebt;
  final int totalPaidDebt;
  final int progressPercent;
  final ReliefMilestone? nextRelief;
  final List<ReliefMilestone> reliefMilestones;

  factory DebtFreedomSummary.fromJson(Map<String, dynamic> json) {
    final rawNext = json['next_relief'];
    final rawMilestones = json['relief_milestones'];
    return DebtFreedomSummary(
      isDebtFree: asBool(json['is_debt_free']),
      debtFreeDate: json['debt_free_date'] is String
          ? json['debt_free_date'] as String
          : null,
      debtFreeJalali: json['debt_free_jalali'] is String
          ? json['debt_free_jalali'] as String
          : null,
      daysRemaining: asInt(json['days_remaining']),
      totalRemainingDebt: asInt(json['total_remaining_debt']),
      totalPaidDebt: asInt(json['total_paid_debt']),
      progressPercent: asInt(json['progress_percent']),
      nextRelief:
          rawNext is Map<String, dynamic> ? ReliefMilestone.fromJson(rawNext) : null,
      reliefMilestones: rawMilestones is List
          ? rawMilestones
              .whereType<Map<String, dynamic>>()
              .map(ReliefMilestone.fromJson)
              .toList(growable: false)
          : const <ReliefMilestone>[],
    );
  }
}

/// `AnalyticsResponse` from `docs/API_CONTRACT.md` §5.10.
class AnalyticsResponse {
  const AnalyticsResponse({
    required this.generatedAt,
    required this.todayIso,
    required this.monthlyIncome,
    required this.redMonthThreshold,
    required this.months,
    required this.freedom,
  });

  final DateTime generatedAt;
  final String todayIso;
  final int? monthlyIncome;
  final double redMonthThreshold;
  final List<MonthlyLoadBucket> months;
  final DebtFreedomSummary freedom;

  factory AnalyticsResponse.fromJson(Map<String, dynamic> json) {
    final rawMonths = json['months'];
    return AnalyticsResponse(
      generatedAt:
          parseUtcTimestampOrNull(json['generated_at']) ?? DateTime.utc(1970),
      todayIso: asString(json['today_iso']),
      monthlyIncome: asIntOrNull(json['monthly_income']),
      redMonthThreshold: asDouble(json['red_month_threshold'], fallback: 0.5),
      months: rawMonths is List
          ? rawMonths
              .whereType<Map<String, dynamic>>()
              .map(MonthlyLoadBucket.fromJson)
              .toList(growable: false)
          : const <MonthlyLoadBucket>[],
      freedom: DebtFreedomSummary.fromJson(asJsonMap(json['freedom'])),
    );
  }
}
