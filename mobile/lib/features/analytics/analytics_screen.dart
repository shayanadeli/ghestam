import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/format/input_parsers.dart';
import '../../core/format/jalali_format.dart';
import '../../core/format/persian.dart';
import '../../core/theme/theme_controller.dart';
import '../../data/models/analytics.dart';
import '../plans/plans_controller.dart';
import 'analytics_controller.dart';
import 'analytics_engine.dart';
import 'jalali_math.dart' show jalaliMonthKeyForIso;

const double _chartHeight = 190;
const double _barMaxHeight = 160;

const Map<int, String> _shortMonthLabels = {
  1: 'فرو',
  2: 'ارد',
  3: 'خرد',
  4: 'تیر',
  5: 'مرد',
  6: 'شهر',
  7: 'مهر',
  8: 'آبا',
  9: 'آذر',
  10: 'دی',
  11: 'بهم',
  12: 'اسف',
};

String _percentLabel(double ratio) =>
    '${toPersianDigits((ratio * 100).round())}٪';

String _monthStatusLabel(MonthlyLoadStatus status) => switch (status) {
      MonthlyLoadStatus.safe => 'امن',
      MonthlyLoadStatus.warning => 'هشدار',
      MonthlyLoadStatus.danger => 'پرریسک',
    };

Color _statusColor(BuildContext context, MonthlyLoadStatus status) {
  final theme = Theme.of(context);
  final dark = theme.brightness == Brightness.dark;
  return switch (status) {
    MonthlyLoadStatus.safe =>
      dark ? const Color(0xFF45A088) : const Color(0xFF1F6F5C),
    MonthlyLoadStatus.warning =>
      dark ? const Color(0xFFE0A84B) : const Color(0xFFB7791F),
    MonthlyLoadStatus.danger => theme.colorScheme.error,
  };
}

Color _verdictColor(BuildContext context, SimulationVerdict verdict) {
  final theme = Theme.of(context);
  final dark = theme.brightness == Brightness.dark;
  return switch (verdict) {
    SimulationVerdict.safe =>
      dark ? const Color(0xFF45A088) : const Color(0xFF1F6F5C),
    SimulationVerdict.caution =>
      dark ? const Color(0xFFE0A84B) : const Color(0xFFB7791F),
    SimulationVerdict.risky => theme.colorScheme.error,
  };
}

class _SimulatorEvaluation {
  const _SimulatorEvaluation.invalid(this.error) : result = null;

  const _SimulatorEvaluation.valid({required this.result}) : error = null;

  final String? error;
  final SimulationResult? result;
}

class AnalyticsScreen extends StatefulWidget {
  const AnalyticsScreen({super.key});

  @override
  State<AnalyticsScreen> createState() => _AnalyticsScreenState();
}

class _AnalyticsScreenState extends State<AnalyticsScreen> {
  late final TextEditingController _amountController;
  late final TextEditingController _countController;
  late final TextEditingController _intervalController;
  late final TextEditingController _firstDueController;

  @override
  void initState() {
    super.initState();
    _amountController = TextEditingController();
    _countController = TextEditingController(text: toPersianDigits(1));
    _intervalController = TextEditingController(text: toPersianDigits(1));
    _firstDueController = TextEditingController(text: tehranTodayIso());
  }

  @override
  void dispose() {
    _amountController.dispose();
    _countController.dispose();
    _intervalController.dispose();
    _firstDueController.dispose();
    super.dispose();
  }

  void _onSimulatorChanged() {
    if (!mounted) return;
    setState(() {});
  }

  void _resetSimulator() {
    setState(() {
      _amountController.clear();
      _countController.text = toPersianDigits(1);
      _intervalController.text = toPersianDigits(1);
      _firstDueController.text = tehranTodayIso();
    });
  }

