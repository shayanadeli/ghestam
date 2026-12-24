import 'json_helpers.dart';

/// `User` JSON shape from `docs/API_CONTRACT.md` §3.1.
/// Never contains `pin_hash`. `login_token` and `ics_token` are secrets:
/// keep them in memory only, mask in UI, and never log or cache them.
class User {
  const User({
    required this.id,
    required this.telegramId,
    required this.chatId,
    required this.name,
    required this.monthlyIncome,
    required this.remindDays,
    required this.remindHour,
    required this.weeklySummary,
    required this.theme,
    required this.colorMode,
    required this.icsToken,
    required this.loginToken,
    required this.overdueReminder,
    required this.pinEnabled,
    required this.createdAt,
  });

  final int id;
  final int telegramId;
  final int chatId;
  final String name;
  final int? monthlyIncome;
  final List<int> remindDays;
  final int remindHour;
  final bool weeklySummary;
  final String theme;
  final String colorMode;
  final String icsToken;
  final String loginToken;
  final bool overdueReminder;
  final bool pinEnabled;
  final DateTime createdAt;

  User copyWith({
    String? name,
    int? monthlyIncome,
    bool clearMonthlyIncome = false,
    List<int>? remindDays,
    int? remindHour,
    bool? weeklySummary,
    String? theme,
    String? colorMode,
    String? icsToken,
    String? loginToken,
    bool? overdueReminder,
    bool? pinEnabled,
  }) {
    return User(
      id: id,
      telegramId: telegramId,
      chatId: chatId,
      name: name ?? this.name,
      monthlyIncome: clearMonthlyIncome
          ? null
          : (monthlyIncome ?? this.monthlyIncome),
      remindDays: remindDays ?? this.remindDays,
      remindHour: remindHour ?? this.remindHour,
      weeklySummary: weeklySummary ?? this.weeklySummary,
      theme: theme ?? this.theme,
      colorMode: colorMode ?? this.colorMode,
      icsToken: icsToken ?? this.icsToken,
      loginToken: loginToken ?? this.loginToken,
      overdueReminder: overdueReminder ?? this.overdueReminder,
      pinEnabled: pinEnabled ?? this.pinEnabled,
      createdAt: createdAt,
    );
  }

  factory User.fromJson(Map<String, dynamic> json) {
    final rawRemindDays = json['remind_days'];
    final remindDays = rawRemindDays is List
        ? rawRemindDays
            .map(asIntOrNull)
            .whereType<int>()
            .toList(growable: false)
        : const <int>[3, 1, 0];

    return User(
      id: asInt(json['id']),
      telegramId: asInt(json['telegram_id']),
      chatId: asInt(json['chat_id']),
      name: asString(json['name']),
      monthlyIncome: asIntOrNull(json['monthly_income']),
      remindDays: remindDays,
      remindHour: asInt(json['remind_hour'], fallback: 9),
      weeklySummary: asBool(json['weekly_summary'], fallback: true),
      theme: asString(json['theme'], fallback: 'navy'),
      colorMode: asString(json['color_mode'], fallback: 'auto'),
      icsToken: asString(json['ics_token']),
      loginToken: asString(json['login_token']),
      overdueReminder: asBool(json['overdue_reminder'], fallback: true),
      pinEnabled: asBool(json['pin_enabled']),
      createdAt:
          parseUtcTimestampOrNull(json['created_at']) ?? DateTime.utc(1970),
    );
  }

  @override
  String toString() => 'User(id: $id, name: $name)';
}
