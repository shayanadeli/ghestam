import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/theme/theme_controller.dart';
import '../analytics/analytics_screen.dart';
import '../dashboard/dashboard_screen.dart';
import '../plans/plans_controller.dart';
import '../plans/plans_screen.dart';
import '../settings/settings_screen.dart';
import 'home_tab_controller.dart';
import 'offline_banner.dart';

/// Authenticated 4-tab RTL shell.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  static const List<String> _titles = [
    'داشبورد',
    'طرح‌ها',
    'تحلیل',
    'تنظیمات',
  ];

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<PlansController>().loadInitial();
    });
  }

  @override
  Widget build(BuildContext context) {
    final quickBlur =
        context.select<ThemeController, bool>((c) => c.quickBlur);
    final offline = context.select<PlansController, bool>((c) => c.offline);
    final index = context.select<HomeTabController, int>((c) => c.index);

    return Scaffold(
      appBar: AppBar(
        title: Text(
          _titles[index],
          style: const TextStyle(fontWeight: FontWeight.w700),
        ),
        actions: [
          IconButton(
            tooltip: quickBlur ? 'نمایش مبالغ' : 'مخفی‌سازی مبالغ',
            icon: Icon(
              quickBlur
                  ? Icons.visibility_off_outlined
                  : Icons.visibility_outlined,
            ),
            onPressed: () =>
                context.read<ThemeController>().toggleQuickBlur(),
          ),
          const SizedBox(width: 4),
        ],
      ),
      body: Column(
        children: [
          if (offline)
            OfflineBanner(
              onRetry: () => context.read<PlansController>().refresh(),
            ),
          Expanded(
            child: IndexedStack(
              index: index,
              children: const [
                DashboardScreen(),
                PlansScreen(),
                AnalyticsScreen(),
                SettingsScreen(),
              ],
            ),
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: index,
        onDestinationSelected: (selected) =>
            context.read<HomeTabController>().select(selected),
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.dashboard_outlined),
            selectedIcon: Icon(Icons.dashboard_rounded),
            label: 'داشبورد',
          ),
          NavigationDestination(
            icon: Icon(Icons.account_balance_wallet_outlined),
            selectedIcon: Icon(Icons.account_balance_wallet_rounded),
            label: 'طرح‌ها',
          ),
          NavigationDestination(
            icon: Icon(Icons.insights_outlined),
            selectedIcon: Icon(Icons.insights_rounded),
            label: 'تحلیل',
          ),
          NavigationDestination(
            icon: Icon(Icons.settings_outlined),
            selectedIcon: Icon(Icons.settings_rounded),
            label: 'تنظیمات',
          ),
        ],
      ),
    );
  }
}
