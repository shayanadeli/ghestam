import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/api/api_client.dart';
import 'package:ghestam_mobile/data/repositories/plans_repository.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

http.Response _jsonResponse(Object body, int status) => http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );

Map<String, dynamic> _planJson({
  int id = 1,
  String planType = 'installment',
  String accessRole = 'owner',
  bool archived = false,
}) =>
    <String, dynamic>{
      'id': id,
      'user_id': 7,
      'title': 'خرید قسطی گوشی',
      'provider': 'store',
      'plan_type': planType,
      'sayadi_id': '',
      'recipient_name': '',
      'payment_info': '',
      'installment_count': 4,
      'first_due_date': '2026-12-23',
      'interval_months': 1,
      'default_amount': 3500000,
      'note': '',
      'archived': archived,
      'created_at': '2026-12-03T00:47:23.000Z',
      'access_role': accessRole,
      'share_ratio': 1,
      'owner_name': null,
    };

Map<String, dynamic> _installmentJson({
  int id = 10,
  int planId = 1,
  String dueDate = '2026-12-23',
  int amount = 3500000,
  bool paid = false,
}) =>
    <String, dynamic>{
      'id': id,
      'plan_id': planId,
      'due_date': dueDate,
      'amount': amount,
      'paid_at': paid ? '2026-12-20T10:00:00.000Z' : null,
      'snoozed_until': null,
      'plan_title': 'خرید قسطی گوشی',
      'provider': 'store',
      'archived': false,
      'receipt_note': '',
      'receipt_file_id': null,
      'has_receipt': false,
    };

