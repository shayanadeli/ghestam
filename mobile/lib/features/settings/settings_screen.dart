import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/config.dart';
import '../../core/format/input_parsers.dart';
import '../../core/format/persian.dart';
import '../../core/lock/app_lock_controller.dart';
import '../../core/lock/pin_code.dart';
import '../../core/theme/palettes.dart';
import '../../core/theme/theme_controller.dart';
import '../../data/models/user.dart';
import '../auth/auth_controller.dart';
import '../legal/legal_sheet.dart';
import 'settings_controller.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _incomeController = TextEditingController();
  final TextEditingController _remindDaysController = TextEditingController();

  int _remindHour = 9;
  bool _revealIcs = false;
  bool _revealLogin = false;
  bool _seeded = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_seeded) return;
    final user = context.read<AuthController>().user;
    if (user == null) return;
    _seedFromUser(user);
    _seeded = true;
  }

  void _seedFromUser(User user) {
    _nameController.text = user.name;
    _incomeController.text = user.monthlyIncome == null
        ? ''
        : toPersianDigits(user.monthlyIncome);
    _remindDaysController.text = _formatRemindDays(user.remindDays);
    _remindHour = user.remindHour.clamp(0, 23);
  }

  String _formatRemindDays(List<int> days) =>
      days.map(toPersianDigits).join('، ');

  @override
  void dispose() {
    _nameController.dispose();
    _incomeController.dispose();
    _remindDaysController.dispose();
    super.dispose();
  }

  void _showMessage(String message) {
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _saveProfile() async {
    final name = _nameController.text.trim();
    if (name.isEmpty) {
      _showMessage('نام نمایشی نمی‌تواند خالی باشد.');
      return;
    }
    final rawIncome = _incomeController.text.trim();
    int? income;
    if (rawIncome.isNotEmpty) {
      income = parseNonNegativeIntInput(rawIncome);
      if (income == null) {
        _showMessage('درآمد ماهانه باید عددی صحیح و نامنفی باشد.');
        return;
      }
    }
    final controller = context.read<SettingsController>();
    final error = await controller.updateProfile(
      name: name,
      monthlyIncome: income,
    );
    if (!mounted) return;
    if (error != null) {
      _showMessage(error);
      return;
    }
    _nameController.text = name;
    _incomeController.text = income == null ? '' : toPersianDigits(income);
    _showMessage('مشخصات ذخیره شد.');
  }

  Future<void> _selectPalette(AppPaletteId id) async {
    final controller = context.read<SettingsController>();
    final error = await controller.updateTheme(id);
    if (!mounted) return;
    if (error != null) {
      _showMessage(error);
    } else {
      _showMessage('پوسته ذخیره شد.');
    }
  }

  Future<void> _selectColorMode(AppColorMode mode) async {
    final controller = context.read<SettingsController>();
    final error = await controller.updateColorMode(mode);
    if (!mounted) return;
    if (error != null) {
      _showMessage(error);
    } else {
      _showMessage('حالت نمایش ذخیره شد.');
    }
  }

  Future<void> _saveReminders() async {
    final days = parseRemindDaysInput(_remindDaysController.text);
    if (days == null) {
      _showMessage('روزهای یادآوری باید عددهایی بین ۰ تا ۳۰ باشند.');
      return;
    }
    final controller = context.read<SettingsController>();
    final error = await controller.updateReminders(
      remindDays: days,
      remindHour: _remindHour,
    );
    if (!mounted) return;
    if (error != null) {
      _showMessage(error);
      return;
    }
    _remindDaysController.text = _formatRemindDays(days);
    _showMessage('یادآوری‌ها ذخیره شد.');
  }

  Future<void> _toggleWeeklySummary(bool value) async {
    final controller = context.read<SettingsController>();
    final error = await controller.updateWeeklySummary(value);
    if (!mounted) return;
    if (error != null) _showMessage(error);
  }

  Future<void> _toggleOverdueReminder(bool value) async {
    final controller = context.read<SettingsController>();
    final error = await controller.updateOverdueReminder(value);
    if (!mounted) return;
    if (error != null) _showMessage(error);
  }

  Future<void> _copyLink(String url) async {
    if (url.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: url));
    _showMessage('لینک کپی شد.');
  }

  Future<void> _confirmRegenerate({required bool login}) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(login ? 'ساخت لینک ورود جدید' : 'ساخت لینک تقویم جدید'),
        content: Text(
          login
              ? 'با ساخت لینک ورود جدید، لینک دائمی قبلی بلافاصله از کار می‌افتد و برای ورود در دستگاه‌های دیگر باید از لینک جدید استفاده کنید. ادامه می‌دهید؟'
              : 'با ساخت لینک تقویم جدید، لینک قبلی فید ICS از کار می‌افتد و باید لینک جدید را در تقویم خود جایگزین کنید. ادامه می‌دهید؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('انصراف'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('ساخت لینک جدید'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    final controller = context.read<SettingsController>();
    final error = login
        ? await controller.regenerateLoginLink()
        : await controller.regenerateIcsLink();
    if (!mounted) return;
    if (error != null) {
      _showMessage(error);
    } else {
      _showMessage(
        login ? 'لینک ورود جدید ساخته شد.' : 'لینک تقویم جدید ساخته شد.',
      );
    }
  }

  Future<void> _openPinSheet({required bool hasPin}) async {
    final changed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Theme.of(context).colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => _PinSheet(hasPin: hasPin),
    );
    if (changed == true && mounted) {
      _showMessage(hasPin ? 'رمز برنامه تغییر کرد.' : 'رمز برنامه تنظیم شد.');
    }
  }

  Future<void> _openRemovePinSheet() async {
    final removed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Theme.of(context).colorScheme.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      ),
      builder: (_) => const _RemovePinSheet(),
    );
    if (removed == true && mounted) {
      _showMessage('رمز برنامه حذف شد.');
    }
  }

  Future<void> _toggleBiometric(bool value) async {
    final controller = context.read<AppLockController>();
    final error = await controller.setBiometricEnabled(value);
    if (!mounted) return;
    if (error != null) {
      _showMessage(error);
    } else {
      _showMessage(
        value
            ? 'قفل با اثر انگشت / قفل دستگاه فعال شد.'
            : 'قفل با اثر انگشت / قفل دستگاه غیرفعال شد.',
      );
    }
  }

  Future<void> _copySupportHandle() async {
    await Clipboard.setData(
      const ClipboardData(text: ApiConfig.supportTelegram),
    );
    _showMessage('شناسه پشتیبانی کپی شد.');
  }

  Future<void> _openDeleteDataInfo() async {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    await showDialog<void>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('درخواست حذف کامل داده‌ها'),
        content: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'برای حذف کامل اطلاعات خود این مراحل را انجام دهید:',
                style: theme.textTheme.bodySmall?.copyWith(height: 1.7),
              ),
              const SizedBox(height: 10),
              Text(
                '۱. در همین صفحه از حساب کاربری خارج شوید تا اطلاعات محلی و نشست فعلی روی دستگاه پاک شود.\n\n'
                '۲. شناسه پشتیبانی تلگرام را کپی کنید و از طریق ربات قسطم پیام دهید.\n\n'
                '۳. عبارت «حذف کامل داده‌ها» را همراه با نام نمایشی یا شناسه حساب خود ارسال کنید.',
                style: theme.textTheme.bodySmall?.copyWith(height: 1.8),
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'پشتیبانی تلگرام',
                            style: theme.textTheme.labelSmall?.copyWith(
                              color: scheme.onSurface.withValues(alpha: 0.65),
                            ),
                          ),
                          const SizedBox(height: 2),
                          const SelectableText(
                            ApiConfig.supportTelegram,
                            textDirection: TextDirection.ltr,
                            textAlign: TextAlign.left,
                            style: TextStyle(fontFamily: 'monospace'),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      tooltip: 'کپی شناسه پشتیبانی',
                      onPressed: _copySupportHandle,
                      icon: const Icon(Icons.copy_rounded, size: 18),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        actions: [
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(),
            child: const Text('بستن'),
          ),
        ],
      ),
    );
  }

  Future<void> _confirmLogout() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('خروج از حساب'),
        content: const Text(
          'آیا از حساب کاربری خارج می‌شوید؟ اطلاعات محلی و داده‌های ذخیره‌شده پاک شده و برای ورود دوباره به لینک دائمی نیاز دارید.',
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
      ),
    );
    if (confirmed == true && mounted) {
      await context.read<AuthController>().logout();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final themeController = context.watch<ThemeController>();
    final auth = context.watch<AuthController>();
    final settings = context.watch<SettingsController>();
    final appLock = context.watch<AppLockController>();
    final user = auth.user;
    final busy = settings.busy;
    final pinEnabled = user?.pinEnabled ?? false;
    final lockBusy = busy || appLock.pinMutationBusy;
    final origin = Uri.tryParse(ApiConfig.baseUrl)?.origin ?? ApiConfig.baseUrl;
    final icsToken = user?.icsToken ?? '';
    final loginToken = user?.loginToken ?? '';
    final icsUrl = icsToken.isEmpty ? '' : '$origin/ics/$icsToken';
    final loginUrl = loginToken.isEmpty ? '' : '$origin/u/$loginToken';

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 32),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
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
                const SizedBox(height: 18),
                Text(
                  'حساب و درآمد',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _nameController,
                  enabled: !busy,
                  textInputAction: TextInputAction.next,
                  decoration: const InputDecoration(labelText: 'نام نمایشی'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _incomeController,
                  enabled: !busy,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'درآمد ماهانه (تومان)',
                    hintText: 'مثلاً ۲۵٬۰۰۰٬۰۰۰',
                    helperText: 'خالی بگذارید تا درآمد ماهانه‌ای ثبت نشود.',
                  ),
                ),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: busy ? null : _saveProfile,
                  child: const Text('ذخیره مشخصات'),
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
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'پوسته و نمایش',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 12),
                Text(
                  'پوسته رنگی',
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final palette in themeList)
                      ChoiceChip(
                        selected: themeController.paletteId == palette.id,
                        onSelected: busy
                            ? null
                            : (_) => _selectPalette(palette.id),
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
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
                const SizedBox(height: 8),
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
                  onSelectionChanged: busy
                      ? null
                      : (selection) {
                          if (selection.isNotEmpty) {
                            _selectColorMode(selection.first);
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
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'یادآوری‌ها',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'زمان ارسال یادآوری اقساط در تلگرام',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                  ),
                ),
                const SizedBox(height: 14),
                TextField(
                  controller: _remindDaysController,
                  enabled: !busy,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'روزهای یادآوری',
                    hintText: '۳، ۱، ۰',
                    helperText: 'چند روز پیش از سررسید یادآوری شود؟ عددها را با ویرگول جدا کنید (۰ تا ۳۰).',
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<int>(
                  initialValue: _remindHour,
                  decoration: const InputDecoration(
                    labelText: 'ساعت یادآوری (به وقت تهران)',
                  ),
                  items: [
                    for (var hour = 0; hour < 24; hour++)
                      DropdownMenuItem<int>(
                        value: hour,
                        child: Text(toPersianDigits(hour)),
                      ),
                  ],
                  onChanged: busy
                      ? null
                      : (value) {
                          if (value != null) {
                            setState(() => _remindHour = value);
                          }
                        },
                ),
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: busy ? null : _saveReminders,
                  child: const Text('ذخیره یادآوری‌ها'),
                ),
                const SizedBox(height: 8),
                const Divider(),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('خلاصه هفتگی'),
                  subtitle: const Text(
                    'گزارش هفتگی اقساط و پرداخت‌ها در تلگرام',
                  ),
                  value: user?.weeklySummary ?? true,
                  onChanged: busy || user == null ? null : _toggleWeeklySummary,
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('یادآوری سررسید گذشته'),
                  subtitle: const Text(
                    'اگر قسطی پرداخت‌نشده از موعد گذشته باشد، یادآوری شود',
                  ),
                  value: user?.overdueReminder ?? true,
                  onChanged: busy || user == null
                      ? null
                      : _toggleOverdueReminder,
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
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'امنیت و قفل برنامه',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'با فعال‌سازی رمز یا قفل دستگاه، هنگام باز کردن برنامه و بازگشت از پس‌زمینه قفل نمایش داده می‌شود.',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                    height: 1.6,
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Icon(
                      pinEnabled ? Icons.lock_rounded : Icons.lock_open_rounded,
                      size: 20,
                      color: pinEnabled ? scheme.primary : scheme.outline,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        pinEnabled
                            ? 'رمز برنامه فعال است'
                            : 'رمز برنامه تنظیم نشده است',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    FilledButton.icon(
                      onPressed: lockBusy
                          ? null
                          : () => _openPinSheet(hasPin: pinEnabled),
                      icon: const Icon(Icons.password_rounded, size: 18),
                      label: Text(pinEnabled ? 'تغییر رمز' : 'تنظیم رمز'),
                    ),
                    if (pinEnabled)
                      OutlinedButton.icon(
                        onPressed: lockBusy ? null : _openRemovePinSheet,
                        icon: Icon(
                          Icons.lock_open_rounded,
                          size: 18,
                          color: scheme.error,
                        ),
                        label: Text(
                          'حذف رمز',
                          style: TextStyle(color: scheme.error),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                const Divider(),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('قفل با اثر انگشت / قفل دستگاه'),
                  subtitle: const Text(
                    'باز کردن قفل با اثر انگشت، چهره یا رمز/الگوی دستگاه',
                  ),
                  value: appLock.biometricEnabled,
                  onChanged: lockBusy ? null : _toggleBiometric,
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
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'لینک‌های اتصال',
                  style: theme.textTheme.titleSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  'فید تقویم و ورود دائمی؛ این لینک‌ها محرمانه هستند و به‌صورت پیش‌فرض پوشانده شده‌اند.',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.65),
                    height: 1.6,
                  ),
                ),
                const SizedBox(height: 14),
                _LinkSection(
                  title: 'لینک فید تقویم (ICS)',
                  description: 'این لینک را در تقویم گوگل یا اپلیکیشن تقویم خود اضافه کنید تا سررسیدها نمایش داده شوند.',
                  url: icsUrl,
                  maskedUrl: icsToken.isEmpty ? '' : '$origin/ics/${'•' * 12}',
                  revealed: _revealIcs,
                  enabled: !busy,
                  onToggleReveal: () =>
                      setState(() => _revealIcs = !_revealIcs),
                  onCopy: () => _copyLink(icsUrl),
                  onRegenerate: () => _confirmRegenerate(login: false),
                  regenerateLabel: 'ساخت لینک جدید',
                  emptyHint: 'لینک فید تقویم هنوز ساخته نشده است.',
                ),
                const Divider(height: 28),
                _LinkSection(
                  title: 'لینک ورود دائمی',
                  description: 'با باز کردن این لینک در مرورگر، بدون تلگرام هم وارد حساب خود می‌شوید.',
                  url: loginUrl,
                  maskedUrl: loginToken.isEmpty ? '' : '$origin/u/${'•' * 12}',
                  revealed: _revealLogin,
                  enabled: !busy,
                  onToggleReveal: () =>
                      setState(() => _revealLogin = !_revealLogin),
                  onCopy: () => _copyLink(loginUrl),
                  onRegenerate: () => _confirmRegenerate(login: true),
                  regenerateLabel: loginUrl.isEmpty
                      ? 'ساخت لینک ورود'
                      : 'ساخت لینک جدید',
                  emptyHint: 'لینک ورود دائمی هنوز ساخته نشده است. با دکمه زیر آن را بسازید یا یک بار از ربات تلگرام وارد شوید.',
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        Card(
          clipBehavior: Clip.antiAlias,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 18, 20, 6),
                child: Row(
                  children: [
                    Icon(Icons.info_outline_rounded, color: scheme.primary),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        'درباره قسطم، حریم خصوصی و پشتیبانی',
                        style: theme.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              ListTile(
                leading: Icon(
                  Icons.privacy_tip_outlined,
                  color: scheme.primary,
                ),
                title: const Text('حریم خصوصی'),
                subtitle: const Text(
                  'داده‌های ذخیره‌شده، عدم ردیابی و حذف داده‌ها',
                ),
                trailing: const Icon(Icons.chevron_left_rounded),
                onTap: () => showLegalSheet(
                  context,
                  initialSection: LegalSection.privacy,
                ),
              ),
              ListTile(
                leading: Icon(Icons.gavel_rounded, color: scheme.primary),
                title: const Text('قوانین و سلب مسئولیت مالی'),
                subtitle: const Text(
                  'عدم وابستگی رسمی به بانک مرکزی و سامانه صیاد',
                ),
                trailing: const Icon(Icons.chevron_left_rounded),
                onTap: () =>
                    showLegalSheet(context, initialSection: LegalSection.terms),
              ),
              ListTile(
                leading: Icon(Icons.delete_sweep_outlined, color: scheme.error),
                title: const Text('درخواست حذف کامل داده‌ها'),
                subtitle: Text(
                  'راهنمای گام‌به‌گام و پشتیبانی ${ApiConfig.supportTelegram}',
                ),
                trailing: const Icon(Icons.chevron_left_rounded),
                onTap: _openDeleteDataInfo,
              ),
              const Divider(height: 1),
              ListTile(
                leading: Icon(
                  Icons.smartphone_rounded,
                  color: scheme.onSurface.withValues(alpha: 0.65),
                ),
                title: const Text('نسخه برنامه'),
                trailing: Text(
                  toPersianDigits(ApiConfig.appVersion),
                  textDirection: TextDirection.ltr,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: scheme.onSurface.withValues(alpha: 0.7),
                  ),
                ),
              ),
            ],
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
            onTap: auth.busy ? null : _confirmLogout,
          ),
        ),
      ],
    );
  }
}

