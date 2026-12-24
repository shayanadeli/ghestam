import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/api/api_client.dart';
import 'package:ghestam_mobile/core/api/api_error.dart';
import 'package:ghestam_mobile/data/models/plan.dart';
import 'package:ghestam_mobile/data/models/plan_share.dart';
import 'package:ghestam_mobile/data/repositories/shares_repository.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

http.Response _jsonResponse(Object body, int status) => http.Response(
      jsonEncode(body),
      status,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );

Map<String, dynamic> _shareJson({
  int id = 3,
  int planId = 7,
  int? memberUserId,
  String? memberName,
  String memberLabel = 'همسر',
  double shareRatio = 0.5,
  String role = 'viewer',
  bool includeToken = true,
}) =>
    <String, dynamic>{
      'id': id,
      'plan_id': planId,
      'member_user_id': memberUserId,
      'member_name': memberName,
      'member_label': memberLabel,
      'share_ratio': shareRatio,
      'role': role,
      'created_at': '2026-12-20T10:00:00.000Z',
      if (includeToken) 'share_token': 'tok_123',
      if (includeToken)
        'share_url':
            'https://ghestam.wandering-queen-6be1.workers.dev/share/tok_123',
    };

Map<String, dynamic> _planJson({
  int id = 7,
  String accessRole = 'editor',
  double shareRatio = 0.5,
  String? ownerName = 'سارا',
}) =>
    <String, dynamic>{
      'id': id,
      'user_id': 11,
      'title': 'خرید قسطی لپ‌تاپ',
      'provider': 'store',
      'plan_type': 'installment',
      'sayadi_id': '',
      'recipient_name': '',
      'payment_info': '',
      'installment_count': 4,
      'first_due_date': '2026-12-23',
      'interval_months': 1,
      'default_amount': 3500000,
      'note': '',
      'archived': false,
      'created_at': '2026-12-03T00:47:23.000Z',
      'access_role': accessRole,
      'share_ratio': shareRatio,
      'owner_name': ownerName,
    };