void main() {
  group('PlansRepository.fetchPlans', () {
    test('GET /api/plans parses plans and installments', () async {
      late http.Request captured;
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          return _jsonResponse({
            'plans': [_planJson()],
            'installments': [_installmentJson()],
          }, 200);
        }),
        baseUrl: 'https://example.test',
      );

      final result = await PlansRepository(client: api).fetchPlans();

      expect(captured.method, 'GET');
      expect(captured.url.toString(), 'https://example.test/api/plans');
      expect(result.plans, hasLength(1));
      expect(result.plans.first.title, 'خرید قسطی گوشی');
      expect(result.installments, hasLength(1));
      expect(result.installments.first.amount, 3500000);
      expect(result.installments.first.isPaid, isFalse);
    });
  });

  group('PlansRepository.createPlan', () {
    test('installment create sends next_due_date and all installment fields',
        () async {
      late Map<String, dynamic> body;
      final api = ApiClient(
        client: MockClient((request) async {
          body = jsonDecode(request.body)
              as Map<String, dynamic>;
          return _jsonResponse({
            'planId': 42,
            'plans': [_planJson(id: 42)],
            'installments': [
              _installmentJson(id: 100, planId: 42),
            ],
          }, 201);
        }),
        baseUrl: 'https://example.test',
      );

      final result = await PlansRepository(client: api).createPlan({
        'title': '  گوشی  ',
        'provider': 'digipay',
        'plan_type': 'installment',
        'next_due_date': '2026-12-23',
        'default_amount': 2000000,
        'installment_count': 4,
        'paid_count': 1,
        'interval_months': 2,
        'remaining_amounts': [1500000, 1600000, 1700000],
        'note': '  یادداشت ',
        'sayadi_id': '',
        'recipient_name': '',
        'payment_info': 'IR00',
      });

      expect(result.planId, 42);
      expect(result.plans.single.id, 42);
      expect(body['next_due_date'], '2026-12-23');
      expect(body.containsKey('first_due_date'), isFalse);
      expect(body['title'], 'گوشی');
      expect(body['note'], 'یادداشت');
      expect(body['plan_type'], 'installment');
      expect(body['provider'], 'digipay');
      expect(body['default_amount'], 2000000);
      expect(body['installment_count'], 4);
      expect(body['paid_count'], 1);
      expect(body['interval_months'], 2);
      expect(body['remaining_amounts'], [1500000, 1600000, 1700000]);
      expect(body['default_amount'], isA<int>());
      expect(body['installment_count'], isA<int>());
      expect(body['paid_count'], isA<int>());
      expect(body['interval_months'], isA<int>());
      for (final value in body.values) {
        expect(value, isNotNull);
      }
    });

    test('check create accepts only contract fields and omits installment ones',
        () async {
      late Map<String, dynamic> body;
      final api = ApiClient(
        client: MockClient((request) async {
          body = jsonDecode(request.body)
              as Map<String, dynamic>;
          return _jsonResponse({
            'planId': 5,
            'plans': [_planJson(id: 5, planType: 'check')],
            'installments': [
              _installmentJson(id: 50, planId: 5, amount: 50000000),
            ],
          }, 201);
        }),
        baseUrl: 'https://example.test',
      );

      await PlansRepository(client: api).createPlan({
        'title': 'چک صیادی',
        'provider': 'not_a_real_provider',
        'plan_type': 'check',
        'next_due_date': '2027-01-01',
        'default_amount': 50000000,
        'installment_count': 12,
        'paid_count': 2,
        'interval_months': 3,
        'remaining_amounts': [1, 2],
        'sayadi_id': '1234567890123456',
        'recipient_name': 'آقای الف',
        'payment_info': 'IR123',
      });

      expect(body['plan_type'], 'check');
      expect(body['provider'], 'other');
      expect(body.containsKey('installment_count'), isFalse);
      expect(body.containsKey('paid_count'), isFalse);
      expect(body.containsKey('interval_months'), isFalse);
      expect(body.containsKey('remaining_amounts'), isFalse);
      expect(body['sayadi_id'], '1234567890123456');
      expect(body['recipient_name'], 'آقای الف');
      expect(body['next_due_date'], '2027-01-01');
    });

    test('single create omits installment fields and does not send paid_count',
        () async {
      late Map<String, dynamic> body;
      final api = ApiClient(
        client: MockClient((request) async {
          body = jsonDecode(request.body)
              as Map<String, dynamic>;
          return _jsonResponse({
            'planId': 6,
            'plans': [_planJson(id: 6, planType: 'single')],
            'installments': const [],
          }, 201);
        }),
        baseUrl: 'https://example.test',
      );

      await PlansRepository(client: api).createPlan({
        'title': 'بدهی',
        'plan_type': 'single',
        'first_due_date': '2026-12-30',
        'default_amount': 900000,
        'remaining_amounts': [100],
      });

      expect(body['plan_type'], 'single');
      expect(body['next_due_date'], '2026-12-30');
      expect(body.containsKey('first_due_date'), isFalse);
      expect(body.containsKey('installment_count'), isFalse);
      expect(body.containsKey('paid_count'), isFalse);
      expect(body.containsKey('interval_months'), isFalse);
      expect(body.containsKey('remaining_amounts'), isFalse);
    });

    test('rejects invalid payloads before sending any request', () async {
      var requests = 0;
      final api = ApiClient(
        client: MockClient((_) async {
          requests++;
          return _jsonResponse(const {}, 201);
        }),
        baseUrl: 'https://example.test',
      );
      final repo = PlansRepository(client: api);

      expect(
        () => repo.createPlan({
          'title': '',
          'plan_type': 'single',
          'next_due_date': '2026-12-30',
          'default_amount': 100,
        }),
        throwsArgumentError,
      );
      expect(
        () => repo.createPlan({
          'title': 'x',
          'plan_type': 'single',
          'next_due_date': '2026-02-30',
          'default_amount': 100,
        }),
        throwsArgumentError,
      );
      expect(
        () => repo.createPlan({
          'title': 'x',
          'plan_type': 'installment',
          'next_due_date': '2026-12-30',
          'default_amount': 100,
          'installment_count': 2.5,
        }),
        throwsArgumentError,
      );
      expect(
        () => repo.createPlan({
          'title': 'x',
          'plan_type': 'installment',
          'next_due_date': '2026-12-30',
          'default_amount': 100,
          'installment_count': 3,
          'remaining_amounts': [10, -5],
        }),
        throwsArgumentError,
      );
      expect(requests, 0);
    });
  });

  group('PlansRepository.updatePlan', () {
    test('PATCH only forwards accepted fields and installment remaining amounts',
        () async {
      late http.Request captured;
      late Map<String, dynamic> body;
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          body = jsonDecode(request.body)
              as Map<String, dynamic>;
          return _jsonResponse({
            'plans': [_planJson()],
            'installments': [_installmentJson()],
          }, 200);
        }),
        baseUrl: 'https://example.test',
      );

      await PlansRepository(client: api).updatePlan(1, {
        'title': 'جدید',
        'provider': 'car',
        'plan_type': 'installment',
        'note': 'ن',
        'sayadi_id': '',
        'recipient_name': 'ر',
        'payment_info': 'p',
        'archived': true,
        'remaining_amounts': [1200000, 1300000],
        'installment_count': 99,
        'default_amount': 5,
        'next_due_date': '2027-01-01',
        'unexpected': 'ignored',
      });

      expect(captured.method, 'PATCH');
      expect(captured.url.toString(), 'https://example.test/api/plans/1');
      expect(body['title'], 'جدید');
      expect(body['provider'], 'car');
      expect(body['note'], 'ن');
      expect(body['archived'], true);
      expect(body['remaining_amounts'], [1200000, 1300000]);
      expect(body.containsKey('installment_count'), isFalse);
      expect(body.containsKey('default_amount'), isFalse);
      expect(body.containsKey('next_due_date'), isFalse);
      expect(body.containsKey('unexpected'), isFalse);
    });

    test('never sends remaining_amounts for non-installment plans', () async {
      late Map<String, dynamic> body;
      final api = ApiClient(
        client: MockClient((request) async {
          body = jsonDecode(request.body)
              as Map<String, dynamic>;
          return _jsonResponse({
            'plans': [_planJson(planType: 'check')],
            'installments': const [],
          }, 200);
        }),
        baseUrl: 'https://example.test',
      );

      await PlansRepository(client: api).updatePlan(1, {
        'plan_type': 'check',
        'remaining_amounts': [500],
      });

      expect(body, {'plan_type': 'check'});
      expect(body.containsKey('remaining_amounts'), isFalse);
    });
  });

  group('PlansRepository.deletePlan', () {
    test('DELETE /api/plans/:id returns updated lists', () async {
      late http.Request captured;
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          return _jsonResponse({
            'plans': <Object>[],
            'installments': <Object>[],
          }, 200);
        }),
        baseUrl: 'https://example.test',
      );

      final result = await PlansRepository(client: api).deletePlan(9);

      expect(captured.method, 'DELETE');
      expect(captured.url.toString(), 'https://example.test/api/plans/9');
      expect(result.plans, isEmpty);
      expect(result.installments, isEmpty);
    });
  });

  group('PlansRepository.patchInstallment', () {
    test('PATCH sends validated fields and parses completion metadata',
        () async {
      late http.Request captured;
      late Map<String, dynamic> body;
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          body = jsonDecode(request.body)
              as Map<String, dynamic>;
          return _jsonResponse({
            'plans': [_planJson()],
            'installments': [
              _installmentJson(paid: true, dueDate: '2026-12-25', amount: 100),
            ],
            'planCompleted': true,
            'completedPlanTitle': 'خرید قسطی گوشی',
          }, 200);
        }),
        baseUrl: 'https://example.test',
      );

      final result = await PlansRepository(client: api).patchInstallment(
        10,
        {
          'amount': 100,
          'due_date': '2026-12-25',
          'paid': true,
        },
      );

      expect(captured.method, 'PATCH');
      expect(
        captured.url.toString(),
        'https://example.test/api/installments/10',
      );
      expect(body, {'amount': 100, 'due_date': '2026-12-25', 'paid': true});
      expect(result.planCompleted, isTrue);
      expect(result.completedPlanTitle, 'خرید قسطی گوشی');
      expect(result.installments.single.isPaid, isTrue);
    });

    test('rejects invalid amount, date, and paid values', () {
      final repo = PlansRepository(
        client: ApiClient(
          client: MockClient((_) async => _jsonResponse(const {}, 200)),
          baseUrl: 'https://example.test',
        ),
      );

      expect(
        () => repo.patchInstallment(1, {'amount': 0}),
        throwsArgumentError,
      );
      expect(
        () => repo.patchInstallment(1, {'amount': 12.5}),
        throwsArgumentError,
      );
      expect(
        () => repo.patchInstallment(1, {'due_date': '2026/12/25'}),
        throwsArgumentError,
      );
      expect(
        () => repo.patchInstallment(1, {'paid': 'true'}),
        throwsArgumentError,
      );
    });

    test('builds empty body when no fields are provided', () {
      expect(PlansRepository.buildInstallmentPayload(const {}), isEmpty);
      expect(
        PlansRepository.buildInstallmentPayload(const {'receipt_file_id': ''}),
        {'receipt_file_id': null},
      );
    });
  });
}
