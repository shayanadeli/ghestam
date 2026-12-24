import 'package:material_ui/material_ui.dart';

class PlansScreen extends StatelessWidget {
  const PlansScreen({super.key});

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
            Icon(
              Icons.account_balance_wallet_outlined,
              size: 56,
              color: scheme.primary,
            ),
            const SizedBox(height: 12),
            Text(
              'طرح‌ها و اقساط',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'لیست طرح‌ها، ساخت و ویرایش اقساط، چک صیادی و طرح‌های اشتراکی در مرحله M2 اضافه می‌شود.',
              textAlign: TextAlign.center,
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.7),
                height: 1.7,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
