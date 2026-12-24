import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/deep_links/deep_link_service.dart';
import '../../core/format/jalali_format.dart';
import '../../core/format/persian.dart';
import '../../core/theme/theme_controller.dart';
import '../../data/models/plan.dart';
import '../shares/share_accept_controller.dart';
import 'plan_detail_screen.dart';
import 'plan_form_sheet.dart';
import 'plan_shared_widgets.dart';
import 'plans_controller.dart';

class PlansScreen extends StatefulWidget {
  const PlansScreen({super.key});

  @override
  State<PlansScreen> createState() => _PlansScreenState();
}

class _PlansScreenState extends State<PlansScreen> {
  bool _showArchived = false;

  Future<void> _openCreateSheet() async {
    final controller = context.read<PlansController>();
    if (controller.offline) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          const SnackBar(content: Text(PlansController.offlineMutationMessage)),
        );
      return;
    }
    await showPlanFormSheet(context);
  }

  Future<void> _openAcceptInviteDialog() async {
    final token = await showDialog<String>(
      context: context,
      builder: (_) => const _AcceptInviteDialog(),
    );
    if (token == null || !mounted) return;
    context.read<ShareAcceptController>().submitToken(token);
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<PlansController>();
    final quickBlur =
        context.select<ThemeController, bool>((c) => c.quickBlur);
    final visiblePlans = controller.plans
        .where((plan) => _showArchived ? plan.archived : !plan.archived)
        .toList(growable: false);

    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _openCreateSheet,
        icon: const Icon(Icons.add_rounded),
        label: const Text('طرح جدید'),
      ),
      body: RefreshIndicator(
        onRefresh: controller.refresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 96),
          children: [
            Center(
              child: SegmentedButton<bool>(
                segments: const [
                  ButtonSegment<bool>(
                    value: false,
                    label: Text('فعال'),
                    icon: Icon(Icons.playlist_play_rounded),
                  ),
                  ButtonSegment<bool>(
                    value: true,
                    label: Text('بایگانی'),
                    icon: Icon(Icons.archive_outlined),
                  ),
                ],
                selected: {_showArchived},
                showSelectedIcon: false,
                onSelectionChanged: (selection) {
                  if (selection.isNotEmpty) {
                    setState(() => _showArchived = selection.first);
                  }
                },
              ),
            ),
            const SizedBox(height: 10),
            Center(
              child: OutlinedButton.icon(
                onPressed: _openAcceptInviteDialog,
                icon: const Icon(Icons.link_rounded, size: 18),
                label: const Text('پذیرش لینک دعوت'),
              ),
            ),
            const SizedBox(height: 14),
            if (controller.loading && controller.plans.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 48),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (controller.errorMessage != null &&
                controller.plans.isEmpty)
              _MessageCard(
                icon: Icons.cloud_off_rounded,
                title: 'دریافت طرح‌ها ناموفق بود',
                body: controller.errorMessage!,
                actionLabel: 'تلاش دوباره',
                onAction: controller.refresh,
              )
            else if (visiblePlans.isEmpty)
              _MessageCard(
                icon: _showArchived
                    ? Icons.inventory_2_outlined
                    : Icons.account_balance_wallet_outlined,
                title: _showArchived
                    ? 'طرح بایگانی‌شده‌ای ندارید'
                    : 'هنوز طرحی ثبت نکرده‌اید',
                body: _showArchived
                    ? 'طرح‌هایی که بایگانی می‌کنید در این بخش نمایش داده می‌شوند.'
                    : 'با دکمه «طرح جدید» اولین طرح اقساطی، چک صیادی یا تک‌مرحله‌ای خود را اضافه کنید.',
              )
            else
              for (final plan in visiblePlans) ...[
                _PlanCard(
                  plan: plan,
                  controller: controller,
                  quickBlur: quickBlur,
                  onTap: () {
                    Navigator.of(context).push(
                      MaterialPageRoute<void>(
                        builder: (_) => PlanDetailScreen(planId: plan.id),
                      ),
                    );
                  },
                ),
                const SizedBox(height: 12),
              ],
          ],
        ),
      ),
    );
  }
}

