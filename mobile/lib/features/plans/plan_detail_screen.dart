import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/constants/plan_providers.dart';
import '../../core/format/input_parsers.dart';
import '../../core/format/jalali_format.dart';
import '../../core/format/persian.dart';
import '../../core/theme/theme_controller.dart';
import '../../data/models/installment.dart';
import '../../data/models/plan.dart';
import 'plan_feedback.dart';
import 'plan_form_sheet.dart';
import 'plan_permissions.dart';
import 'plan_shared_widgets.dart';
import 'plan_shares_sheet.dart';
import 'plans_controller.dart';

class PlanDetailScreen extends StatelessWidget {
  const PlanDetailScreen({super.key, required this.planId});

  final int planId;

  Future<void> _copyPaymentInfo(BuildContext context, String value) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!context.mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(
      const SnackBar(content: Text('اطلاعات پرداخت کپی شد.')),
    );
  }

  Future<void> _confirmArchive(BuildContext context, Plan plan) async {
    final nextArchived = !plan.archived;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(nextArchived ? 'بایگانی طرح' : 'خروج از بایگانی'),
        content: Text(
          nextArchived
              ? 'طرح «${plan.title}» به بایگانی منتقل شود؟ می‌توانید بعداً از فیلتر بایگانی آن را برگردانید.'
              : 'طرح «${plan.title}» به فهرست طرح‌های فعال برگردد؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('انصراف'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(nextArchived ? 'بایگانی' : 'خروج از بایگانی'),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    final controller = context.read<PlansController>();
    final result = await controller.archivePlan(plan.id, nextArchived);
    if (!context.mounted) return;
    showPlansResultSnackBar(
      context,
      result,
      successMessage: nextArchived
          ? 'طرح به بایگانی منتقل شد.'
          : 'طرح به حالت فعال برگشت.',
    );
  }

  Future<void> _confirmDelete(BuildContext context, Plan plan) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('حذف طرح'),
        content: Text(
          'طرح «${plan.title}» و همه اقساط و اشتراک‌های آن برای همیشه حذف می‌شود. این کار قابل بازگشت نیست.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('انصراف'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(dialogContext).colorScheme.error,
              foregroundColor: Theme.of(dialogContext).colorScheme.onError,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('حذف طرح'),
          ),
        ],
      ),
    );
    if (confirmed != true || !context.mounted) return;
    final controller = context.read<PlansController>();
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    final result = await controller.deletePlan(plan.id);
    if (!context.mounted) return;
    if (result.ok) {
      navigator.pop();
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(const SnackBar(content: Text('طرح حذف شد.')));
    } else {
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        SnackBar(content: Text(result.errorMessage ?? 'حذف طرح ناموفق بود.')),
      );
    }
  }

  Future<void> _togglePaid(
    BuildContext context,
    int installmentId,
    bool paid,
  ) async {
    final controller = context.read<PlansController>();
    final result = await controller.togglePaid(installmentId, paid);
    if (!context.mounted) return;
    if (result.ok) {
      await HapticFeedback.lightImpact();
    }
    if (!context.mounted) return;
    showPlansResultSnackBar(
      context,
      result,
      successMessage: paid
          ? 'قسط به‌عنوان پرداخت‌شده ثبت شد.'
          : 'پرداخت قسط لغو شد.',
    );
  }

  Future<void> _openInstallmentEditor(
    BuildContext context,
    Installment installment,
  ) async {
    final result = await showModalBottomSheet<PlansActionResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Theme.of(context).colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _InstallmentEditSheet(installment: installment),
    );
    if (result != null && context.mounted) {
      showPlansResultSnackBar(
        context,
        result,
        successMessage: 'قسط ویرایش شد.',
      );
    }
  }

  Future<void> _openReceiptNoteEditor(
    BuildContext context,
    Installment installment,
  ) async {
    final controller = context.read<PlansController>();
    if (controller.offline) {
      final messenger = ScaffoldMessenger.of(context);
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        const SnackBar(content: Text(PlansController.offlineMutationMessage)),
      );
      return;
    }
    final result = await showModalBottomSheet<PlansActionResult>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Theme.of(context).colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _ReceiptNoteSheet(installment: installment),
    );
    if (result != null && context.mounted) {
      showPlansResultSnackBar(
        context,
        result,
        successMessage: 'یادداشت رسید ذخیره شد',
      );
    }
  }

  Future<void> _openSharesSheet(BuildContext context, Plan plan) async {
    final controller = context.read<PlansController>();
    if (controller.offline) {
      final messenger = ScaffoldMessenger.of(context);
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(
        const SnackBar(content: Text(PlansController.offlineMutationMessage)),
      );
      return;
    }
    await showPlanSharesSheet(context, plan);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final controller = context.watch<PlansController>();
    final plan = controller.planById(planId);

    if (plan == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('جزئیات طرح')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text(
              'این طرح پیدا نشد یا حذف شده است.',
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium,
            ),
          ),
        ),
      );
    }

    final quickBlur =
        context.select<ThemeController, bool>((c) => c.quickBlur);
    final installments = controller.installmentsForPlan(plan.id);
    final canEdit = controller.canEditPlan(plan);
    final isOwner = plan.isOwner;
    final totalCount = controller.totalCountForPlan(plan);
    final paidCount = controller.paidCountForPlan(plan);
    final remaining = controller.remainingAmountForPlan(plan);
    final progress =
        totalCount > 0 ? (paidCount / totalCount).clamp(0, 1).toDouble() : 0.0;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          plan.title,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        actions: [
          if (canEdit)
            IconButton(
              tooltip: 'ویرایش طرح',
              icon: const Icon(Icons.edit_outlined),
              onPressed: () => showPlanFormSheet(context, plan: plan),
            ),
          if (canEdit)
            IconButton(
              tooltip: plan.archived ? 'خروج از بایگانی' : 'بایگانی طرح',
              icon: Icon(
                plan.archived
                    ? Icons.unarchive_outlined
                    : Icons.archive_outlined,
              ),
              onPressed: () => _confirmArchive(context, plan),
            ),
          if (canEdit && isOwner)
            IconButton(
              tooltip: 'حذف طرح',
              icon: Icon(Icons.delete_outline_rounded, color: scheme.error),
              onPressed: () => _confirmDelete(context, plan),
            ),
          const SizedBox(width: 4),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: controller.refresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(18),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        _SmallBadge(
                          label: plan.planType.labelFa,
                          color: scheme.primary,
                        ),
                        if (plan.archived)
                          _SmallBadge(
                            label: 'بایگانی‌شده',
                            color: scheme.outline,
                          ),
                      ],
                    ),
                    if (plan.isShared) ...[
                      const SizedBox(height: 12),
                      SharedPlanBanner(
                        plan: plan,
                        remainingAmount: remaining,
                        quickBlur: quickBlur,
                      ),
                    ],
                    if (PlanPermissions.canManageShares(plan.accessRole)) ...[
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: () => _openSharesSheet(context, plan),
                        icon: const Icon(Icons.share_outlined, size: 18),
                        label: const Text('اشتراک‌گذاری'),
                      ),
                    ] else if (PlanPermissions.canViewShares(
                      plan.accessRole,
                    )) ...[
                      const SizedBox(height: 12),
                      OutlinedButton.icon(
                        onPressed: () => _openSharesSheet(context, plan),
                        icon: const Icon(Icons.people_outline_rounded, size: 18),
                        label: const Text('اعضای طرح'),
                      ),
                    ],
                    const SizedBox(height: 14),
                    _InfoRow(
                      label: 'ارائه‌دهنده / وام‌دهنده',
                      value: providerLabelFa(plan.provider),
                    ),
                    if (plan.sayadiId.isNotEmpty)
                      _InfoRow(
                        label: 'شناسه صیادی',
                        value: plan.sayadiId,
                        ltr: true,
                      ),
                    if (plan.recipientName.isNotEmpty)
                      _InfoRow(
                        label: 'نام دریافت‌کننده / در وجه',
                        value: plan.recipientName,
                      ),
                    _InfoRow(
                      label: 'اقساط پرداخت‌شده',
                      value:
                          '${toPersianDigits(paidCount)} از ${toPersianDigits(totalCount)}',
                    ),
                    const SizedBox(height: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: LinearProgressIndicator(
                        value: progress,
                        minHeight: 8,
                        backgroundColor:
                            scheme.surfaceContainerHighest.withValues(alpha: 0.7),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'باقی‌مانده',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: scheme.onSurface.withValues(alpha: 0.65),
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                formatToman(remaining, blurred: quickBlur),
                                style: theme.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                  color: scheme.primary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              'مبلغ هر قسط',
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: scheme.onSurface.withValues(alpha: 0.65),
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              formatToman(
                                plan.defaultAmount,
                                blurred: quickBlur,
                              ),
                              style: theme.textTheme.titleSmall?.copyWith(
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                    if (plan.note.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      _InfoRow(label: 'یادداشت', value: plan.note),
                    ],
                    if (plan.paymentInfo.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      Text(
                        'اطلاعات پرداخت (برای کپی لمس کنید)',
                        style: theme.textTheme.labelLarge?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      const SizedBox(height: 6),
                      InkWell(
                        borderRadius: BorderRadius.circular(12),
                        onTap: () =>
                            _copyPaymentInfo(context, plan.paymentInfo),
                        child: Container(
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: scheme.surfaceContainerHighest
                                .withValues(alpha: 0.55),
                            borderRadius: BorderRadius.circular(12),
                          ),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Text(
                                  plan.paymentInfo,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    height: 1.7,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Icon(
                                Icons.copy_rounded,
                                size: 18,
                                color: scheme.primary,
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 18),
            Row(
              children: [
                Expanded(
                  child: Text(
                    'اقساط',
                    style: theme.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Text(
                  '${toPersianDigits(installments.length)} قسط',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            if (installments.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Text(
                    'قسطی برای این طرح ثبت نشده است.',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: scheme.onSurface.withValues(alpha: 0.7),
                    ),
                  ),
                ),
              )
            else
              for (final installment in installments) ...[
                _InstallmentCard(
                  installment: installment,
                  canEdit: controller.canEditInstallment(installment),
                  canEditReceipt:
                      PlanPermissions.canEditReceiptNote(plan.accessRole),
                  quickBlur: quickBlur,
                  todayIso: tehranTodayIso(),
                  onTogglePaid: (paid) =>
                      _togglePaid(context, installment.id, paid),
                  onEdit: () =>
                      _openInstallmentEditor(context, installment),
                  onEditReceipt: () =>
                      _openReceiptNoteEditor(context, installment),
                ),
                const SizedBox(height: 10),
              ],
            const SizedBox(height: 20),
          ],
        ),
      ),
    );
  }
}

class _InstallmentCard extends StatelessWidget {
  const _InstallmentCard({
    required this.installment,
    required this.canEdit,
    required this.canEditReceipt,
    required this.quickBlur,
    required this.todayIso,
    required this.onTogglePaid,
    required this.onEdit,
    required this.onEditReceipt,
  });

  final Installment installment;
  final bool canEdit;
  final bool canEditReceipt;
  final bool quickBlur;
  final String todayIso;
  final ValueChanged<bool> onTogglePaid;
  final VoidCallback onEdit;
  final VoidCallback onEditReceipt;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final paid = installment.isPaid;
    final overdue = !paid && installment.dueDate.compareTo(todayIso) < 0;
    final dueLabel = isValidIsoDate(installment.dueDate)
        ? formatJalaliDate(installment.dueDate)
        : installment.dueDate;

    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: canEdit ? onEdit : null,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(8, 12, 14, 12),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Checkbox(
                value: paid,
                onChanged: canEdit
                    ? (value) => onTogglePaid(value ?? false)
                    : null,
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
                            dueLabel,
                            style: theme.textTheme.titleSmall?.copyWith(
                              fontWeight: FontWeight.w600,
                              decoration:
                                  paid ? TextDecoration.lineThrough : null,
                            ),
                          ),
                        ),
                        if (overdue)
                          _SmallBadge(
                            label: 'عقب‌افتاده',
                            color: scheme.error,
                          )
                        else if (paid)
                          _SmallBadge(
                            label: 'پرداخت‌شده',
                            color: scheme.primary,
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      installment.dueDate,
                      textDirection: TextDirection.ltr,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.55),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      formatToman(installment.amount, blurred: quickBlur),
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        color: paid
                            ? scheme.onSurface.withValues(alpha: 0.6)
                            : scheme.onSurface,
                      ),
                    ),
                    if (installment.hasReceipt ||
                        installment.receiptNote.trim().isNotEmpty) ...[
                      const SizedBox(height: 6),
                      ReceiptIndicator(installment: installment),
                    ],
                    if (canEditReceipt) ...[
                      const SizedBox(height: 4),
                      Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: TextButton.icon(
                          style: TextButton.styleFrom(
                            visualDensity: VisualDensity.compact,
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                          ),
                          onPressed: onEditReceipt,
                          icon: const Icon(Icons.notes_rounded, size: 16),
                          label: const Text('ثبت / ویرایش کد پیگیری رسید'),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (canEdit)
                IconButton(
                  tooltip: 'ویرایش قسط',
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(Icons.edit_outlined, size: 20),
                  onPressed: onEdit,
                )
              else
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Tooltip(
                    message: 'فقط خواندنی',
                    child: Icon(
                      Icons.lock_outline_rounded,
                      size: 18,
                      color: scheme.onSurface.withValues(alpha: 0.4),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _InstallmentEditSheet extends StatefulWidget {
  const _InstallmentEditSheet({required this.installment});

  final Installment installment;

  @override
  State<_InstallmentEditSheet> createState() => _InstallmentEditSheetState();
}

class _InstallmentEditSheetState extends State<_InstallmentEditSheet> {
  late final TextEditingController _amountController;
  late final TextEditingController _dueDateController;
  late bool _paid;
  String? _errorText;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _amountController = TextEditingController(
      text: toPersianDigits(widget.installment.amount),
    );
    _dueDateController = TextEditingController(
      text: widget.installment.dueDate,
    );
    _paid = widget.installment.isPaid;
  }

  @override
  void dispose() {
    _amountController.dispose();
    _dueDateController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_saving) return;
    final amount = parsePositiveIntInput(_amountController.text);
    if (amount == null) {
      setState(
        () => _errorText =
            'مبلغ قسط را به تومان و به‌صورت عدد صحیح مثبت وارد کنید.',
      );
      return;
    }
    final dueDate = normalizeIsoDateInput(_dueDateController.text);
    if (dueDate == null) {
      setState(
        () => _errorText =
            'تاریخ سررسید باید به شکل YYYY-MM-DD و یک تاریخ معتبر باشد.',
      );
      return;
    }
    setState(() {
      _saving = true;
      _errorText = null;
    });
    final controller = context.read<PlansController>();
    final result = await controller.updateInstallment(
      widget.installment.id,
      amount: amount,
      dueDate: dueDate,
      paid: _paid,
    );
    if (!mounted) return;
    if (result.ok) {
      Navigator.of(context).pop(result);
    } else {
      setState(() {
        _saving = false;
        _errorText = result.errorMessage ?? 'ویرایش قسط ناموفق بود.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final previewDate = normalizeIsoDateInput(_dueDateController.text);

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.88,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 10),
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: scheme.onSurface.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(4),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'ویرایش قسط',
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'بستن',
                    onPressed: _saving
                        ? null
                        : () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: scheme.outlineVariant.withValues(alpha: 0.4)),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      widget.installment.planTitle,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.7),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _amountController,
                      enabled: !_saving,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(
                        labelText: 'مبلغ قسط (تومان)',
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _dueDateController,
                      enabled: !_saving,
                      textDirection: TextDirection.ltr,
                      textAlign: TextAlign.left,
                      keyboardType: TextInputType.datetime,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        labelText: 'تاریخ سررسید (YYYY-MM-DD)',
                        helperText: previewDate == null
                            ? 'تاریخ میلادی معتبر وارد کنید.'
                            : formatJalaliDate(previewDate),
                      ),
                    ),
                    const SizedBox(height: 8),
                    SwitchListTile(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('پرداخت‌شده'),
                      subtitle: Text(
                        _paid
                            ? 'این قسط به‌عنوان پرداخت‌شده ثبت می‌شود.'
                            : 'این قسط پرداخت‌نشده باقی می‌ماند.',
                      ),
                      value: _paid,
                      onChanged: _saving
                          ? null
                          : (value) => setState(() => _paid = value),
                    ),
                    if (_errorText != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: scheme.errorContainer.withValues(alpha: 0.7),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          _errorText!,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.onErrorContainer,
                            height: 1.6,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _saving ? null : _save,
                      child: _saving
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(strokeWidth: 2.4),
                            )
                          : const Text('ذخیره قسط'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ReceiptNoteSheet extends StatefulWidget {
  const _ReceiptNoteSheet({required this.installment});

  final Installment installment;

  @override
  State<_ReceiptNoteSheet> createState() => _ReceiptNoteSheetState();
}

class _ReceiptNoteSheetState extends State<_ReceiptNoteSheet> {
  late final TextEditingController _noteController;
  String? _errorText;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _noteController = TextEditingController(text: widget.installment.receiptNote);
  }

  @override
  void dispose() {
    _noteController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_saving) return;
    final normalized = normalizeReceiptNoteInput(_noteController.text);
    if (normalized == null) {
      setState(() => _errorText = receiptNoteTooLongMessage);
      return;
    }
    setState(() {
      _saving = true;
      _errorText = null;
    });
    final controller = context.read<PlansController>();
    final result = await controller.updateReceiptNote(
      widget.installment.id,
      normalized,
    );
    if (!mounted) return;
    if (result.ok) {
      Navigator.of(context).pop(result);
    } else {
      setState(() {
        _saving = false;
        _errorText = result.errorMessage ?? 'ذخیره یادداشت رسید ناموفق بود.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.88,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 10),
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: scheme.onSurface.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(4),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'ثبت / ویرایش کد پیگیری رسید',
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'بستن',
                    onPressed: _saving
                        ? null
                        : () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: scheme.outlineVariant.withValues(alpha: 0.4)),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      widget.installment.planTitle,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.7),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _noteController,
                      enabled: !_saving,
                      maxLength: receiptNoteMaxLength,
                      maxLines: 3,
                      decoration: const InputDecoration(
                        labelText: 'کد پیگیری / یادداشت رسید',
                        hintText: 'مثلاً کد پیگیری تراکنش یا شماره فیش',
                        helperText:
                            'خالی گذاشتن این فیلد، یادداشت رسید را پاک می‌کند.',
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'برای نمایش نشان «📎 رسید تلگرام» باید عکس رسید را از طریق ربات تلگرام ارسال کنید.',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.65),
                        height: 1.6,
                      ),
                    ),
                    if (_errorText != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: scheme.errorContainer.withValues(alpha: 0.7),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          _errorText!,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.onErrorContainer,
                            height: 1.6,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _saving ? null : _save,
                      child: _saving
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(strokeWidth: 2.4),
                            )
                          : const Text('ذخیره یادداشت رسید'),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _SmallBadge extends StatelessWidget {
  const _SmallBadge({required this.label, required this.color});

  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: theme.textTheme.labelSmall?.copyWith(
          color: color,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.label,
    required this.value,
    this.ltr = false,
  });

  final String label;
  final String value;
  final bool ltr;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 140,
            child: Text(
              label,
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.65),
                height: 1.6,
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              value,
              textDirection: ltr ? TextDirection.ltr : null,
              textAlign: ltr ? TextAlign.left : TextAlign.start,
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
                height: 1.6,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
