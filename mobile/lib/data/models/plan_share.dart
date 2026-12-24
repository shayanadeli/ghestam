import 'json_helpers.dart';

enum ShareRole {
  viewer,
  editor;

  static ShareRole fromApi(String? value) {
    return value == 'editor' ? ShareRole.editor : ShareRole.viewer;
  }

  String get apiValue => name;

  String get labelFa => switch (this) {
        ShareRole.viewer => 'مشاهده‌گر',
        ShareRole.editor => 'ویرایشگر',
      };
}

/// `PlanShare` JSON shape from `docs/API_CONTRACT.md` §3.4.
/// `share_token` and `share_url` are owner-only secrets; never log or cache.
class PlanShare {
  const PlanShare({
    required this.id,
    required this.planId,
    required this.shareToken,
    required this.shareUrl,
    required this.memberUserId,
    required this.memberName,
    required this.memberLabel,
    required this.shareRatio,
    required this.role,
    required this.createdAt,
  });

  final int id;
  final int planId;
  final String? shareToken;
  final String? shareUrl;
  final int? memberUserId;
  final String? memberName;
  final String memberLabel;
  final double shareRatio;
  final ShareRole role;
  final DateTime createdAt;

  bool get isClaimed => memberUserId != null;

  /// Handles `POST /api/plans/:id/shares` (`201`), which returns top-level
  /// share fields AND a nested `share` object.
  factory PlanShare.fromCreateResponse(Map<String, dynamic> json) {
    final nested = json['share'];
    if (nested is Map<String, dynamic>) {
      return PlanShare.fromJson(nested);
    }
    return PlanShare.fromJson(json);
  }

  factory PlanShare.fromJson(Map<String, dynamic> json) {
    return PlanShare(
      id: asInt(json['id']),
      planId: asInt(json['plan_id']),
      shareToken: json['share_token'] is String ? json['share_token'] as String : null,
      shareUrl: json['share_url'] is String ? json['share_url'] as String : null,
      memberUserId: asIntOrNull(json['member_user_id']),
      memberName: json['member_name'] is String ? json['member_name'] as String : null,
      memberLabel: asString(json['member_label']),
      shareRatio: asDouble(json['share_ratio'], fallback: 0.5),
      role: ShareRole.fromApi(json['role'] as String?),
      createdAt:
          parseUtcTimestampOrNull(json['created_at']) ?? DateTime.utc(1970),
    );
  }

  @override
  String toString() => 'PlanShare(id: $id, planId: $planId, role: ${role.name})';
}