class _AcceptInviteDialog extends StatefulWidget {
  const _AcceptInviteDialog();

  @override
  State<_AcceptInviteDialog> createState() => _AcceptInviteDialogState();
}

class _AcceptInviteDialogState extends State<_AcceptInviteDialog> {
  final TextEditingController _textController = TextEditingController();
  String? _localError;

  @override
  void dispose() {
    _textController.dispose();
    super.dispose();
  }

  void _submit() {
    final parsed = DeepLinkService.extractShareTokenFromText(
      _textController.text,
    );
    if (parsed == null) {
      setState(() => _localError = 'لینک دعوت نامعتبر است.');
      return;
    }
    Navigator.of(context).pop(parsed);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AlertDialog(
      title: const Text('پذیرش لینک دعوت'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'لینک دعوت ارسال‌شده را اینجا بچسبانید تا به طرح مشترک اضافه شوید.',
            style: theme.textTheme.bodySmall?.copyWith(height: 1.6),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _textController,
            autofocus: true,
            textDirection: TextDirection.ltr,
            textAlign: TextAlign.left,
            onSubmitted: (_) => _submit(),
            decoration: InputDecoration(
              labelText: 'لینک دعوت',
              hintText:
                  'https://ghestam.wandering-queen-6be1.workers.dev/share/…',
              errorText: _localError,
            ),
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('انصراف'),
        ),
        FilledButton(
          onPressed: _submit,
          child: const Text('ادامه'),
        ),
      ],
    );
  }
}

class _PlanCard extends StatelessWidget {
  const _PlanCard({
    required this.plan,
    required this.controller,
    required this.quickBlur,
    required this.onTap,
  });

  final Plan plan;
  final PlansController controller;
  final bool quickBlur;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final totalCount = controller.totalCountForPlan(plan);
    final paidCount = controller.paidCountForPlan(plan);
    final progress =
        totalCount > 0 ? (paidCount / totalCount).clamp(0, 1).toDouble() : 0.0;
    final remaining = controller.remainingAmountForPlan(plan);
    final nextDue = controller.nextDueDateForPlan(plan);
    final nextDueLabel = nextDue == null
        ? 'تسویه شد'
        : (isValidIsoDate(nextDue) ? formatJalaliDate(nextDue) : nextDue);

    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      plan.title,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 10,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: scheme.primary.withValues(alpha: 0.14),
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      plan.planType.labelFa,
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: scheme.primary,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
              if (plan.isShared) ...[
                const SizedBox(height: 10),
                SharedPlanBanner(
                  plan: plan,
                  remainingAmount: remaining,
                  quickBlur: quickBlur,
                ),
              ],
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: LinearProgressIndicator(
                        value: progress,
                        minHeight: 7,
                        backgroundColor:
                            scheme.surfaceContainerHighest.withValues(
                          alpha: 0.8,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Text(
                    '${toPersianDigits(paidCount)} از ${toPersianDigits(totalCount)}',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: scheme.onSurface.withValues(alpha: 0.7),
                    ),
                  ),
                ],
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
                            color: scheme.onSurface.withValues(alpha: 0.6),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          formatToman(remaining, blurred: quickBlur),
                          style: theme.textTheme.titleSmall?.copyWith(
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
                        'سررسید بعدی',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: scheme.onSurface.withValues(alpha: 0.6),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        plan.archived ? 'بایگانی‌شده' : nextDueLabel,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MessageCard extends StatelessWidget {
  const _MessageCard({
    required this.icon,
    required this.title,
    required this.body,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String title;
  final String body;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          children: [
            Icon(icon, size: 48, color: scheme.primary),
            const SizedBox(height: 12),
            Text(
              title,
              textAlign: TextAlign.center,
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              body,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.7),
                height: 1.7,
              ),
            ),
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 14),
              FilledButton.tonal(
                onPressed: onAction,
                child: Text(actionLabel!),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