  _SimulatorEvaluation _evaluate(AnalyticsResponse analytics) {
    final rawAmount = _amountController.text.trim();
    if (rawAmount.isEmpty) {
      return const _SimulatorEvaluation.invalid('مبلغ هر قسط را وارد کنید.');
    }
    final amount = parsePositiveIntInput(rawAmount);
    if (amount == null) {
      return const _SimulatorEvaluation.invalid(
        'مبلغ هر قسط باید عددی صحیح و مثبت (به تومان) باشد.',
      );
    }

    final rawCount = _countController.text.trim();
    if (rawCount.isEmpty) {
      return const _SimulatorEvaluation.invalid('تعداد اقساط را وارد کنید.');
    }
    final count = parsePositiveIntInput(rawCount);
    if (count == null) {
      return const _SimulatorEvaluation.invalid(
        'تعداد اقساط باید عدد صحیح باشد.',
      );
    }
    if (count < 1 || count > 60) {
      return const _SimulatorEvaluation.invalid(
        'تعداد اقساط باید بین ۱ تا ۶۰ باشد.',
      );
    }

    final rawInterval = _intervalController.text.trim();
    final interval = rawInterval.isEmpty ? 1 : parsePositiveIntInput(rawInterval);
    if (interval == null || interval < 1 || interval > 12) {
      return const _SimulatorEvaluation.invalid(
        'فاصله اقساط باید بین ۱ تا ۱۲ ماه باشد.',
      );
    }

    final firstDueDate = normalizeIsoDateInput(_firstDueController.text);
    if (firstDueDate == null) {
      return const _SimulatorEvaluation.invalid(
        'تاریخ نخستین سررسید را به شکل YYYY-MM-DD وارد کنید.',
      );
    }

    final draft = SimulationDraft(
      amount: amount,
      installmentCount: count,
      firstDueDate: firstDueDate,
      intervalMonths: interval,
    );
    try {
      final result = AnalyticsEngine.simulateNewPlan(
        analytics.months,
        analytics.monthlyIncome,
        draft,
      );
      return _SimulatorEvaluation.valid(result: result);
    } catch (_) {
      return const _SimulatorEvaluation.invalid(
        'محاسبه شبیه‌سازی با این مشخصات ممکن نشد.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final analyticsController = context.watch<AnalyticsController>();
    final plansController = context.watch<PlansController>();
    final quickBlur =
        context.select<ThemeController, bool>((c) => c.quickBlur);
    final analytics = analyticsController.analytics;
    final initialLoading = !plansController.hasLoaded &&
        plansController.errorMessage == null &&
        !plansController.offline;
    final failedWithoutData = analytics != null &&
        plansController.plans.isEmpty &&
        plansController.errorMessage != null &&
        !plansController.loading;

    if (analytics == null || initialLoading) {
      return const _AnalyticsLoading();
    }

    if (failedWithoutData) {
      final message = plansController.errorMessage!;
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(22),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    Icons.insights_outlined,
                    size: 48,
                    color: scheme.primary,
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'تحلیل در دسترس نیست',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    message,
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodySmall?.copyWith(height: 1.7),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.tonal(
                    onPressed: analyticsController.refresh,
                    child: const Text('تلاش دوباره'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    final evaluation = _evaluate(analytics);
    final simulatedMonths = evaluation.result?.months;

    return RefreshIndicator(
      onRefresh: analyticsController.refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
        children: [
          _FreedomHeaderCard(analytics: analytics, quickBlur: quickBlur),
          if (analyticsController.syncError != null) ...[
            const SizedBox(height: 10),
            Card(
              child: Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.info_outline_rounded,
                      size: 18,
                      color: scheme.error,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'به‌روزرسانی تحلیل انجام نشد؛ نمایش بر اساس محاسبه محلی است.',
                        style: theme.textTheme.bodySmall?.copyWith(height: 1.5),
                      ),
                    ),
                    TextButton(
                      onPressed: analyticsController.refresh,
                      child: const Text('تلاش دوباره'),
                    ),
                  ],
                ),
              ),
            ),
          ],
          const SizedBox(height: 14),
          _LoadChartCard(
            analytics: analytics,
            quickBlur: quickBlur,
            simulatedMonths: simulatedMonths,
          ),
          const SizedBox(height: 14),
          _SimulatorCard(
            analytics: analytics,
            evaluation: evaluation,
            quickBlur: quickBlur,
            amountController: _amountController,
            countController: _countController,
            intervalController: _intervalController,
            firstDueController: _firstDueController,
            onChanged: _onSimulatorChanged,
            onReset: _resetSimulator,
          ),
          const SizedBox(height: 14),
          _MilestonesCard(analytics: analytics, quickBlur: quickBlur),
        ],
      ),
    );
  }
}