void main() {
  group('SharesRepository.fetchShares', () {
    test('GETs owner shares with token and link intact', () async {
      late http.Request captured;
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          return _jsonResponse({
            'shares': [
              _shareJson(
                id: 4,
                role: 'editor',
                shareRatio: 0.4,
                memberLabel: 'برادر',
              ),
            ],
          }, 200);
        }),
        baseUrl: 'https://example.test',
      );

      final shares = await SharesRepository(client: api).fetchShares(7);

      expect(captured.method, 'GET');
      expect(
        captured.url.toString(),
        'https://example.test/api/plans/7/shares',
      );
      expect(shares, hasLength(1));
      expect(shares.single.id, 4);
      expect(shares.single.role, ShareRole.editor);
      expect(shares.single.shareRatio, 0.4);
      expect(shares.single.memberLabel, 'برادر');
      expect(shares.single.shareToken, 'tok_123');
      expect(shares.single.shareUrl, contains('/share/tok_123'));
      expect(shares.single.isClaimed, isFalse);
    });

    test('parses editor-stripped shares with missing token/link', () async {
      late http.Request captured;
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          return _jsonResponse({
            'shares': [
              _shareJson(
                id: 5,
                memberUserId: 22,
                memberName: 'علی',
                includeToken: false,
              ),
            ],
          }, 200);
        }),
        baseUrl: 'https://example.test',
      );

      final shares = await SharesRepository(client: api).fetchShares(7);

      expect(captured.method, 'GET');
      expect(shares.single.memberUserId, 22);
      expect(shares.single.memberName, 'علی');
      expect(shares.single.shareToken, isNull);
      expect(shares.single.shareUrl, isNull);
      expect(shares.single.isClaimed, isTrue);
    });

    test('returns empty list for malformed or missing shares array', () async {
      final api = ApiClient(
        client: MockClient((_) async => _jsonResponse({'shares': 'nope'}, 200)),
        baseUrl: 'https://example.test',
      );
      expect(await SharesRepository(client: api).fetchShares(7), isEmpty);
    });
  });

  group('SharesRepository.createShare', () {
    test('POSTs validated payload and parses nested share response', () async {
      late http.Request captured;
      late Map<String, dynamic> body;
      final share = _shareJson(
        id: 9,
        role: 'editor',
        shareRatio: 0.35,
        memberLabel: 'خواهر',
      );
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          body = jsonDecode(request.body) as Map<String, dynamic>;
          return _jsonResponse({
            ...share,
            'share': share,
          }, 201);
        }),
        baseUrl: 'https://example.test',
      );

      final created = await SharesRepository(client: api).createShare(
        7,
        memberLabel: '  خواهر  ',
        shareRatio: 0.35,
        role: ShareRole.editor,
      );

      expect(captured.method, 'POST');
      expect(
        captured.url.toString(),
        'https://example.test/api/plans/7/shares',
      );
      expect(body, {
        'member_label': 'خواهر',
        'share_ratio': 0.35,
        'role': 'editor',
      });
      expect(created.id, 9);
      expect(created.memberLabel, 'خواهر');
      expect(created.shareRatio, 0.35);
      expect(created.role, ShareRole.editor);
      expect(created.shareToken, 'tok_123');
      expect(created.shareUrl, contains('/share/tok_123'));
    });

    test('parses top-level share payload when nested share is absent',
        () async {
      final topLevel = _shareJson(
        id: 10,
        shareRatio: 0.6,
        role: 'viewer',
        memberLabel: 'پدر',
      );
      final api = ApiClient(
        client: MockClient((_) async => _jsonResponse(topLevel, 201)),
        baseUrl: 'https://example.test',
      );

      final created = await SharesRepository(client: api).createShare(
        7,
        memberLabel: 'پدر',
        shareRatio: 0.6,
      );

      expect(created.id, 10);
      expect(created.memberLabel, 'پدر');
      expect(created.shareRatio, 0.6);
      expect(created.role, ShareRole.viewer);
    });

    test('rejects invalid label, ratio, and role inputs before sending',
        () async {
      var requests = 0;
      final api = ApiClient(
        client: MockClient((_) async {
          requests++;
          return _jsonResponse(const {}, 201);
        }),
        baseUrl: 'https://example.test',
      );
      final repo = SharesRepository(client: api);

      expect(
        () => repo.createShare(7, memberLabel: 'x' * 121),
        throwsArgumentError,
      );
      expect(() => repo.createShare(7, shareRatio: -0.01), throwsArgumentError);
      expect(() => repo.createShare(7, shareRatio: 1.01), throwsArgumentError);
      expect(
        () => repo.createShare(7, shareRatio: double.nan),
        throwsArgumentError,
      );
      expect(
        () => SharesRepository.buildCreateSharePayload(memberLabel: '  ok  '),
        returnsNormally,
      );
      expect(requests, 0);
    });
  });

  group('SharesRepository.revokeShare', () {
    test('DELETEs the share endpoint and accepts ok response', () async {
      late http.Request captured;
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          return _jsonResponse({'ok': true}, 200);
        }),
        baseUrl: 'https://example.test',
      );

      await SharesRepository(client: api).revokeShare(7, 9);

      expect(captured.method, 'DELETE');
      expect(
        captured.url.toString(),
        'https://example.test/api/plans/7/shares/9',
      );
    });
  });

  group('SharesRepository.acceptShare', () {
    test('POSTs accept and parses 200 with already_member true', () async {
      late http.Request captured;
      final api = ApiClient(
        client: MockClient((request) async {
          captured = request;
          return _jsonResponse({
            'share': _shareJson(
              id: 5,
              memberUserId: 22,
              memberName: 'علی',
              includeToken: false,
            ),
            'plan': _planJson(accessRole: 'editor'),
            'already_member': true,
          }, 200);
        }),
        baseUrl: 'https://example.test',
      );

      final result = await SharesRepository(client: api).acceptShare('tok_123');

      expect(captured.method, 'POST');
      expect(
        captured.url.toString(),
        'https://example.test/api/shares/tok_123/accept',
      );
      expect(result.alreadyMember, isTrue);
      expect(result.share.memberUserId, 22);
      expect(result.share.shareToken, isNull);
      expect(result.plan.title, 'خرید قسطی لپ‌تاپ');
      expect(result.plan.accessRole, PlanRole.editor);
      expect(result.plan.ownerName, 'سارا');
      expect(result.plan.shareRatio, 0.5);
    });

    test('parses 200 without already_member as new membership', () async {
      final api = ApiClient(
        client: MockClient((_) async => _jsonResponse({
              'share': _shareJson(includeToken: false),
              'plan': _planJson(),
            }, 200)),
        baseUrl: 'https://example.test',
      );

      final result = await SharesRepository(client: api).acceptShare('tok');
      expect(result.alreadyMember, isFalse);
    });

    test('surfaces 404 NOT_FOUND as ApiError', () async {
      final api = ApiClient(
        client: MockClient((_) async => _jsonResponse({
              'error': 'لینک اشتراک پیدا نشد.',
              'code': 'NOT_FOUND',
            }, 404)),
        baseUrl: 'https://example.test',
      );

      await expectLater(
        SharesRepository(client: api).acceptShare('missing'),
        throwsA(
          isA<ApiError>()
              .having((e) => e.httpStatus, 'httpStatus', 404)
              .having((e) => e.code, 'code', ApiErrorCodes.notFound)
              .having(
                (e) => e.message,
                'message',
                'لینک اشتراک پیدا نشد.',
              ),
        ),
      );
    });

    test('surfaces 409 CONFLICT as ApiError', () async {
      final api = ApiClient(
        client: MockClient((_) async => _jsonResponse({
              'error': 'این لینک اشتراک قبلاً توسط کاربر دیگری استفاده شده است.',
              'code': 'CONFLICT',
            }, 409)),
        baseUrl: 'https://example.test',
      );

      await expectLater(
        SharesRepository(client: api).acceptShare('used'),
        throwsA(
          isA<ApiError>()
              .having((e) => e.httpStatus, 'httpStatus', 409)
              .having((e) => e.code, 'code', ApiErrorCodes.conflict),
        ),
      );
    });

    test('rejects empty tokens locally without sending a request', () async {
      var requests = 0;
      final api = ApiClient(
        client: MockClient((_) async {
          requests++;
          return _jsonResponse(const {}, 200);
        }),
        baseUrl: 'https://example.test',
      );

      await expectLater(
        SharesRepository(client: api).acceptShare('   '),
        throwsA(
          isA<ApiError>()
              .having((e) => e.httpStatus, 'httpStatus', 404)
              .having((e) => e.code, 'code', ApiErrorCodes.notFound),
        ),
      );
      expect(requests, 0);
    });
  });
}
