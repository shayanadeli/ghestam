import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/format/jalali_format.dart';
import '../../core/format/persian.dart';
import '../../core/theme/theme_controller.dart';
import '../../data/models/analytics.dart';
import '../../data/models/installment.dart';
import '../../data/models/plan.dart';
import '../analytics/analytics_controller.dart';
import '../auth/auth_controller.dart';
import '../plans/plan_detail_screen.dart';
import '../plans/plan_feedback.dart';
import '../plans/plan_shared_widgets.dart';
import '../plans/plans_controller.dart';

class DashboardScreen extends StatelessWidget {
  const DashboardScreen({super.key});

  Future<void> _markPaid(BuildContext context, int installmentId) async {
    final controller = context.read<PlansController>();
    final result = await controller.togglePaid(installmentId, true);
    if (!context.mounted) return;
    if (result.ok) {
      await HapticFeedback.lightImpact();
    }
    if (!context.mounted) return;
    showPlansResultSnackBar(
      context,
      result,
      successMessage: 'قسط به‌عنوان پرداخت‌شده ثبت شد.',
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final controller = context.watch<PlansController>();
    final analyticsController = context.watch<AnalyticsController>();
    final quickBlur = context.select<ThemeController, bool>((c) => c.quickBlur);
    final userName = context.select<AuthController, String?>(
      (c) => c.user?.name,
    );
    final todayIso = tehranTodayIso();
    final unpaid = controller.unpaidUpcoming;
    final progressPercent = (controller.paidProgress * 100).round();
    final initialLoading = controller.loading && !controller.hasLoaded;
    final freedom = initialLoading
        ? null
        : analyticsController.analytics?.freedom;

    Widget upcomingCard(Installment installment) {
      final plan = controller.planById(installment.planId);
      return _UpcomingInstallmentCard(
        installment: installment,
        plan: plan,
        planRemainingAmount: plan == null
            ? 0
            : controller.remainingAmountForPlan(plan),
        quickBlur: quickBlur,
        todayIso: todayIso,
        canEdit: controller.canEditInstallment(installment),
        onMarkPaid: () => _markPaid(context, installment.id),
        onOpenPlan: () {
          Navigator.of(context).push(
            MaterialPageRoute<void>(
              builder: (_) => PlanDetailScreen(planId: installment.planId),
            ),
          );
        },
      );
    }

    return RefreshIndicator(
      onRefresh: controller.refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          userName == null || userName.isEmpty
                              ? 'سلام!'
                              : 'سلام، $userName 👋',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                      Text(
                        formatJalaliDate(todayIso),
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: scheme.onSurface.withValues(alpha: 0.6),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  Text(
                    'مجموع باقی‌مانده اقساط',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: scheme.onSurface.withValues(alpha: 0.65),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    formatToman(
                      controller.totalRemainingAmount,
                      blurred: quickBlur,
                    ),
                    style: theme.textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: scheme.primary,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: _StatBox(
                          label: 'سررسید این ماه',
                          value: formatToman(
                            controller.thisMonthDueTotal(todayIso),
                            blurred: quickBlur,
                          ),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _StatBox(
                          label: 'پرداخت‌شده تا امروز',
                          value: formatToman(
                            controller.totalPaidAmount,
                            blurred: quickBlur,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'پیشرفت پرداخت',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.onSurface.withValues(alpha: 0.65),
                          ),
                        ),
                      ),
                      Text(
                        '${toPersianDigits(progressPercent)}٪',
                        style: theme.textTheme.bodySmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: scheme.primary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: LinearProgressIndicator(
                      value: controller.paidProgress,
                      minHeight: 8,
                      backgroundColor: scheme.surfaceContainerHighest
                          .withValues(alpha: 0.8),
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          _DebtFreedomCard(freedom: freedom, quickBlur: quickBlur),
          if (controller.errorMessage != null && !controller.offline) ...[
            const SizedBox(height: 12),
            Card(
              child: ListTile(
                leading: Icon(Icons.error_outline_rounded, color: scheme.error),
                title: Text(
                  controller.errorMessage!,
                  style: theme.textTheme.bodySmall?.copyWith(height: 1.6),
                ),
                trailing: TextButton(
                  onPressed: controller.refresh,
                  child: const Text('تلاش دوباره'),
                ),
              ),
            ),
          ],
          const SizedBox(height: 18),
          Row(
            children: [
              Expanded(
                child: Text(
                  'اقساط نزدیک و عقب‌افتاده',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              if (unpaid.isNotEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 9,
                    vertical: 3,
                  ),
                  decoration: BoxDecoration(
                    color: scheme.primary.withValues(alpha: 0.14),
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    toPersianDigits(unpaid.length),
                    style: theme.textTheme.labelSmall?.copyWith(
                      color: scheme.primary,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          if (controller.loading && controller.plans.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 36),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (!controller.hasLoaded &&
              controller.plans.isEmpty &&
              controller.errorMessage != null)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  children: [
                    Icon(
                      Icons.cloud_off_rounded,
                      size: 40,
                      color: scheme.primary,
                    ),
                    const SizedBox(height: 10),
                    Text(
                      controller.errorMessage!,
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodyMedium?.copyWith(height: 1.7),
                    ),
                    const SizedBox(height: 12),
                    FilledButton.tonal(
                      onPressed: controller.refresh,
                      child: const Text('تلاش دوباره'),
                    ),
                  ],
                ),
              ),
            )
          else if (unpaid.isEmpty)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  children: [
                    Icon(
                      controller.plans.isEmpty
                          ? Icons.account_balance_wallet_outlined
                          : Icons.celebration_rounded,
                      size: 44,
                      color: scheme.primary,
                    ),
                    const SizedBox(height: 10),
                    Text(
                      controller.plans.isEmpty
                          ? 'هنوز طرحی ثبت نشده است'
                          : 'قسط پرداخت‌نشده‌ای ندارید',
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      controller.plans.isEmpty
                          ? 'از تب «طرح‌ها» اولین طرح خود را بسازید تا اقساط و سررسیدها اینجا نمایش داده شوند.'
                          : 'همه اقساط طرح‌های فعال شما پرداخت شده‌اند. آفرین!',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.7),
                        height: 1.7,
                      ),
                    ),
                  ],
                ),
              ),
            )
          else
            for (final installment in unpaid) ...[
              upcomingCard(installment),
              const SizedBox(height: 10),
            ],
          const SizedBox(height: 16),
        ],
      ),
    );
  }
}

class _DebtFreedomCard extends StatelessWidget {
  const _DebtFreedomCard({required this.freedom, required this.quickBlur});