class _AnalyticsLoading extends StatelessWidget {
  const _AnalyticsLoading();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            CircularProgressIndicator(color: scheme.primary),
            const SizedBox(height: 14),
            Text(
              'در حال محاسبه تحلیل…',
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.7),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _FreedomHeaderCard extends StatelessWidget {
  const _FreedomHeaderCard({
    required this.analytics,
    required this.quickBlur,
  });

  final AnalyticsResponse analytics;
  final bool quickBlur;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final freedom = analytics.freedom;
    final progress = freedom.progressPercent.clamp(0, 100).toInt();

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: scheme.primary.withValues(alpha: 0.14),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.flag_rounded,
                    size: 20,
                    color: scheme.primary,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'روز آزادی از قسط',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        freedom.isDebtFree
                            ? 'بدهی اقساطی فعالی نداری'
                            : 'شمارش معکوس تا پرداخت آخرین قسط',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: scheme.onSurface.withValues(alpha: 0.65),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (freedom.isDebtFree)
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: scheme.primary.withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Row(
                  children: [
                    Icon(
                      Icons.celebration_rounded,
                      color: scheme.primary,
                      size: 22,
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'تبریک! از قسط‌ها آزاد شدی. هیچ قسط پرداخت‌نشده‌ای برای طرح‌های فعال باقی نمانده است.',
                        style: theme.textTheme.bodySmall?.copyWith(height: 1.6),
                      ),
                    ),
                  ],
                ),
              )
            else ...[
              Row(
                children: [
                  Expanded(
                    child: _MiniStat(
                      label: 'روز آزادی',
                      value: freedom.debtFreeJalali ?? '—',
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _MiniStat(
                      label: 'باقی‌مانده',
                      value: '${toPersianDigits(freedom.daysRemaining)} روز',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'بدهی باقی‌مانده',
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.65),
                      ),
                    ),
                  ),
                  Text(
                    formatToman(
                      freedom.totalRemainingDebt,
                      blurred: quickBlur,
                    ),
                    style: theme.textTheme.bodySmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'پیشرفت پرداخت',
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.65),
                      ),
                    ),
                  ),
                  Text(
                    '${toPersianDigits(progress)}٪',
                    style: theme.textTheme.labelSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: scheme.primary,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: LinearProgressIndicator(
                  value: progress / 100,
                  minHeight: 7,
                  backgroundColor:
                      scheme.surfaceContainerHighest.withValues(alpha: 0.8),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _MiniStat extends StatelessWidget {
  const _MiniStat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: theme.textTheme.labelSmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.65),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

class _LoadChartCard extends StatelessWidget {
  const _LoadChartCard({
    required this.analytics,
    required this.quickBlur,
    required this.simulatedMonths,
  });

  final AnalyticsResponse analytics;
  final bool quickBlur;
  final List<MonthlyLoadBucket>? simulatedMonths;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final baseMonths = analytics.months;
    final simMonths = simulatedMonths;
    final income = analytics.monthlyIncome;
    final hasIncome = income != null && income > 0;
    final thresholdRatio = analytics.redMonthThreshold > 0
        ? analytics.redMonthThreshold
        : AnalyticsEngine.redMonthThreshold;
    final thresholdAmount = hasIncome ? income * thresholdRatio : 0.0;

    var chartMax = thresholdAmount < 1 ? 1.0 : thresholdAmount;
    var peakAmount = 0;
    var hasDelta = false;
    final rows = <_ChartRow>[];
    for (var i = 0; i < baseMonths.length; i++) {
      final base = baseMonths[i];
      final current = simMonths != null && i < simMonths.length
          ? simMonths[i]
          : base;
      final delta = current.totalAmount - base.totalAmount;
      if (delta > 0) hasDelta = true;
      if (base.totalAmount > chartMax) chartMax = base.totalAmount.toDouble();
      if (current.totalAmount > chartMax) {
        chartMax = current.totalAmount.toDouble();
      }
      if (current.totalAmount > peakAmount) peakAmount = current.totalAmount;
      rows.add(
        _ChartRow(
          base: base,
          current: current,
          deltaAmount: delta > 0 ? delta : 0,
        ),
      );
    }

    final thresholdFraction = hasIncome
        ? (thresholdAmount / chartMax).clamp(0.0, 1.0).toDouble()
        : null;
    final redMonthCount =
        rows.where((row) => row.current.isRedMonth).length;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'بار اقساط ۱۲ ماه آینده',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        hasIncome
                            ? 'خط‌چین ${_percentLabel(thresholdRatio)} درآمد ماهانه'
                            : 'درآمد ماهانه تنظیم نشده است',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: scheme.onSurface.withValues(alpha: 0.65),
                        ),
                      ),
                    ],
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 9,
                    vertical: 4,
                  ),
                  decoration: BoxDecoration(
                    color: scheme.primary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    '${toPersianDigits(rows.length)} ماه',
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: scheme.primary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            if (!hasIncome) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.info_outline_rounded,
                      size: 18,
                      color: scheme.primary,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'درآمد ماهانه ثبت نشده است',
                            style: theme.textTheme.labelLarge?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            'برای نمایش خط ۵۰٪ درآمد و ارزیابی دقیق فشار اقساط، درآمد ماهانه را در تب تنظیمات وارد کنید.',
                            style: theme.textTheme.bodySmall?.copyWith(
                              height: 1.6,
                              color: scheme.onSurface.withValues(alpha: 0.7),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            if (rows.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 28),
                child: Text(
                  'داده‌ای برای نمایش بار ماهانه موجود نیست.',
                  textAlign: TextAlign.center,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
              )
            else ...[
              SizedBox(
                height: _chartHeight,
                child: Stack(
                  children: [
                    if (thresholdFraction != null)
                      Positioned(
                        left: 0,
                        right: 0,
                        bottom: _barMaxHeight * thresholdFraction,
                        child: SizedBox(
                          height: 1,
                          child: CustomPaint(
                            painter: _DashedLinePainter(
                              scheme.error.withValues(alpha: 0.55),
                            ),
                          ),
                        ),
                      ),
                    Positioned.fill(
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          for (final row in rows)
                            Expanded(
                              child: _MonthBarColumn(
                                row: row,
                                chartMax: chartMax,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 4),
              Row(
                children: [
                  for (final row in rows)
                    Expanded(
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(
                          _shortMonthLabels[row.current.jalaliMonth] ??
                              row.current.label,
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: row.current.isRedMonth
                                ? scheme.error
                                : scheme.onSurface.withValues(alpha: 0.65),
                            fontWeight: row.current.isRedMonth
                                ? FontWeight.w700
                                : FontWeight.w400,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              Wrap(
                spacing: 12,
                runSpacing: 6,
                children: [
                  _LegendItem(
                    color: _statusColor(context, MonthlyLoadStatus.safe),
                    label: 'امن',
                  ),
                  _LegendItem(
                    color: _statusColor(context, MonthlyLoadStatus.warning),
                    label: 'هشدار',
                  ),
                  _LegendItem(
                    color: _statusColor(context, MonthlyLoadStatus.danger),
                    label: 'پرریسک',
                  ),
                  if (hasDelta)
                    _LegendItem(
                      color: scheme.primary,
                      label: 'افزوده شبیه‌سازی',
                    ),
                ],
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 12,
                runSpacing: 4,
                alignment: WrapAlignment.spaceBetween,
                children: [
                  Text(
                    'اوج بار ماهانه: ${formatToman(peakAmount, blurred: quickBlur)}',
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: scheme.onSurface.withValues(alpha: 0.7),
                    ),
                  ),
                  Text(
                    hasIncome
                        ? 'آستانه هشدار: ${_percentLabel(thresholdRatio)} درآمد'
                        : 'خط ۵۰٪ درآمد غیرفعال است',
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: scheme.onSurface.withValues(alpha: 0.55),
                    ),
                  ),
                ],
              ),
              if (redMonthCount > 0) ...[
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 3,
                      ),
                      decoration: BoxDecoration(
                        color: scheme.error.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '${toPersianDigits(redMonthCount)} ماه پرریسک',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: scheme.error,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}

class _ChartRow {
  const _ChartRow({
    required this.base,
    required this.current,
    required this.deltaAmount,
  });

  final MonthlyLoadBucket base;
  final MonthlyLoadBucket current;
  final int deltaAmount;
}

class _MonthBarColumn extends StatelessWidget {
  const _MonthBarColumn({required this.row, required this.chartMax});

  final _ChartRow row;
  final double chartMax;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final current = row.current;
    final total = current.totalAmount;
    final baseAmount = row.base.totalAmount;
    final totalHeight = total > 0
        ? (total / chartMax * _barMaxHeight)
            .clamp(4.0, _barMaxHeight)
            .toDouble()
        : 2.0;
    final baseShare =
        total > 0 ? (baseAmount / total).clamp(0.0, 1.0).toDouble() : 0.0;
    final baseHeight = total > 0 ? totalHeight * baseShare : 0.0;
    final deltaHeight = total > 0 ? totalHeight - baseHeight : 0.0;
    final barColor = _statusColor(context, row.base.status);
    final deltaColor = scheme.primary;
    final baseTopRadius = deltaHeight > 0.1 ? 0.0 : 5.0;

    return LayoutBuilder(
      builder: (context, constraints) {
        final barWidth =
            (constraints.maxWidth * 0.62).clamp(6.0, 20.0).toDouble();
        return Stack(
          alignment: Alignment.bottomCenter,
          clipBehavior: Clip.none,
          children: [
            if (total > 0)
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (deltaHeight > 0.1)
                    Container(
                      width: barWidth,
                      height: deltaHeight,
                      decoration: BoxDecoration(
                        color: deltaColor.withValues(alpha: 0.65),
                        borderRadius: const BorderRadius.vertical(
                          top: Radius.circular(5),
                        ),
                      ),
                    ),
                  if (baseHeight > 0.1)
                    Container(
                      width: barWidth,
                      height: baseHeight,
                      decoration: BoxDecoration(
                        color: barColor,
                        borderRadius: BorderRadius.vertical(
                          top: Radius.circular(baseTopRadius),
                        ),
                      ),
                    ),
                ],
              )
            else
              Container(
                width: barWidth,
                height: 2,
                decoration: BoxDecoration(
                  color: scheme.onSurface.withValues(alpha: 0.15),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
            if (current.isRedMonth && total > 0)
              Positioned(
                bottom: totalHeight + 4,
                child: Container(
                  width: 15,
                  height: 15,
                  decoration: BoxDecoration(
                    color: scheme.error,
                    shape: BoxShape.circle,
                  ),
                  alignment: Alignment.center,
                  child: Text(
                    '!',
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: scheme.onError,
                      fontSize: 10,
                      height: 1,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
              ),
          ],
        );
      },
    );
  }
}

class _DashedLinePainter extends CustomPainter {
  const _DashedLinePainter(this.color);

  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1.2;
    const dash = 5.0;
    const gap = 4.0;
    var x = 0.0;
    while (x < size.width) {
      final end = (x + dash).clamp(0.0, size.width).toDouble();
      canvas.drawLine(Offset(x, 0), Offset(end, 0), paint);
      x += dash + gap;
    }
  }

  @override
  bool shouldRepaint(covariant _DashedLinePainter oldDelegate) =>
      oldDelegate.color != color;
}

class _LegendItem extends StatelessWidget {
  const _LegendItem({required this.color, required this.label});

  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 9,
          height: 9,
          decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        ),
        const SizedBox(width: 5),
        Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            color: theme.colorScheme.onSurface.withValues(alpha: 0.75),
          ),
        ),
      ],
    );
  }
}

class _SimulatorCard extends StatelessWidget {
  const _SimulatorCard({
    required this.analytics,
    required this.evaluation,
    required this.quickBlur,
    required this.amountController,
    required this.countController,
    required this.intervalController,
    required this.firstDueController,
    required this.onChanged,
    required this.onReset,
  });

  final AnalyticsResponse analytics;
  final _SimulatorEvaluation evaluation;
  final bool quickBlur;
  final TextEditingController amountController;
  final TextEditingController countController;
  final TextEditingController intervalController;
  final TextEditingController firstDueController;
  final VoidCallback onChanged;
  final VoidCallback onReset;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final dueDate = normalizeIsoDateInput(firstDueController.text);
    final income = analytics.monthlyIncome;
    final hasIncome = income != null && income > 0;
    final thresholdRatio = analytics.redMonthThreshold > 0
        ? analytics.redMonthThreshold
        : AnalyticsEngine.redMonthThreshold;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'این قسط جدید رو بردارم؟',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        'اثر یک طرح فرضی را روی ۱۲ ماه آینده بسنجید',
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: scheme.onSurface.withValues(alpha: 0.65),
                        ),
                      ),
                    ],
                  ),
                ),
                TextButton.icon(
                  onPressed: onReset,
                  icon: const Icon(Icons.restart_alt_rounded, size: 17),
                  label: const Text('پاک کردن'),
                ),
              ],
            ),
            const SizedBox(height: 14),
            TextField(
              controller: amountController,
              keyboardType: TextInputType.number,
              textInputAction: TextInputAction.next,
              obscureText: quickBlur,
              enableSuggestions: false,
              autocorrect: false,
              onChanged: (_) => onChanged(),
              decoration: InputDecoration(
                labelText: 'مبلغ هر قسط (تومان)',
                hintText: 'مثلاً ۲٬۰۰۰٬۰۰۰',
                prefixIcon: quickBlur
                    ? const Icon(Icons.visibility_off_outlined, size: 19)
                    : null,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: countController,
                    keyboardType: TextInputType.number,
                    textInputAction: TextInputAction.next,
                    onChanged: (_) => onChanged(),
                    decoration: const InputDecoration(
                      labelText: 'تعداد اقساط',
                      hintText: '۱ تا ۶۰',
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: intervalController,
                    keyboardType: TextInputType.number,
                    textInputAction: TextInputAction.next,
                    onChanged: (_) => onChanged(),
                    decoration: const InputDecoration(
                      labelText: 'فاصله اقساط (ماه)',
                      hintText: '۱ تا ۱۲',
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: firstDueController,
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.left,
              keyboardType: TextInputType.datetime,
              onChanged: (_) => onChanged(),
              decoration: InputDecoration(
                labelText: 'نخستین سررسید (YYYY-MM-DD)',
                hintText: '۲۰۲۶-۱۲-۲۳',
                helperText: dueDate == null
                    ? 'تاریخ میلادی معتبر وارد کنید.'
                    : formatJalaliDate(dueDate),
              ),
            ),
            const SizedBox(height: 16),
            if (evaluation.result == null)
              _SimulatorPlaceholder(error: evaluation.error)
            else
              _SimulatorResultView(
                result: evaluation.result!,
                baseMonths: analytics.months,
                hasIncome: hasIncome,
                thresholdRatio: thresholdRatio,
                quickBlur: quickBlur,
              ),
          ],
        ),
      ),
    );
  }
}

