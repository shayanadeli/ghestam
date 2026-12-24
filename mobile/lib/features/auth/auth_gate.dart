import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/lock/app_lock_controller.dart';
import '../shell/home_shell.dart';
import 'auth_controller.dart';
import 'lock_screen.dart';
import 'login_screen.dart';

/// Routes between splash, login, connection error and the authenticated shell.
class AuthGate extends StatelessWidget {
  const AuthGate({super.key});

  @override
  Widget build(BuildContext context) {
    final status = context.select<AuthController, AuthStatus>((c) => c.status);
    final locked = context.select<AppLockController, bool>((c) => c.locked);
    return switch (status) {
      AuthStatus.initializing => const _SplashView(),
      AuthStatus.unauthenticated => const LoginScreen(),
      AuthStatus.authenticated =>
        locked ? const LockScreen() : const HomeShell(),
      AuthStatus.connectionError => const _ConnectionErrorView(),
    };
  }
}

class _SplashView extends StatelessWidget {
  const _SplashView();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.account_balance_wallet_rounded,
              size: 48,
              color: theme.colorScheme.primary,
            ),
            const SizedBox(height: 12),
            Text(
              'قسطم',
              style: theme.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 20),
            const SizedBox(
              width: 24,
              height: 24,
              child: CircularProgressIndicator(strokeWidth: 2.4),
            ),
          ],
        ),
      ),
    );
  }
}

class _ConnectionErrorView extends StatelessWidget {
  const _ConnectionErrorView();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final auth = context.watch<AuthController>();

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Icon(
                    Icons.wifi_off_rounded,
                    size: 56,
                    color: scheme.primary,
                  ),
                  const SizedBox(height: 16),
                  Text(
                    'اتصال به سرور برقرار نشد',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.titleLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    auth.errorMessage ?? 'اتصال اینترنت خود را بررسی کنید.',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: scheme.onSurface.withValues(alpha: 0.75),
                      height: 1.7,
                    ),
                  ),
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: auth.busy
                        ? null
                        : () => context.read<AuthController>().retryConnection(),
                    child: auth.busy
                        ? const SizedBox(
                            width: 22,
                            height: 22,
                            child: CircularProgressIndicator(strokeWidth: 2.4),
                          )
                        : const Text('تلاش دوباره'),
                  ),
                  const SizedBox(height: 10),
                  TextButton(
                    onPressed: auth.busy
                        ? null
                        : () => context.read<AuthController>().logout(),
                    child: const Text('خروج و پاک‌سازی اطلاعات محلی'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
