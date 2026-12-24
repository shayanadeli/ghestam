import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../auth/auth_controller.dart';
import 'share_accept_controller.dart';

/// Watches [ShareAcceptController] and shows the Persian confirmation dialog
/// once an authenticated user has a pending invite token in memory.
class ShareAcceptPromptHost extends StatefulWidget {
  const ShareAcceptPromptHost({super.key, required this.child});

  final Widget child;

  @override
  State<ShareAcceptPromptHost> createState() => _ShareAcceptPromptHostState();
}

class _ShareAcceptPromptHostState extends State<ShareAcceptPromptHost> {
  bool _promptScheduled = false;
  bool _promptOpen = false;

  @override
  Widget build(BuildContext context) {
    // Rebuild when auth status changes so a token stashed while logged out
    // triggers the prompt immediately after login.
    context.select<AuthController, AuthStatus>((c) => c.status);
    final needsConfirmation = context.select<ShareAcceptController, bool>(
      (c) => c.needsConfirmation,
    );

    if (needsConfirmation && !_promptOpen && !_promptScheduled) {
      _promptScheduled = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _maybeShowPrompt();
      });
    }
    return widget.child;
  }

  Future<void> _maybeShowPrompt() async {
    _promptScheduled = false;
    if (!mounted || _promptOpen) return;
    final controller = context.read<ShareAcceptController>();
    if (!controller.needsConfirmation) return;
    setState(() => _promptOpen = true);

    final accepted = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (dialogContext) => AlertDialog(
        title: const Text('پذیرش دعوت اشتراک'),
        content: const Text(
          'دعوت عضویت در یک طرح مشترک دریافت شد. آیا می‌خواهید آن را بپذیرید؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('انصراف'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('پذیرش دعوت'),
          ),
        ],
      ),
    );
    if (!mounted) return;

    if (accepted == true) {
      final outcome = await controller.acceptPending();
      if (!mounted) return;
      final messenger = ScaffoldMessenger.of(context);
      messenger.hideCurrentSnackBar();
      messenger.showSnackBar(SnackBar(content: Text(outcome.message)));
    } else {
      controller.dismissPendingInvite();
    }
    if (mounted) {
      setState(() => _promptOpen = false);
    }
  }
}
