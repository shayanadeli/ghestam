import '../../core/api/api_client.dart';
import '../../core/constants/plan_providers.dart';
import '../../core/format/jalali_format.dart';
import '../models/installment.dart';
import '../models/json_helpers.dart';
import '../models/plan.dart';

class PlansListResponse {
  const PlansListResponse({
    required this.plans,
    required this.installments,
  });

  final List<Plan> plans;
  final List<Installment> installments;
}

class PlanCreateResponse extends PlansListResponse {
  const PlanCreateResponse({
    required this.planId,
    required super.plans,
    required super.installments,
  });

  final int planId;
}

class InstallmentPatchResponse extends PlansListResponse {
  const InstallmentPatchResponse({
    required super.plans,
    required super.installments,
    required this.planCompleted,
    required this.completedPlanTitle,
  });

  final bool planCompleted;
  final String? completedPlanTitle;
}

/// Plans & installments endpoints from `docs/API_CONTRACT.md` §5.2–5.6.
class PlansRepository {
  PlansRepository({required this.client});

  final ApiClient client;

  static const Set<String> _planTypes = {'installment', 'check', 'single'};

  Future<PlansListResponse> fetchPlans() async {
    final data = await client.getJson('/api/plans');
    return PlansListResponse(
      plans: _parsePlans(data['plans']),
      installments: _parseInstallments(data['installments']),
    );
  }

  Future<PlanCreateResponse> createPlan(Map<String, dynamic> payload) async {
    final body = buildCreatePayload(payload);
    final data = await client.postJson('/api/plans', body: body);
    return PlanCreateResponse(
      planId: asInt(data['planId']),
      plans: _parsePlans(data['plans']),
      installments: _parseInstallments(data['installments']),
    );
  }

  Future<PlansListResponse> updatePlan(
    int id,
    Map<String, dynamic> payload,
  ) async {
    final body = buildUpdatePayload(payload);
    final data = await client.patchJson('/api/plans/$id', body: body);
    return PlansListResponse(
      plans: _parsePlans(data['plans']),
      installments: _parseInstallments(data['installments']),
    );
  }

  Future<PlansListResponse> deletePlan(int id) async {
    final data = await client.deleteJson('/api/plans/$id');
    return PlansListResponse(
      plans: _parsePlans(data['plans']),
      installments: _parseInstallments(data['installments']),
    );
  }

  Future<InstallmentPatchResponse> patchInstallment(
    int id,
    Map<String, dynamic> payload,
  ) async {
    final body = buildInstallmentPayload(payload);
    final data = await client.patchJson('/api/installments/$id', body: body);
    final rawTitle = data['completedPlanTitle'];
    return InstallmentPatchResponse(
      plans: _parsePlans(data['plans']),
      installments: _parseInstallments(data['installments']),
      planCompleted: asBool(data['planCompleted']),
      completedPlanTitle: rawTitle is String && rawTitle.isNotEmpty
          ? rawTitle
          : null,
    );
  }

  /// Builds a strict `POST /api/plans` body.
  ///
  /// - Always sends `next_due_date` (never `first_due_date`).
  /// - For `check`/`single`, omits `installment_count`, `paid_count`,
  ///   `interval_months`, and `remaining_amounts` entirely.
  /// - All numerics are JSON integers; no `null` values are sent.
  static Map<String, dynamic> buildCreatePayload(Map<String, dynamic> input) {
    final planType = _resolvePlanType(input['plan_type'], fallback: true);
    final payload = <String, dynamic>{
      'title': _requiredTrimmedString(input['title'], 'title'),
      'provider': _resolveProvider(input['provider']),
      'plan_type': planType,
      'next_due_date': _requiredIsoDate(
        input['next_due_date'] ?? input['first_due_date'],
        'next_due_date',
      ),
      'default_amount': _strictInt(input['default_amount'], 'default_amount'),
      'note': _optionalString(input['note'], 'note').trim(),
      'sayadi_id': _optionalString(input['sayadi_id'], 'sayadi_id').trim(),
      'recipient_name':
          _optionalString(input['recipient_name'], 'recipient_name').trim(),
      'payment_info':
          _optionalString(input['payment_info'], 'payment_info').trim(),
    };

    if (planType == 'installment') {
      final count = _strictInt(input['installment_count'], 'installment_count');
      final paidCount = input['paid_count'] == null
          ? 0
          : _strictInt(input['paid_count'], 'paid_count');
      final interval = input['interval_months'] == null
          ? 1
          : _strictInt(input['interval_months'], 'interval_months');
      payload['installment_count'] = count;
      payload['paid_count'] = paidCount;
      payload['interval_months'] = interval;
      final remaining = _remainingAmounts(input['remaining_amounts']);
      if (remaining != null && remaining.isNotEmpty) {
        payload['remaining_amounts'] = remaining;
      }
    }

    return _removeNulls(payload);
  }

