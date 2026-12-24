import 'json_helpers.dart';

/// `Installment` JSON shape from `docs/API_CONTRACT.md` §3.3.
class Installment {
  const Installment({
    required this.id,
    required this.planId,
    required this.dueDate,
    required this.amount,
    required this.paidAt,
    required this.snoozedUntil,
    required this.planTitle,
    required this.provider,
    required this.archived,
    required this.receiptNote,
    required this.receiptFileId,
    required this.hasReceipt,
  });

  final int id;
  final int planId;

  /// Date-only Gregorian `YYYY-MM-DD`.
  final String dueDate;
  final int amount;
  final DateTime? paidAt;
  final DateTime? snoozedUntil;
  final String planTitle;
  final String provider;
  final bool archived;
  final String receiptNote;

  /// Telegram photo `file_id`; Android never uploads or writes this.
  final String? receiptFileId;

  /// Derived indicator: `receipt_file_id !== null`.
  final bool hasReceipt;

  bool get isPaid => paidAt != null;

  factory Installment.fromJson(Map<String, dynamic> json) {
    final receiptFileId = json['receipt_file_id'] is String &&
            (json['receipt_file_id'] as String).isNotEmpty
        ? json['receipt_file_id'] as String
        : null;
    final serverFlag = json['has_receipt'];
    return Installment(
      id: asInt(json['id']),
      planId: asInt(json['plan_id']),
      dueDate: asString(json['due_date']),
      amount: asInt(json['amount']),
      paidAt: parseUtcTimestampOrNull(json['paid_at']),
      snoozedUntil: parseUtcTimestampOrNull(json['snoozed_until']),
      planTitle: asString(json['plan_title']),
      provider: asString(json['provider'], fallback: 'other'),
      archived: asBool(json['archived']),
      receiptNote: asString(json['receipt_note']),
      receiptFileId: receiptFileId,
      hasReceipt: receiptFileId != null ||
          (serverFlag is bool && serverFlag),
    );
  }

  @override
  String toString() =>
      'Installment(id: $id, planId: $planId, dueDate: $dueDate)';
}
