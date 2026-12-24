import 'dart:convert';

import '../../data/models/installment.dart';
import '../../data/models/plan.dart';
import '../../data/models/user.dart';
import 'prefs_store.dart';

const Set<String> _secretCacheKeys = {
  'login_token',
  'ics_token',
  'share_token',
  'share_url',
  'pin_hash',
};

/// Recursively strips secret fields before anything is written to or exposed
/// from the read-only cache. `login_token`, `ics_token`, and `share_token`
/// must never reach `SharedPreferences`.
Object? sanitizeJsonForCache(Object? value) {
  if (value is Map) {
    final result = <String, dynamic>{};
    value.forEach((key, entry) {
      final keyString = '$key';
      if (_secretCacheKeys.contains(keyString)) return;
      result[keyString] = sanitizeJsonForCache(entry);
    });
    return result;
  }
  if (value is List) {
    return value.map(sanitizeJsonForCache).toList(growable: false);
  }
  return value;
}

/// Non-secret profile mirror cached for read-only offline startup/display.
class CachedProfile {
  const CachedProfile({
    required this.name,
    required this.monthlyIncome,
    required this.theme,
    required this.colorMode,
    required this.remindDays,
    required this.remindHour,
    required this.weeklySummary,
    required this.overdueReminder,
    required this.pinEnabled,
  });

  final String name;
  final int? monthlyIncome;
  final String theme;
  final String colorMode;
  final List<int> remindDays;
  final int remindHour;
  final bool weeklySummary;
  final bool overdueReminder;
  final bool pinEnabled;

  factory CachedProfile.fromUser(User user) => CachedProfile(
        name: user.name,
        monthlyIncome: user.monthlyIncome,
        theme: user.theme,
        colorMode: user.colorMode,
        remindDays: List<int>.unmodifiable(user.remindDays),
        remindHour: user.remindHour,
        weeklySummary: user.weeklySummary,
        overdueReminder: user.overdueReminder,
        pinEnabled: user.pinEnabled,
      );

  factory CachedProfile.fromJson(Map<String, dynamic> json) {
    final rawDays = json['remind_days'];
    final days = rawDays is List
        ? rawDays.whereType<int>().toList(growable: false)
        : const <int>[3, 1, 0];
    final rawIncome = json['monthly_income'];
    return CachedProfile(
      name: json['name'] is String ? json['name'] as String : '',
      monthlyIncome: rawIncome is int ? rawIncome : null,
      theme: json['theme'] is String ? json['theme'] as String : 'navy',
      colorMode:
          json['color_mode'] is String ? json['color_mode'] as String : 'auto',
      remindDays: days,
      remindHour: json['remind_hour'] is int ? json['remind_hour'] as int : 9,
      weeklySummary:
          json['weekly_summary'] is bool ? json['weekly_summary'] as bool : true,
      overdueReminder:
          json['overdue_reminder'] is bool ? json['overdue_reminder'] as bool : true,
      pinEnabled: json['pin_enabled'] is bool ? json['pin_enabled'] as bool : false,
    );
  }

  Map<String, dynamic> toJson() => <String, dynamic>{
        'name': name,
        'monthly_income': monthlyIncome,
        'theme': theme,
        'color_mode': colorMode,
        'remind_days': remindDays,
        'remind_hour': remindHour,
        'weekly_summary': weeklySummary,
        'overdue_reminder': overdueReminder,
        'pin_enabled': pinEnabled,
      };

  User toUser() => User(
        id: 0,
        telegramId: 0,
        chatId: 0,
        name: name,
        monthlyIncome: monthlyIncome,
        remindDays: List<int>.unmodifiable(remindDays),
        remindHour: remindHour,
        weeklySummary: weeklySummary,
        theme: theme,
        colorMode: colorMode,
        icsToken: '',
        loginToken: '',
        overdueReminder: overdueReminder,
        pinEnabled: pinEnabled,
        createdAt: DateTime.utc(1970),
      );
}

class CachedPlansSnapshot {
  const CachedPlansSnapshot({
    required this.plans,
    required this.installments,
    required this.cachedAt,
  });

