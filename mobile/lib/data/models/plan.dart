import 'json_helpers.dart';

/// `Plan.type` in `docs/API_CONTRACT.md` §3.2. Unknown values fall back to
/// `installment` so additive server enums never break parsing.
enum PlanType {
  installment,
  check,
  single;

  static PlanType fromApi(String? value) {
    return switch (value) {
      'check' => PlanType.check,
      'single' => PlanType.single,
      _ => PlanType.installment,
    };
  }

  String get apiValue => name;

  String get labelFa => switch (this) {
        PlanType.installment => 'اقساطی',
        PlanType.check => 'چک صیادی',
        PlanType.single => 'تک‌قسط / بدهی',
      };
}

/// Actor's role on a plan (`access_role`).
enum PlanRole {
  owner,
  editor,
  viewer;

  static PlanRole fromApi(String? value) {
    return switch (value) {
      'editor' => PlanRole.editor,
      'viewer' => PlanRole.viewer,
      _ => PlanRole.owner,
    };
  }

  String get apiValue => name;

  String get labelFa => switch (this) {
        PlanRole.owner => 'مالک',
        PlanRole.editor => 'ویرایشگر',
        PlanRole.viewer => 'بیننده',
      };
}

class Plan {
  const Plan({
    required this.id,
    required this.userId,
    required this.title,
    required this.provider,
    required this.planType,
    required this.sayadiId,
    required this.recipientName,
    required this.paymentInfo,
    required this.installmentCount,
    required this.firstDueDate,
    required this.intervalMonths,
    required this.defaultAmount,
    required this.note,
    required this.archived,
    required this.createdAt,
    required this.accessRole,
    required this.shareRatio,
    required this.ownerName,
  });

  final int id;
  final int userId;
  final String title;
  final String provider;
  final PlanType planType;
  final String sayadiId;
  final String recipientName;
  final String paymentInfo;
  final int installmentCount;

  /// Date-only Gregorian `YYYY-MM-DD`; never parsed with timezone conversion.
  final String firstDueDate;
  final int intervalMonths;
  final int defaultAmount;
  final String note;
  final bool archived;
  final DateTime createdAt;

  /// Shared-plan additive fields (v2 Phase 4).
  final PlanRole accessRole;
  final double shareRatio;
  final String? ownerName;

  bool get isOwner => accessRole == PlanRole.owner;
  bool get canEdit => accessRole != PlanRole.viewer;
  bool get isShared => accessRole != PlanRole.owner;

  factory Plan.fromJson(Map<String, dynamic> json) {
    final accessRole = PlanRole.fromApi(json['access_role'] as String?);
    final rawOwnerName = json['owner_name'];
    return Plan(
      id: asInt(json['id']),
      userId: asInt(json['user_id']),
      title: asString(json['title']),
      provider: asString(json['provider'], fallback: 'other'),
      planType: PlanType.fromApi(json['plan_type'] as String?),
      sayadiId: asString(json['sayadi_id']),
      recipientName: asString(json['recipient_name']),
      paymentInfo: asString(json['payment_info']),
      installmentCount: asInt(json['installment_count'], fallback: 1),
      firstDueDate: asString(json['first_due_date']),
      intervalMonths: asInt(json['interval_months'], fallback: 1),
      defaultAmount: asInt(json['default_amount']),
      note: asString(json['note']),
      archived: asBool(json['archived']),
      createdAt:
          parseUtcTimestampOrNull(json['created_at']) ?? DateTime.utc(1970),
      accessRole: accessRole,
      shareRatio: json.containsKey('share_ratio')
          ? asDouble(json['share_ratio'], fallback: 1)
          : 1,
      ownerName: rawOwnerName is String && rawOwnerName.isNotEmpty
          ? rawOwnerName
          : null,
    );
  }

  @override
  String toString() => 'Plan(id: $id, title: $title, role: ${accessRole.name})';
}