class _SimulatorPlaceholder extends StatelessWidget {
  const _SimulatorPlaceholder({required this.error});

  final String? error;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (error != null) ...[
            Text(
              error!,
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.error,
                fontWeight: FontWeight.w600,
                height: 1.6,
              ),
            ),
            const SizedBox(height: 4),
          ],
          Text(
            'مبلغ قسط، تعداد اقساط و نخستین سررسید را کامل کنید تا نتیجه شبیه‌سازی نمایش داده شود.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.65),
              height: 1.6,
            ),
          ),
        ],
      ),
    );
  }
}

class _SimulatorResultView extends StatelessWidget {
  const _SimulatorResultView({
    required this.result,
    required this.baseMonths,
    required this.hasIncome,
    required this.thresholdRatio,
    required this.quickBlur,
  });

  final SimulationResult result;
  final List<MonthlyLoadBucket> baseMonths;
  final bool hasIncome;
  final double thresholdRatio;
  final bool quickBlur;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final verdict = result.verdict;
    final verdictColor = _verdictColor(context, verdict);
    final maxRatio = result.maxRatio;
    final maxRatioLabel = maxRatio != null
        ? _percentLabel(maxRatio)
        : '—';
    final warningLabel = _percentLabel(AnalyticsEngine.warningThreshold);
    final redLabel = _percentLabel(thresholdRatio);