  final DebtFreedomSummary? freedom;
  final bool quickBlur;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final data = freedom;
    final nextRelief = data?.nextRelief;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                    color: scheme.primary.withValues(alpha: 0.14),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.flag_rounded,
                    size: 18,
                    color: scheme.primary,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'روز آزادی از قسط',
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                if (data != null && data.isDebtFree)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 9,
                      vertical: 3,
                    ),
                    decoration: BoxDecoration(
                      color: scheme.primary.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      'آزاد از قسط',
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: scheme.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            if (data == null)
              Text(
                'در حال محاسبه شمارش معکوس…',
                style: theme.textTheme.bodySmall?.copyWith(
                  color: scheme.onSurface.withValues(alpha: 0.65),
                ),
              )
            else if (data.isDebtFree)
              Row(
                children: [
                  Icon(
                    Icons.celebration_rounded,
                    size: 18,
                    color: scheme.primary,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'تبریک! از قسط‌ها آزاد شدی. هیچ قسط پرداخت‌نشده‌ای برای طرح‌های فعال باقی نمانده است.',
                      style: theme.textTheme.bodySmall?.copyWith(height: 1.6),
                    ),
                  ),
                ],
              )
            else
              Row(
                children: [
                  Expanded(
                    child: _StatBox(
                      label: 'روز آزادی',
                      value: data.debtFreeJalali ?? '—',
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _StatBox(
                      label: 'باقی‌مانده',
                      value: '${toPersianDigits(data.daysRemaining)} روز',
                    ),
                  ),
                ],
              ),
            if (nextRelief != null) ...[
              const SizedBox(height: 12),
              Container(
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
                            'نقطه تنفس بعدی',
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: scheme.onSurface.withValues(alpha: 0.65),
                            ),
                          ),
                        ),
                        Text(
                          nextRelief.label,
                          style: theme.textTheme.labelSmall?.copyWith(
                            fontWeight: FontWeight.w700,
                            color: scheme.primary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '+ ${formatToman(nextRelief.freedAmount, blurred: quickBlur)} در ماه',
                      style: theme.textTheme.bodySmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (nextRelief.finishedPlanTitles.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        nextRelief.finishedPlanTitles.join('، '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.labelSmall?.copyWith(
                          color: scheme.onSurface.withValues(alpha: 0.65),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _StatBox extends StatelessWidget {
  const _StatBox({required this.label, required this.value});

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

class _UpcomingInstallmentCard extends StatelessWidget {
  const _UpcomingInstallmentCard({
    required this.installment,
    required this.plan,
    required this.planRemainingAmount,
    required this.quickBlur,
    required this.todayIso,
    required this.canEdit,
    required this.onMarkPaid,
    required this.onOpenPlan,
  });

  final Installment installment;
  final Plan? plan;
  final int planRemainingAmount;
  final bool quickBlur;
  final String todayIso;
  final bool canEdit;
  final VoidCallback onMarkPaid;
  final VoidCallback onOpenPlan;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final overdue = installment.dueDate.compareTo(todayIso) < 0;
    final dueLabel = isValidIsoDate(installment.dueDate)
        ? formatJalaliDate(installment.dueDate)
        : installment.dueDate;

    return Card(
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: overdue
            ? BorderSide(
                color: scheme.error.withValues(alpha: 0.55),
                width: 1.2,
              )
            : BorderSide.none,
      ),
      color: overdue ? scheme.errorContainer.withValues(alpha: 0.22) : null,
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onOpenPlan,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 12, 14, 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Checkbox(
                value: false,
                onChanged: canEdit ? (_) => onMarkPaid() : null,
                semanticLabel: 'ثبت پرداخت قسط ${installment.planTitle}',
                visualDensity: VisualDensity.compact,
              ),
              const SizedBox(width: 4),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            installment.planTitle,
                            style: theme.textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        if (overdue)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 9,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: scheme.error.withValues(alpha: 0.16),
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              'عقب‌افتاده',
                              style: theme.textTheme.labelSmall?.copyWith(
                                color: scheme.error,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Icon(
                          overdue
                              ? Icons.warning_amber_rounded
                              : Icons.event_rounded,
                          size: 15,
                          color: overdue
                              ? scheme.error
                              : scheme.onSurface.withValues(alpha: 0.55),
                        ),
                        const SizedBox(width: 5),
                        Text(
                          dueLabel,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: overdue
                                ? scheme.error
                                : scheme.onSurface.withValues(alpha: 0.7),
                            fontWeight: overdue
                                ? FontWeight.w600
                                : FontWeight.w400,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      formatToman(installment.amount, blurred: quickBlur),
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: overdue ? scheme.error : scheme.primary,
                      ),
                    ),
                    if (installment.hasReceipt ||
                        installment.receiptNote.trim().isNotEmpty) ...[
                      const SizedBox(height: 6),
                      ReceiptIndicator(installment: installment),
                    ],
                    if (plan != null && plan!.isShared) ...[
                      const SizedBox(height: 8),
                      SharedPlanBanner(
                        plan: plan!,
                        remainingAmount: planRemainingAmount,
                        quickBlur: quickBlur,
                      ),
                    ],
                    if (!canEdit) ...[
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          Icon(
                            Icons.lock_outline_rounded,
                            size: 13,
                            color: scheme.onSurface.withValues(alpha: 0.5),
                          ),
                          const SizedBox(width: 4),
                          Text(
                            'فقط مشاهده',
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: scheme.onSurface.withValues(alpha: 0.55),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