  /// Builds a strict `PATCH /api/plans/:id` body.
  ///
  /// Only contract-accepted fields are forwarded. `remaining_amounts` is sent
  /// only for `installment` plans when explicitly provided and non-empty.
  static Map<String, dynamic> buildUpdatePayload(Map<String, dynamic> input) {
    final payload = <String, dynamic>{};

    if (input.containsKey('title')) {
      payload['title'] = _requiredTrimmedString(input['title'], 'title');
    }
    if (input.containsKey('provider')) {
      final rawProvider = input['provider'];
      if (rawProvider is String && validProviderIds.contains(rawProvider)) {
        payload['provider'] = rawProvider;
      }
    }
    if (input.containsKey('note')) {
      payload['note'] = _optionalString(input['note'], 'note').trim();
    }
    if (input.containsKey('archived')) {
      final archived = input['archived'];
      if (archived is! bool) {
        throw ArgumentError('archived must be a bool');
      }
      payload['archived'] = archived;
    }

    String? planType;
    if (input.containsKey('plan_type') && input['plan_type'] != null) {
      planType = _resolvePlanType(input['plan_type'], fallback: false);
      payload['plan_type'] = planType;
    }
    if (input.containsKey('sayadi_id')) {
      payload['sayadi_id'] =
          _optionalString(input['sayadi_id'], 'sayadi_id').trim();
    }
    if (input.containsKey('recipient_name')) {
      payload['recipient_name'] =
          _optionalString(input['recipient_name'], 'recipient_name').trim();
    }
    if (input.containsKey('payment_info')) {
      payload['payment_info'] =
          _optionalString(input['payment_info'], 'payment_info').trim();
    }

    if (planType == 'installment' &&
        input.containsKey('remaining_amounts')) {
      final remaining = _remainingAmounts(input['remaining_amounts']);
      if (remaining != null && remaining.isNotEmpty) {
        payload['remaining_amounts'] = remaining;
      }
    }

    return _removeNulls(payload);
  }

  /// Builds a strict `PATCH /api/installments/:id` body.
  static Map<String, dynamic> buildInstallmentPayload(
    Map<String, dynamic> input,
  ) {
    final payload = <String, dynamic>{};

    if (input.containsKey('amount') && input['amount'] != null) {
      final amount = _strictInt(input['amount'], 'amount');
      if (amount <= 0) {
        throw ArgumentError('amount must be positive');
      }
      payload['amount'] = amount;
    }
    if (input.containsKey('due_date') && input['due_date'] != null) {
      payload['due_date'] =
          _requiredIsoDate(input['due_date'], 'due_date');
    }
    if (input.containsKey('paid') && input['paid'] != null) {
      final paid = input['paid'];
      if (paid is! bool) {
        throw ArgumentError('paid must be a bool');
      }
      payload['paid'] = paid;
    }
    if (input.containsKey('receipt_note') && input['receipt_note'] != null) {
      final receiptNote =
          _optionalString(input['receipt_note'], 'receipt_note').trim();
      if (receiptNote.length > 500) {
        throw ArgumentError('receipt_note must be at most 500 characters');
      }
      payload['receipt_note'] = receiptNote;
    }
    if (input.containsKey('receipt_file_id')) {
      final fileId = input['receipt_file_id'];
      if (fileId == null) {
        payload['receipt_file_id'] = null;
      } else if (fileId is String) {
        final trimmed = fileId.trim();
        payload['receipt_file_id'] = trimmed.isEmpty ? null : trimmed;
      } else {
        throw ArgumentError('receipt_file_id must be a string or null');
      }
    }

    return payload;
  }

  static List<Plan> _parsePlans(Object? value) {
    if (value is! List) return const <Plan>[];
    return value
        .whereType<Map>()
        .map((item) => Plan.fromJson(Map<String, dynamic>.from(item)))
        .toList(growable: false);
  }

  static List<Installment> _parseInstallments(Object? value) {
    if (value is! List) return const <Installment>[];
    return value
        .whereType<Map>()
        .map((item) => Installment.fromJson(Map<String, dynamic>.from(item)))
        .toList(growable: false);
  }

  static String _resolvePlanType(Object? value, {required bool fallback}) {
    if (value == null || value == '') {
      if (fallback) return 'installment';
      throw ArgumentError('plan_type is required');
    }
    if (value is String && _planTypes.contains(value)) return value;
    throw ArgumentError('Invalid plan_type: $value');
  }

  static String _resolveProvider(Object? value) {
    if (value is String && validProviderIds.contains(value)) return value;
    return 'other';
  }

  static int _strictInt(Object? value, String field) {
    if (value is int) return value;
    if (value is double &&
        value.isFinite &&
        value == value.truncateToDouble()) {
      return value.toInt();
    }
    throw ArgumentError('$field must be an integer');
  }

  static String _requiredTrimmedString(Object? value, String field) {
    if (value is! String || value.trim().isEmpty) {
      throw ArgumentError('$field must be a non-empty string');
    }
    return value.trim();
  }

  static String _optionalString(Object? value, String field) {
    if (value == null) return '';
    if (value is! String) {
      throw ArgumentError('$field must be a string');
    }
    return value;
  }

  static String _requiredIsoDate(Object? value, String field) {
    if (value is! String || !isValidIsoDate(value.trim())) {
      throw ArgumentError('$field must match YYYY-MM-DD');
    }
    return value.trim();
  }

  static List<int>? _remainingAmounts(Object? value) {
    if (value == null) return null;
    if (value is! List) {
      throw ArgumentError('remaining_amounts must be a list of integers');
    }
    final result = <int>[];
    for (final item in value) {
      final amount = _strictInt(item, 'remaining_amounts[]');
      if (amount <= 0) {
        throw ArgumentError('remaining_amounts entries must be positive');
      }
      result.add(amount);
    }
    return result;
  }

  static Map<String, dynamic> _removeNulls(Map<String, dynamic> source) {
    return <String, dynamic>{
      for (final entry in source.entries)
        if (entry.value != null) entry.key: entry.value,
    };
  }
}
