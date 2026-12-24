import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/format/persian.dart';
import '../../core/lock/app_lock_controller.dart';

/// Full-screen privacy lock shown over the authenticated shell while locked.
class LockScreen extends StatefulWidget {
  const LockScreen({super.key});

  @override
  State<LockScreen> createState() => _LockScreenState();
}

class _LockScreenState extends State<LockScreen> {
  String _pin = '';

  void _appendDigit(int digit) {
    if (_pin.length >= 8) return;
    final controller = context.read<AppLockController>();
    if (controller.verifying) return;
    setState(() => _pin = '$_pin$digit');
  }

  void _removeLast() {
    if (_pin.isEmpty) return;
    setState(() => _pin = _pin.substring(0, _pin.length - 1));
  }

  void _clear() {
    if (_pin.isEmpty) return;
    setState(() => _pin = '');
  }

  Future<void> _submit() async {
    if (_pin.length < 4) return;
    final appLock = context.read<AppLockController>();
    final ok = await appLock.submitPin(_pin);
    if (!mounted || ok) return;
    setState(() => _pin = '');
  }

  Future<void> _biometric() async {
    final appLock = context.read<AppLockController>();
    await appLock.unlockWithBiometric();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final appLock = context.watch<AppLockController>();
    final error = appLock.errorMessage;
    final verifying = appLock.verifying;

    return PopScope(
      canPop: false,
      child: Scaffold(
        body: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 380),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Center(
                      child: Container(
                        width: 72,
                        height: 72,
                        decoration: BoxDecoration(
                          color: scheme.primary.withValues(alpha: 0.14),
                          borderRadius: BorderRadius.circular(22),
                        ),
                        child: Icon(
                          Icons.lock_rounded,
                          size: 36,
                          color: scheme.primary,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      'قفل برنامه',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'برای ادامه، رمز ۴ تا ۸ رقمی خود را وارد کنید.',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: scheme.onSurface.withValues(alpha: 0.7),
                        height: 1.6,
                      ),
                    ),
                    const SizedBox(height: 22),
                    Container(
                      height: 58,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: scheme.surfaceContainerHighest.withValues(
                          alpha: 0.55,
                        ),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Text(
                        _pin.isEmpty
                            ? 'رمز را وارد کنید'
                            : List.filled(_pin.length, '•').join(' '),
                        textDirection: TextDirection.ltr,
                        style: theme.textTheme.titleLarge?.copyWith(
                          fontWeight: FontWeight.w700,
                          letterSpacing: 2,
                          color: _pin.isEmpty
                              ? scheme.onSurface.withValues(alpha: 0.45)
                              : scheme.onSurface,
                        ),
                      ),
                    ),
                    if (error != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: scheme.errorContainer.withValues(alpha: 0.7),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          error,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.onErrorContainer,
                            height: 1.6,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    for (final row in const [
                      [1, 2, 3],
                      [4, 5, 6],
                      [7, 8, 9],
                    ]) ...[
                      Row(
                        children: [
                          for (final digit in row) ...[
                            Expanded(
                              child: _PinKey(
                                label: toPersianDigits(digit),
                                enabled: !verifying,
                                onTap: () => _appendDigit(digit),
                              ),
                            ),
                            if (digit != row.last) const SizedBox(width: 10),
                          ],
                        ],
                      ),
                      const SizedBox(height: 10),
                    ],
                    Row(
                      children: [
                        Expanded(
                          child: _PinActionKey(
                            label: 'پاک',
                            enabled: !verifying && _pin.isNotEmpty,
                            onTap: _clear,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _PinKey(
                            label: toPersianDigits(0),
                            enabled: !verifying,
                            onTap: () => _appendDigit(0),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: _PinIconKey(
                            icon: Icons.backspace_outlined,
                            tooltip: 'حذف رقم آخر',
                            enabled: !verifying && _pin.isNotEmpty,
                            onTap: _removeLast,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: verifying || _pin.length < 4 ? null : _submit,
                      child: verifying
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(
                                strokeWidth: 2.4,
                              ),
                            )
                          : const Text('باز کردن'),
                    ),
                    if (appLock.biometricEnabled) ...[
                      const SizedBox(height: 10),
                      OutlinedButton.icon(
                        onPressed: verifying ? null : _biometric,
                        icon: const Icon(Icons.fingerprint_rounded),
                        label: const Text('ورود با اثر انگشت / قفل دستگاه'),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PinKey extends StatelessWidget {
  const _PinKey({
    required this.label,
    required this.enabled,
    required this.onTap,
  });

  final String label;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Semantics(
      button: true,
      enabled: enabled,
      label: 'رقم $label',
      child: SizedBox(
        height: 54,
        child: Material(
          color: scheme.surfaceContainerHighest.withValues(alpha: 0.55),
          borderRadius: BorderRadius.circular(14),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: enabled ? onTap : null,
            child: Center(
              child: Text(
                label,
                style: theme.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: enabled
                      ? scheme.onSurface
                      : scheme.onSurface.withValues(alpha: 0.35),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PinActionKey extends StatelessWidget {
  const _PinActionKey({
    required this.label,
    required this.enabled,
    required this.onTap,
  });

  final String label;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Semantics(
      button: true,
      enabled: enabled,
      label: label,
      child: SizedBox(
        height: 54,
        child: Material(
          color: scheme.surfaceContainerHighest.withValues(alpha: 0.35),
          borderRadius: BorderRadius.circular(14),
          child: InkWell(
            borderRadius: BorderRadius.circular(14),
            onTap: enabled ? onTap : null,
            child: Center(
              child: Text(
                label,
                style: theme.textTheme.labelLarge?.copyWith(
                  color: enabled
                      ? scheme.onSurface.withValues(alpha: 0.75)
                      : scheme.onSurface.withValues(alpha: 0.3),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PinIconKey extends StatelessWidget {
  const _PinIconKey({
    required this.icon,
    required this.tooltip,
    required this.enabled,
    required this.onTap,
  });

  final IconData icon;
  final String tooltip;
  final bool enabled;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Semantics(
      button: true,
      enabled: enabled,
      label: tooltip,
      child: SizedBox(
        height: 54,
        child: Tooltip(
          message: tooltip,
          child: Material(
            color: scheme.surfaceContainerHighest.withValues(alpha: 0.35),
            borderRadius: BorderRadius.circular(14),
            child: InkWell(
              borderRadius: BorderRadius.circular(14),
              onTap: enabled ? onTap : null,
              child: Center(
                child: Icon(
                  icon,
                  color: enabled
                      ? scheme.onSurface.withValues(alpha: 0.75)
                      : scheme.onSurface.withValues(alpha: 0.3),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
