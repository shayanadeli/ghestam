import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/theme/palettes.dart';
import '../../core/theme/theme_controller.dart';
import '../auth/auth_controller.dart';

class SettingsScreen extends StatelessWidget {
  const SettingsScreen({super.key});

  Future<void> _confirmLogout(BuildContext context) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: const Text('خروج از حساب'),
          content: const Text(
            'آیا از حساب کاربری خارج می‌شوید؟ اطلاعات محلی پاک شده و برای ورود دوباره به لینک دائمی نیاز دارید.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('انصراف'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: const Text('خروج'),
            ),
          ],
        );
      },
    );
    if (confirmed == true && context.mounted) {
      await context.read<AuthController>().logout();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final themeController = context.watch<ThemeController>();
    final auth = context.watch<AuthController>();
    final user = auth.user;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 24,
                  backgroundColor: scheme.primary.withValues(alpha: 0.16),
                  child: Icon(Icons.person_rounded, color: scheme.primary),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        (user?.name.isNotEmpty ?? false)
                            ? user!.name
                            : 'کاربر قسطم',
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      if (user != null) ...[
                        const SizedBox(height: 2),
                        Text(
                          'حساب کاربری متصل به تلگرام',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.onSurface.withValues(alpha: 0.65),
                          ),
                        ),
                      ],
                    ],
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
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'پوسته',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final palette in themeList)
                      ChoiceChip(
                        selected: themeController.paletteId == palette.id,
                        onSelected: (_) => themeController.setPalette(palette.id),
                        avatar: CircleAvatar(
                          backgroundColor: palette.swatch,
                          radius: 8,
                        ),
                        label: Text(palette.label),
                      ),
                  ],
                ),
                const SizedBox(height: 18),
                Text(
                  'حالت نمایش',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 10),
                SegmentedButton<AppColorMode>(
                  segments: [
                    for (final mode in AppColorMode.values)
                      ButtonSegment<AppColorMode>(
                        value: mode,
                        label: Text(mode.labelFa),
                      ),
                  ],
                  selected: {themeController.colorMode},
                  showSelectedIcon: false,
                  onSelectionChanged: (selection) {
                    if (selection.isNotEmpty) {
                      themeController.setColorMode(selection.first);
                    }
                  },
                ),
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('مخفی‌سازی سریع مبالغ'),
                  subtitle: const Text('نمایش همه مبالغ به صورت •••,••• تومان'),
                  value: themeController.quickBlur,
                  onChanged: (_) => themeController.toggleQuickBlur(),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          child: ListTile(
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
            ),
            leading: Icon(Icons.logout_rounded, color: scheme.error),
            title: Text(
              'خروج از حساب کاربری',
              style: TextStyle(
                color: scheme.error,
                fontWeight: FontWeight.w700,
              ),
            ),
            subtitle: const Text('لغو نشست فعلی و پاک‌سازی اطلاعات محلی'),
            onTap: auth.busy ? null : () => _confirmLogout(context),
          ),
        ),
        const SizedBox(height: 12),
        Text(
          'نسخه ۱.۰.۰ — مرحله M1',
          textAlign: TextAlign.center,
          style: theme.textTheme.bodySmall?.copyWith(
            color: scheme.onSurface.withValues(alpha: 0.5),
          ),
        ),
      ],
    );
  }
}