class _LinkSection extends StatelessWidget {
  const _LinkSection({
    required this.title,
    required this.description,
    required this.url,
    required this.maskedUrl,
    required this.revealed,
    required this.enabled,
    required this.onToggleReveal,
    required this.onCopy,
    required this.onRegenerate,
    required this.regenerateLabel,
    required this.emptyHint,
  });

  final String title;
  final String description;
  final String url;
  final String maskedUrl;
  final bool revealed;
  final bool enabled;
  final VoidCallback onToggleReveal;
  final VoidCallback onCopy;
  final VoidCallback onRegenerate;
  final String regenerateLabel;
  final String emptyHint;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final hasUrl = url.isNotEmpty;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          title,
          style: theme.textTheme.labelLarge?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        const SizedBox(height: 8),
        if (!hasUrl)
          Text(
            emptyHint,
            style: theme.textTheme.bodySmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.65),
              height: 1.6,
            ),
          )
        else
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
              borderRadius: BorderRadius.circular(12),
            ),
            child: revealed
                ? SelectableText(
                    url,
                    textDirection: TextDirection.ltr,
                    textAlign: TextAlign.left,
                    style: theme.textTheme.bodySmall?.copyWith(
                      fontFamily: 'monospace',
                    ),
                  )
                : Text(
                    maskedUrl,
                    textDirection: TextDirection.ltr,
                    textAlign: TextAlign.left,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall?.copyWith(
                      fontFamily: 'monospace',
                      letterSpacing: 1,
                    ),
                  ),
          ),
        const SizedBox(height: 6),
        Text(
          description,
          style: theme.textTheme.bodySmall?.copyWith(
            color: scheme.onSurface.withValues(alpha: 0.65),
            height: 1.6,
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            if (hasUrl)
              OutlinedButton.icon(
                onPressed: enabled ? onToggleReveal : null,
                icon: Icon(
                  revealed
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined,
                  size: 18,
                ),
                label: Text(revealed ? 'مخفی‌سازی' : 'نمایش'),
              ),
            if (hasUrl)
              OutlinedButton.icon(
                onPressed: enabled ? onCopy : null,
                icon: const Icon(Icons.copy_rounded, size: 18),
                label: const Text('کپی'),
              ),
            OutlinedButton.icon(
              onPressed: enabled ? onRegenerate : null,
              icon: const Icon(Icons.refresh_rounded, size: 18),
              label: Text(regenerateLabel),
            ),
          ],
        ),
      ],
    );
  }
}

