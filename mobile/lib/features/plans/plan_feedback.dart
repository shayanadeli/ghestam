import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'plans_controller.dart';

/// Shared SnackBar feedback for plan/installment mutations, including the
/// celebratory message when a plan's last unpaid installment is settled.
void showPlansResultSnackBar(
  BuildContext context,
  PlansActionResult result, {
  String? successMessage,
}) {
  final messenger = ScaffoldMessenger.of(context);
  messenger.hideCurrentSnackBar();
  if (!result.ok) {
    messenger.showSnackBar(
      SnackBar(
        content: Text(result.errorMessage ?? 'عملیات انجام نشد. دوباره تلاش کنید.'),
      ),
    );
    return;
  }
  if (result.planCompleted) {
    HapticFeedback.mediumImpact();
    final title = result.completedPlanTitle?.trim() ?? '';
    final text = title.isEmpty
        ? '🎉 تبریک! همه اقساط این طرح پرداخت شد و طرح تکمیل شد.'
        : '🎉 تبریک! همه اقساط طرح «$title» پرداخت شد و طرح تکمیل شد.';
    messenger.showSnackBar(SnackBar(content: Text(text)));
    return;
  }
  if (successMessage != null && successMessage.isNotEmpty) {
    messenger.showSnackBar(SnackBar(content: Text(successMessage)));
  }
}
