import '../../core/api/api_client.dart';
import '../../core/api/api_error.dart';
import '../models/json_helpers.dart';
import '../models/plan.dart';
import '../models/plan_share.dart';

class AcceptShareResult {
  const AcceptShareResult({
    required this.share,
    required this.plan,
    required this.alreadyMember,
  });

  final PlanShare share;
  final Plan plan;
  final bool alreadyMember;
}

/// Shared-plan endpoints from `docs/API_CONTRACT.md` §5.6.1.
class SharesRepository {
  SharesRepository({required this.client});

  final ApiClient client;

  static const int _memberLabelMaxLength = 120;

  static Map<String, dynamic> buildCreateSharePayload({
    String? memberLabel,
    double shareRatio = 0.5,
    ShareRole role = ShareRole.viewer,
  }) {
    final label = (memberLabel ?? '').trim();
    if (label.length > _memberLabelMaxLength) {
      throw ArgumentError('member_label must be at most 120 characters');
    }
    if (!shareRatio.isFinite || shareRatio < 0 || shareRatio > 1) {
      throw ArgumentError('share_ratio must be between 0 and 1');
    }
    return <String, dynamic>{
      'member_label': label,
      'share_ratio': shareRatio,
      'role': role.apiValue,
    };
  }

  Future<List<PlanShare>> fetchShares(int planId) async {
    final data = await client.getJson('/api/plans/$planId/shares');
    final raw = data['shares'];
    if (raw is! List) return const <PlanShare>[];
    return raw
        .whereType<Map>()
        .map((item) => PlanShare.fromJson(Map<String, dynamic>.from(item)))
        .toList(growable: false);
  }

  Future<PlanShare> createShare(
    int planId, {
    String? memberLabel,
    double shareRatio = 0.5,
    ShareRole role = ShareRole.viewer,
  }) async {
    final body = buildCreateSharePayload(
      memberLabel: memberLabel,
      shareRatio: shareRatio,
      role: role,
    );
    final data = await client.postJson('/api/plans/$planId/shares', body: body);
    return PlanShare.fromCreateResponse(data);
  }

  Future<void> revokeShare(int planId, int shareId) async {
    await client.deleteJson('/api/plans/$planId/shares/$shareId');
  }

  Future<AcceptShareResult> acceptShare(String token) async {
    final normalized = token.trim();
    if (normalized.isEmpty) {
      throw const ApiError(
        code: ApiErrorCodes.notFound,
        httpStatus: 404,
        message: 'لینک دعوت نامعتبر یا منقضی شده است.',
      );
    }
    final encoded = Uri.encodeComponent(normalized);
    final data = await client.postJson('/api/shares/$encoded/accept');
    final rawShare = data['share'];
    final rawPlan = data['plan'];
    return AcceptShareResult(
      share: PlanShare.fromJson(
        rawShare is Map ? Map<String, dynamic>.from(rawShare) : const {},
      ),
      plan: Plan.fromJson(
        rawPlan is Map ? Map<String, dynamic>.from(rawPlan) : const {},
      ),
      alreadyMember: asBool(data['already_member']),
    );
  }
}