class _PinSheet extends StatefulWidget {
  const _PinSheet({required this.hasPin});

  final bool hasPin;

  @override
  State<_PinSheet> createState() => _PinSheetState();
}

class _PinSheetState extends State<_PinSheet> {
  final TextEditingController _currentController = TextEditingController();
  final TextEditingController _newController = TextEditingController();
  final TextEditingController _confirmController = TextEditingController();
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _currentController.dispose();
    _newController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final current = normalizePinInput(_currentController.text);
    final next = normalizePinInput(_newController.text);
    final confirm = normalizePinInput(_confirmController.text);

    if (widget.hasPin) {
      if (current.isEmpty) {
        setState(() => _error = 'رمز فعلی را وارد کنید.');
        return;
      }
      if (!isValidPinFormat(current)) {
        setState(() => _error = pinFormatErrorMessage);
        return;
      }
    }
    if (!isValidPinFormat(next)) {
      setState(() => _error = pinFormatErrorMessage);
      return;
    }
    if (next != confirm) {
      setState(() => _error = 'تکرار رمز جدید با رمز جدید مطابقت ندارد.');
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });
    final error = await context.read<AppLockController>().setOrChangePin(
      newPin: next,
      currentPin: widget.hasPin ? current : null,
    );
    if (!mounted) return;
    if (error != null) {
      setState(() {
        _saving = false;
        _error = error;
      });
      return;
    }
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              widget.hasPin ? 'تغییر رمز برنامه' : 'تنظیم رمز برنامه',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              'رمز باید ۴ تا ۸ رقم باشد. ارقام فارسی و انگلیسی هر دو پذیرفته می‌شوند.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.65),
                height: 1.6,
              ),
            ),
            const SizedBox(height: 16),
            if (widget.hasPin) ...[
              _PinTextField(
                controller: _currentController,
                label: 'رمز فعلی',
                enabled: !_saving,
              ),
              const SizedBox(height: 12),
            ],
            _PinTextField(
              controller: _newController,
              label: 'رمز جدید',
              enabled: !_saving,
            ),
            const SizedBox(height: 12),
            _PinTextField(
              controller: _confirmController,
              label: 'تکرار رمز جدید',
              enabled: !_saving,
              onSubmitted: _saving ? null : _submit,
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              _PinErrorBox(message: _error!),
            ],
            const SizedBox(height: 18),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: _saving
                        ? null
                        : () => Navigator.of(context).pop(false),
                    child: const Text('انصراف'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    onPressed: _saving ? null : _submit,
                    child: _saving
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2.2),
                          )
                        : Text(widget.hasPin ? 'تغییر رمز' : 'تنظیم رمز'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _RemovePinSheet extends StatefulWidget {
  const _RemovePinSheet();

  @override
  State<_RemovePinSheet> createState() => _RemovePinSheetState();
}

class _RemovePinSheetState extends State<_RemovePinSheet> {
  final TextEditingController _currentController = TextEditingController();
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _currentController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final current = normalizePinInput(_currentController.text);
    if (current.isEmpty) {
      setState(() => _error = 'رمز فعلی را وارد کنید.');
      return;
    }
    if (!isValidPinFormat(current)) {
      setState(() => _error = pinFormatErrorMessage);
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    final error = await context.read<AppLockController>().removePin(
      currentPin: current,
    );
    if (!mounted) return;
    if (error != null) {
      setState(() {
        _saving = false;
        _error = error;
      });
      return;
    }
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'حذف رمز برنامه',
              style: theme.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              'برای غیرفعال کردن رمز، رمز فعلی خود را وارد کنید. اگر قفل دستگاه فعال است، همچنان برای باز کردن برنامه از آن استفاده می‌شود.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.65),
                height: 1.6,
              ),
            ),
            const SizedBox(height: 16),
            _PinTextField(
              controller: _currentController,
              label: 'رمز فعلی',
              enabled: !_saving,
              onSubmitted: _saving ? null : _submit,
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              _PinErrorBox(message: _error!),
            ],
            const SizedBox(height: 18),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: _saving
                        ? null
                        : () => Navigator.of(context).pop(false),
                    child: const Text('انصراف'),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: FilledButton(
                    style: FilledButton.styleFrom(
                      backgroundColor: scheme.error,
                      foregroundColor: scheme.onError,
                    ),
                    onPressed: _saving ? null : _submit,
                    child: _saving
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2.2),
                          )
                        : const Text('حذف رمز'),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _PinTextField extends StatelessWidget {
  const _PinTextField({
    required this.controller,
    required this.label,
    required this.enabled,
    this.onSubmitted,
  });

  final TextEditingController controller;
  final String label;
  final bool enabled;
  final VoidCallback? onSubmitted;

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
      enabled: enabled,
      obscureText: true,
      enableSuggestions: false,
      autocorrect: false,
      keyboardType: TextInputType.number,
      textInputAction: onSubmitted == null
          ? TextInputAction.next
          : TextInputAction.done,
      inputFormatters: [LengthLimitingTextInputFormatter(8)],
      onSubmitted: onSubmitted == null ? null : (_) => onSubmitted!(),
      decoration: InputDecoration(labelText: label),
    );
  }
}

class _PinErrorBox extends StatelessWidget {
  const _PinErrorBox({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.errorContainer.withValues(alpha: 0.7),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        message,
        style: Theme.of(context).textTheme.bodySmall
            ?.copyWith(color: scheme.onErrorContainer, height: 1.6),
      ),
    );
  }
}
