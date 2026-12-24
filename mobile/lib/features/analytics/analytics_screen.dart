import 'package:material_ui/material_ui.dart';

class AnalyticsScreen extends StatelessWidget {
  const AnalyticsScreen({super.key});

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
            Icon(Icons.insights_outlined, size: 56, color: scheme.primary),
            const SizedBox(height: 12),
            Text(
              'تحلیل و شبیه‌ساز',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              'نمودار بار مالی ۱۲ ماهه، آزادی از بدهی و شبیه‌ساز طرح جدید در مرحله M3 اضافه می‌شود.',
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
