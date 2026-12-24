import 'package:material_ui/material_ui.dart';

import '../../core/format/persian.dart';
import '../../data/models/installment.dart';
import '../../data/models/plan.dart';
import 'plan_permissions.dart';

/// Banner shown on accepted shared plans: role chip, owner name, percentage
/// share and the proportional Toman share (masked when Quick Blur is active).
class SharedPlanBanner extends StatelessWidget {
  const SharedPlanBanner({
    super.key,
    required this.plan,
    required this.remainingAmount,
    required this.quickBlur,
    this.shareAmountLabel = 'سهم شما از مانده',
  });

  final Plan plan;
  final int remainingAmount;
  final bool quickBlur;
  final String shareAmountLabel;

  @override
  Widget build(BuildContext context) {
    if (!plan.isShared) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final rawOwner = plan.ownerName?.trim() ?? '';
    final owner = rawOwner.isEmpty ? shareOwnerFallback : rawOwner;
    final ratio = clampShareRatio(plan.shareRatio);
    final shareAmount = proportionalShareAmount(remainingAmount, ratio);

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.tertiary.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.tertiary.withValues(alpha: 0.24)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 9,
                  vertical: 3,
                ),
                decoration: BoxDecoration(
                  color: scheme.tertiary.withValues(alpha: 0.18),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  plan.accessRole.labelFa,
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: scheme.tertiary,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'طرح مشترک از طرف $owner',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.8),
                    fontWeight: FontWeight.w600,
                    height: 1.5,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 12,
            runSpacing: 4,
            children: [
              Text(
                'سهم شما: ${formatSharePercent(ratio)}',
                style: theme.textTheme.bodySmall?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
              Text(
                '$shareAmountLabel: ${formatToman(shareAmount, blurred: quickBlur)}',
                style: theme.textTheme.bodySmall?.copyWith(
                  fontWeight: FontWeight.w600,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Renders `📎 رسید تلگرام` when a Telegram receipt is attached and shows a
/// non-empty tracking note.
class ReceiptIndicator extends StatelessWidget {
  const ReceiptIndicator({super.key, required this.installment});

  final Installment installment;

  @override
  Widget build(BuildContext context) {
    final hasReceipt = installment.hasReceipt;
    final note = installment.receiptNote.trim();
    if (!hasReceipt && note.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;

    return Wrap(
      spacing: 8,
      runSpacing: 4,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        if (hasReceipt)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
            decoration: BoxDecoration(
              color: scheme.primary.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(999),
            ),
            child: Text(
              '📎 رسید تلگرام',
              style: theme.textTheme.labelSmall?.copyWith(
                color: scheme.primary,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        if (note.isNotEmpty)
          Text(
            'یادداشت رسید: $note',
            style: theme.textTheme.bodySmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.7),
              height: 1.6,
            ),
          ),
      ],
    );
  }
}
