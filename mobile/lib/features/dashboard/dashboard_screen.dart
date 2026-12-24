import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/format/persian.dart';
import '../../core/theme/theme_controller.dart';
import '../auth/auth_controller.dart';

/// M1 placeholder: Quick Blur preview and greeting. Full dashboard arrives in M2.
class DashboardScreen extends StatelessWidget {
  const DashboardScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final user = context.select<AuthController, String?>((c) => c.user?.name);
    final quickBlur =
        context.select<ThemeController, bool>((c) => c.quickBlur);

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  user == null || user.isEmpty
                      ? 'سلام!'
                      : 'سلام، $user 👋',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  'مجموع یک قسط نمونه',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  formatToman(2500000, blurred: quickBlur),
                  style: theme.textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                    color: scheme.primary,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  'برای آزمایش «مخفی‌سازی سریع»، دکمه چشم در نوار بالا را بزنید.',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                    height: 1.6,
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Row(
              children: [
                Icon(Icons.construction_rounded, color: scheme.primary),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'داشبورد کامل (اقساط نزدیک و عقب‌افتاده) در مرحله M2 اضافه می‌شود.',
                    style: theme.textTheme.bodyMedium?.copyWith(height: 1.6),
                  ),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