  final List<Plan> plans;
  final List<Installment> installments;
  final DateTime cachedAt;
}

/// Safe read-only offline cache persisted through [PrefsStore].
///
/// Writes are explicitly allowlisted and recursively stripped of secrets.
/// Tokens (`login_token`, `ics_token`, `share_token`) are never persisted.
class OfflineCache {
  OfflineCache(this._prefs);

  final PrefsStore _prefs;

  static const String profileKey = 'profile';
  static const String plansKey = 'plans';

  Future<void> writeProfile(User user) async {
    final payload = sanitizeJsonForCache(CachedProfile.fromUser(user).toJson());
    await _prefs.writeCache(profileKey, jsonEncode(payload));
  }

  CachedProfile? readProfile() {
    final raw = _prefs.readCache(profileKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is! Map) return null;
      final sanitized = sanitizeJsonForCache(decoded);
      if (sanitized is! Map) return null;
      return CachedProfile.fromJson(Map<String, dynamic>.from(sanitized));
    } catch (_) {
      return null;
    }
  }

  Future<void> writePlans({
    required List<Plan> plans,
    required List<Installment> installments,
  }) async {
    final payload = sanitizeJsonForCache(<String, dynamic>{
      'cached_at': DateTime.now().toUtc().toIso8601String(),
      'plans': plans.map(_planToCacheMap).toList(growable: false),
      'installments':
          installments.map(_installmentToCacheMap).toList(growable: false),
    });
    await _prefs.writeCache(plansKey, jsonEncode(payload));
  }

  CachedPlansSnapshot? readPlans() {
    final raw = _prefs.readCache(plansKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = sanitizeJsonForCache(jsonDecode(raw));
      if (decoded is! Map) return null;
      final rawPlans = decoded['plans'];
      final rawInstallments = decoded['installments'];
      if (rawPlans is! List) return null;
      final plans = rawPlans
          .whereType<Map>()
          .map((item) => Plan.fromJson(Map<String, dynamic>.from(item)))
          .toList(growable: false);
      final installments = rawInstallments is List
          ? rawInstallments
              .whereType<Map>()
              .map((item) =>
                  Installment.fromJson(Map<String, dynamic>.from(item)))
              .toList(growable: false)
          : const <Installment>[];
      final rawCachedAt = decoded['cached_at'];
      final cachedAt = rawCachedAt is String
          ? (DateTime.tryParse(rawCachedAt)?.toUtc() ?? DateTime.utc(1970))
          : DateTime.utc(1970);
      return CachedPlansSnapshot(
        plans: plans,
        installments: installments,
        cachedAt: cachedAt,
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> clear() => _prefs.clearAllCache();

  Map<String, dynamic> _planToCacheMap(Plan plan) => <String, dynamic>{
        'id': plan.id,
        'user_id': plan.userId,
        'title': plan.title,
        'provider': plan.provider,
        'plan_type': plan.planType.apiValue,
        'sayadi_id': plan.sayadiId,
        'recipient_name': plan.recipientName,
        'payment_info': plan.paymentInfo,
        'installment_count': plan.installmentCount,
        'first_due_date': plan.firstDueDate,
        'interval_months': plan.intervalMonths,
        'default_amount': plan.defaultAmount,
        'note': plan.note,
        'archived': plan.archived,
        'created_at': plan.createdAt.toUtc().toIso8601String(),
        'access_role': plan.accessRole.apiValue,
        'share_ratio': plan.shareRatio,
        'owner_name': plan.ownerName,
      };

  Map<String, dynamic> _installmentToCacheMap(Installment installment) =>
      <String, dynamic>{
        'id': installment.id,
        'plan_id': installment.planId,
        'due_date': installment.dueDate,
        'amount': installment.amount,
        'paid_at': installment.paidAt?.toUtc().toIso8601String(),
        'snoozed_until': installment.snoozedUntil?.toUtc().toIso8601String(),
        'plan_title': installment.planTitle,
        'provider': installment.provider,
        'archived': installment.archived,
        'receipt_note': installment.receiptNote,
        'receipt_file_id': installment.receiptFileId,
        'has_receipt': installment.hasReceipt,
      };
}