    final note = switch (verdict) {
      SimulationVerdict.safe =>
        'بار ماهانه در محدوده امن (زیر $warningLabel درآمد) باقی می‌ماند.',
      SimulationVerdict.caution => hasIncome
          ? 'بار ماهانه به محدوده هشدار ($warningLabel تا $redLabel درآمد) رسیده است.'
          : 'درآمد ماهانه ثبت نشده است؛ تا زمانی که درآمد ماهانه را در تنظیمات وارد کنید، ارزیابی محافظه‌کارانه «احتیاط» نمایش داده می‌شود.',
      SimulationVerdict.risky =>
        'دست‌کم یک ماه از $redLabel درآمد ماهانه عبور می‌کند و فشار بالایی ایجاد می‌شود.',
    };

    var basePeak = 0;
    for (final month in baseMonths) {
      if (month.totalAmount > basePeak) basePeak = month.totalAmount;
    }
    var simulatedPeak = 0;
    final affected = <_SimulatedMonthComparison>[];
    for (var i = 0; i < result.months.length; i++) {
      final current = result.months[i];
      if (current.totalAmount > simulatedPeak) {
        simulatedPeak = current.totalAmount;
      }
      if (i < baseMonths.length) {
        final base = baseMonths[i];
        if (current.totalAmount > base.totalAmount) {
          affected.add(
            _SimulatedMonthComparison(base: base, current: current),
          );
        }
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: verdictColor.withValues(alpha: 0.1),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: verdictColor.withValues(alpha: 0.35)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: verdictColor.withValues(alpha: 0.18),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      verdict.labelFa,
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: verdictColor,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  const Spacer(),
                  Text(
                    'نتیجه شبیه‌سازی',
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: scheme.onSurface.withValues(alpha: 0.6),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: _SimMetric(
                      label: 'اوج بار نسبت به درآمد',
                      value: maxRatioLabel,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _SimMetric(
                      label: 'ماه‌های پرریسک',
                      value: toPersianDigits(result.redMonthsCount),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: _SimMetric(
                      label: 'ماه‌های بحرانی جدید',
                      value: toPersianDigits(result.newRedMonthsCount),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Text(
                note,
                style: theme.textTheme.bodySmall?.copyWith(height: 1.6),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Text(
          'مقایسه قبل و بعد',
          style: theme.textTheme.labelLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            Expanded(
              child: _CompareBox(
                label: 'اوج بار فعلی',
                value: formatToman(basePeak, blurred: quickBlur),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _CompareBox(
                label: 'اوج بار با طرح جدید',
                value: formatToman(simulatedPeak, blurred: quickBlur),
                highlight: simulatedPeak > basePeak,
              ),
            ),
          ],
        ),
        const SizedBox(height: 10),
        if (affected.isEmpty)
          Text(
            'طرح جدید در ۱۲ ماه آینده باری اضافه نمی‌کند.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.65),
              height: 1.6,
            ),
          )
        else
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'ماه‌های تحت تأثیر طرح جدید',
                style: theme.textTheme.labelSmall?.copyWith(
                  color: scheme.onSurface.withValues(alpha: 0.65),
                ),
              ),
              const SizedBox(height: 6),
              for (final item in affected)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: scheme.surfaceContainerHighest
                          .withValues(alpha: 0.45),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                item.current.label,
                                style: theme.textTheme.labelMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 7,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: _statusColor(
                                  context,
                                  item.current.status,
                                ).withValues(alpha: 0.16),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: Text(
                                _monthStatusLabel(item.current.status),
                                style: theme.textTheme.labelSmall?.copyWith(
                                  color: _statusColor(
                                    context,
                                    item.current.status,
                                  ),
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Row(
                          children: [
                            Expanded(
                              child: _CompareCell(
                                label: 'قبل',
                                value: formatToman(
                                  item.base.totalAmount,
                                  blurred: quickBlur,
                                ),
                              ),
                            ),
                            Padding(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 6),
                              child: Icon(
                                Icons.arrow_back_rounded,
                                size: 15,
                                color: scheme.onSurface.withValues(alpha: 0.5),
                              ),
                            ),
                            Expanded(
                              child: _CompareCell(
                                label: 'بعد',
                                value: formatToman(
                                  item.current.totalAmount,
                                  blurred: quickBlur,
                                ),
                                highlight: true,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

class _SimMetric extends StatelessWidget {
  const _SimMetric({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: scheme.surface.withValues(alpha: 0.65),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.labelSmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.65),
              fontSize: 10,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      ),
    );
  }
}

class _CompareBox extends StatelessWidget {
  const _CompareBox({
    required this.label,
    required this.value,
    this.highlight = false,
  });

  final String label;
  final String value;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(11),
      decoration: BoxDecoration(
        color: highlight
            ? scheme.primary.withValues(alpha: 0.1)
            : scheme.surfaceContainerHighest.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: theme.textTheme.labelSmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.65),
            ),
          ),
          const SizedBox(height: 4),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerRight,
            child: Text(
              value,
              style: theme.textTheme.bodySmall?.copyWith(
                fontWeight: FontWeight.w800,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _CompareCell extends StatelessWidget {
  const _CompareCell({
    required this.label,
    required this.value,
    this.highlight = false,
  });

  final String label;
  final String value;
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            color: scheme.onSurface.withValues(alpha: 0.55),
          ),
        ),
        const SizedBox(height: 2),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerRight,
          child: Text(
            value,
            style: theme.textTheme.labelSmall?.copyWith(
              fontWeight: FontWeight.w700,
              color: highlight ? scheme.primary : null,
            ),
          ),
        ),
      ],
    );
  }
}

class _SimulatedMonthComparison {
  const _SimulatedMonthComparison({required this.base, required this.current});

  final MonthlyLoadBucket base;
  final MonthlyLoadBucket current;
}

class _MilestonesCard extends StatelessWidget {
  const _MilestonesCard({required this.analytics, required this.quickBlur});

  final AnalyticsResponse analytics;
  final bool quickBlur;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final todayKey = jalaliMonthKeyForIso(analytics.todayIso);
    final upcoming = analytics.freedom.reliefMilestones
        .where((milestone) => milestone.monthKey.compareTo(todayKey) >= 0)
        .toList(growable: false);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'نقاط تنفس پیش رو',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 3),
            Text(
              'ماه‌هایی که با پایان یک طرح، قسط ماهانه آزاد می‌شود',
              style: theme.textTheme.labelSmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.65),
              ),
            ),
            const SizedBox(height: 12),
            if (upcoming.isEmpty)
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  'هنوز نقطه تنفسی برای ماه‌های آینده ثبت نشده است.',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
              )
            else
              for (var i = 0; i < upcoming.length; i++) ...[
                if (i > 0) const SizedBox(height: 10),
                _MilestoneRow(
                  milestone: upcoming[i],
                  quickBlur: quickBlur,
                ),
              ],
          ],
        ),
      ),
    );
  }
}

class _MilestoneRow extends StatelessWidget {
  const _MilestoneRow({required this.milestone, required this.quickBlur});

  final ReliefMilestone milestone;
  final bool quickBlur;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  milestone.label,
                  style: theme.textTheme.labelLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              Text(
                '+ ${formatToman(milestone.freedAmount, blurred: quickBlur)} در ماه',
                style: theme.textTheme.labelSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: scheme.primary,
                ),
              ),
            ],
          ),
          if (milestone.finishedPlanTitles.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final title in milestone.finishedPlanTitles)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: scheme.surface.withValues(alpha: 0.8),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      title,
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.75),
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
