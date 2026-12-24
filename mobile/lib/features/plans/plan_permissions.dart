import '../../core/format/persian.dart';
import '../../data/models/plan.dart';

/// Pure RBAC checks mirroring the worker matrix in
/// `docs/API_CONTRACT.md` §5.6.1.
class PlanPermissions {
  const PlanPermissions._();

  static bool canRead(PlanRole role) => true;

  static bool canEditPlan(PlanRole role) => role != PlanRole.viewer;

  static bool canArchivePlan(PlanRole role) => role != PlanRole.viewer;

  static bool canEditInstallments(PlanRole role) => role != PlanRole.viewer;

  static bool canMarkPaid(PlanRole role) => role != PlanRole.viewer;

  static bool canEditReceiptNote(PlanRole role) => role != PlanRole.viewer;

  static bool canViewShares(PlanRole role) => role != PlanRole.viewer;

  static bool canManageShares(PlanRole role) => role == PlanRole.owner;

  static bool canDeletePlan(PlanRole role) => role == PlanRole.owner;
}

const String shareOwnerFallback = 'مالک طرح';
const int shareMemberLabelMaxLength = 120;
const int receiptNoteMaxLength = 500;
const String receiptNoteTooLongMessage =
    'یادداشت رسید نمی‌تواند بیشتر از ۵۰۰ کاراکتر باشد.';

/// Clamps a share ratio into `[0, 1]`; non-finite values fall back to `1`.
double clampShareRatio(double ratio) {
  if (!ratio.isFinite) return 1;
  return ratio.clamp(0.0, 1.0).toDouble();
}

/// Parses a 0–100 percentage (Persian/Arabic or ASCII digits, `٫` decimal)
/// into a 0..1 share ratio, matching `parseSharePercent` in the Web app.
double? parseSharePercent(String input) {
  final normalized = toEnglishDigits(input).trim().replaceAll('٫', '.');
  if (!RegExp(r'^\d{1,3}(?:\.\d{1,2})?$').hasMatch(normalized)) return null;
  final value = double.tryParse(normalized);
  if (value == null || !value.isFinite || value < 0 || value > 100) {
    return null;
  }
  return (value * 100).round() / 10000;
}

/// `0.5` -> `۵۰٪` using rounded, Persian-digit percentages.
String formatSharePercent(double ratio) {
  final clamped = clampShareRatio(ratio);
  return '${toPersianDigits((clamped * 100).round())}٪';
}

/// Proportional Toman share of a remaining/installment amount, rounded to an
/// integer Toman. Clamps invalid or out-of-range ratios like the Web banner.
int proportionalShareAmount(int remainingAmount, double shareRatio) {
  final clamped = clampShareRatio(shareRatio);
  return (remainingAmount * clamped).round();
}

/// Trims a receipt tracking note and enforces the 500-char contract limit.
/// Returns `''` for an empty/cleared note, or `null` when too long.
String? normalizeReceiptNoteInput(String input) {
  final trimmed = input.trim();
  if (trimmed.length > receiptNoteMaxLength) return null;
  return trimmed;
}
