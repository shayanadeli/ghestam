import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/data/models/analytics.dart';
import 'package:ghestam_mobile/data/models/installment.dart';
import 'package:ghestam_mobile/data/models/plan.dart';
import 'package:ghestam_mobile/features/analytics/analytics_engine.dart';
import 'package:ghestam_mobile/features/analytics/jalali_math.dart';

const int _income = 10000000;

String _monthKeyOf(String iso) => jalaliMonthKeyForIso(iso);

Plan _plan({
  required int id,
  required String title,
  required int defaultAmount,
  bool archived = false,
  PlanRole role = PlanRole.owner,
}) =>
    Plan(
      id: id,
      userId: 1,
      title: title,
      provider: 'other',
      planType: PlanType.installment,
      sayadiId: '',
      recipientName: '',
      paymentInfo: '',
      installmentCount: 1,
      firstDueDate: '2026-12-22',
      intervalMonths: 1,
      defaultAmount: defaultAmount,
      note: '',
      archived: archived,
      createdAt: DateTime.utc(2026, 1, 1),
      accessRole: role,
      shareRatio: 1,
      ownerName: role == PlanRole.owner ? null : 'مالک دیگر',
    );

Installment _installment({
  required int id,
  required int planId,
  required String dueDate,
  required int amount,
  DateTime? paidAt,
  bool archived = false,
  String planTitle = 'A',
}) =>
    Installment(
      id: id,
      planId: planId,
      dueDate: dueDate,
      amount: amount,
      paidAt: paidAt,
      snoozedUntil: null,
      planTitle: planTitle,
      provider: 'other',
      archived: archived,
      receiptNote: '',
      receiptFileId: null,
      hasReceipt: false,
    );

void _expectBucket(
  MonthlyLoadBucket bucket, {
  required String monthKey,
  required int total,
  required int installmentCount,
  double? incomeRatio,
  MonthlyLoadStatus? status,
  bool? isRedMonth,
}) {
  expect(bucket.monthKey, monthKey);
  expect(bucket.totalAmount, total);
  expect(bucket.installmentCount, installmentCount);
  if (incomeRatio != null) expect(bucket.incomeRatio, incomeRatio);
  if (status != null) expect(bucket.status, status);
  if (isRedMonth != null) expect(bucket.isRedMonth, isRedMonth);
}

void main() {
  group('buildMonthlyLoad parity', () {
    test('builds 12 Jalali months across rollover and groups installments', () {
      const todayIso = '2026-12-22'; // 1405-10-01
      final months = AnalyticsEngine.buildMonthlyLoad(
        [
          _installment(
            id: 1,
            planId: 1,
            dueDate: '2026-12-22',
            amount: 3000000,
            paidAt: DateTime.utc(2026, 12, 22, 10),
          ),
          _installment(
            id: 2,
            planId: 1,
            dueDate: '2026-12-23',
            amount: 3000000,
          ),
          _installment(
            id: 3,
            planId: 1,
            dueDate: '2027-03-21', // 1406-01-01
            amount: 5000000,
          ),
          _installment(
            id: 4,
            planId: 1,
            dueDate: '2026-09-23', // outside forward window (1405-07)
            amount: 9000000,
          ),
        ],
        20000000,
        todayIso,
      );

      expect(months, hasLength(12));
      final first = months[0];
      expect(first.monthKey, '1405-10');
      expect(first.label, 'دی ۱۴۰۵');
      expect(first.jalaliYear, 1405);
      expect(first.jalaliMonth, 10);
      expect(first.totalAmount, 6000000);
      expect(first.paidAmount, 3000000);
      expect(first.unpaidAmount, 3000000);
      expect(first.installmentCount, 2);
      expect(first.incomeRatio, 0.3);
      expect(first.status, MonthlyLoadStatus.safe);
      expect(first.isRedMonth, isFalse);

      expect(months.map((m) => m.monthKey).toList(), [
        '1405-10',
        '1405-11',
        '1405-12',
        '1406-01',
        '1406-02',
        '1406-03',
        '1406-04',
        '1406-05',
        '1406-06',
        '1406-07',
        '1406-08',
        '1406-09',
      ]);

      final farvardin = months[3];
      expect(farvardin.monthKey, '1406-01');
      expect(farvardin.label, 'فروردین ۱۴۰۶');
      expect(farvardin.jalaliYear, 1406);
      expect(farvardin.jalaliMonth, 1);
      expect(farvardin.totalAmount, 5000000);
      expect(farvardin.paidAmount, 0);
      expect(farvardin.unpaidAmount, 5000000);
      expect(farvardin.installmentCount, 1);
      expect(farvardin.incomeRatio, 0.25);
      expect(farvardin.status, MonthlyLoadStatus.safe);

      expect(
        months.fold<int>(0, (sum, month) => sum + month.totalAmount),
        11000000,
      );
    });

    test('groups leap Esfand 30 and non-leap Esfand 29 correctly', () {
      // 1403 is leap: 2025-03-20 is 1403-12-30; 2025-03-21 is 1404-01-01.
      final leap = AnalyticsEngine.buildMonthlyLoad(
        [
          _installment(
            id: 1,
            planId: 1,
            dueDate: '2025-03-19', // 1403-12-29
            amount: 500000,
          ),
          _installment(
            id: 2,
            planId: 1,
            dueDate: '2025-03-20', // 1403-12-30
            amount: 1000000,
          ),
          _installment(
            id: 3,
            planId: 1,
            dueDate: '2025-03-21', // 1404-01-01
            amount: 2000000,
          ),
        ],
        _income,
        '2025-03-01',
        monthCount: 4,
      );
      expect(leap[0].monthKey, '1403-12');
      _expectBucket(
        leap[0],
        monthKey: '1403-12',
        total: 1500000,
        installmentCount: 2,
      );
      expect(leap[1].monthKey, '1404-01');
      _expectBucket(
        leap[1],
        monthKey: '1404-01',
        total: 2000000,
        installmentCount: 1,
      );

      // 1404 is common: 2026-03-20 is 1404-12-29; 2026-03-21 is 1405-01-01.
      final common = AnalyticsEngine.buildMonthlyLoad(
        [
          _installment(
            id: 1,
            planId: 1,
            dueDate: '2026-03-19', // 1404-12-28
            amount: 700000,
          ),
          _installment(
            id: 2,
            planId: 1,
            dueDate: '2026-03-20', // 1404-12-29
            amount: 800000,
          ),
          _installment(
            id: 3,
            planId: 1,
            dueDate: '2026-03-21', // 1405-01-01
            amount: 900000,
          ),
        ],
        _income,
        '2026-02-20',
        monthCount: 4,
      );
      expect(common[0].monthKey, '1404-12');
      _expectBucket(
        common[0],
        monthKey: '1404-12',
        total: 1500000,
        installmentCount: 2,
      );
      expect(common[1].monthKey, '1405-01');
      _expectBucket(
        common[1],
        monthKey: '1405-01',
        total: 900000,
        installmentCount: 1,
      );
    });

    test('classifies exact 0.35 and 0.50 boundaries and red months', () {
      final months = AnalyticsEngine.buildMonthlyLoad(
        [
          _installment(
            id: 1,
            planId: 1,
            dueDate: jalaliToGregorianIso(1405, 10, 1),
            amount: 3499000, // 0.3499 safe
          ),
          _installment(
            id: 2,
            planId: 1,
            dueDate: jalaliToGregorianIso(1405, 11, 1),
            amount: 3500000, // 0.35 warning
          ),
          _installment(
            id: 3,
            planId: 1,
            dueDate: jalaliToGregorianIso(1405, 12, 1),
            amount: 5000000, // 0.50 warning
          ),
          _installment(
            id: 4,
            planId: 1,
            dueDate: jalaliToGregorianIso(1406, 1, 1),
            amount: 5001000, // 0.5001 danger/red
          ),
        ],
        _income,
        jalaliToGregorianIso(1405, 10, 1),
        monthCount: 4,
      );

      expect(AnalyticsEngine.warningThreshold, 0.35);
      expect(AnalyticsEngine.redMonthThreshold, 0.5);

      expect(months[0].incomeRatio, 0.3499);
      expect(months[0].status, MonthlyLoadStatus.safe);
      expect(months[0].isRedMonth, isFalse);

      expect(months[1].incomeRatio, 0.35);
      expect(months[1].status, MonthlyLoadStatus.warning);
      expect(months[1].isRedMonth, isFalse);

      expect(months[2].incomeRatio, 0.5);
      expect(months[2].status, MonthlyLoadStatus.warning);
      expect(months[2].isRedMonth, isFalse);

      expect(months[3].incomeRatio, 0.5001);
      expect(months[3].status, MonthlyLoadStatus.danger);
      expect(months[3].isRedMonth, isTrue);
    });

    test('rounds income_ratio to 4 decimals', () {
      final months = AnalyticsEngine.buildMonthlyLoad(
        [
          _installment(
            id: 1,
            planId: 1,
            dueDate: '2026-12-22',
            amount: 1000000,
          ),
        ],
        3000000,
        '2026-12-22',
        monthCount: 1,
      );
      expect(months[0].incomeRatio, 0.3333);
      expect(months[0].status, MonthlyLoadStatus.safe);
    });

    test('handles null and non-positive income without ratios or red months',
        () {
      for (final income in <int?>[null, 0, -100]) {
        final months = AnalyticsEngine.buildMonthlyLoad(
          [
            _installment(
              id: 1,
              planId: 1,
              dueDate: '2026-12-22',
              amount: 50000000,
            ),
          ],
          income,
          '2026-12-22',
          monthCount: 2,
        );
        expect(months[0].totalAmount, 50000000);
        expect(months[0].incomeRatio, isNull);
        expect(months[0].status, MonthlyLoadStatus.safe);
        expect(months[0].isRedMonth, isFalse);

        expect(months[1].totalAmount, 0);
        expect(months[1].incomeRatio, isNull);
        expect(months[1].status, MonthlyLoadStatus.safe);
        expect(months[1].isRedMonth, isFalse);
      }
    });
  });

  group('calculateDebtFreedom parity', () {
    test('summarizes countdown, progress and grouped relief milestones', () {
      final plans = [
        _plan(id: 1, title: 'A', defaultAmount: 3000000),
        _plan(id: 2, title: 'B', defaultAmount: 2000000),
        _plan(id: 3, title: 'C', defaultAmount: 1000000),
        _plan(
          id: 4,
          title: 'Archived',
          defaultAmount: 9000000,
          archived: true,
        ),
      ];
      final installments = [
        _installment(
          id: 1,
          planId: 1,
          dueDate: '2026-11-22',
          amount: 1000000,
          paidAt: DateTime.utc(2026, 11, 22, 8),
          planTitle: 'A',
        ),
        _installment(
          id: 2,
          planId: 1,
          dueDate: '2027-01-21',
          amount: 1000000,
          planTitle: 'A',
        ),
        _installment(
          id: 3,
          planId: 1,
          dueDate: '2027-02-20', // final: 1405-12
          amount: 1000000,
          planTitle: 'A',
        ),
        _installment(
          id: 4,
          planId: 2,
          dueDate: '2026-12-22',
          amount: 500000,
          paidAt: DateTime.utc(2026, 12, 22, 8),
          planTitle: 'B',
        ),
        _installment(
          id: 5,
          planId: 2,
          dueDate: '2027-02-20', // final: 1405-12
          amount: 500000,
          planTitle: 'B',
        ),
        _installment(
          id: 6,
          planId: 3,
          dueDate: '2027-03-21', // final: 1406-01
          amount: 1000000,
          planTitle: 'C',
        ),
        _installment(
          id: 7,
          planId: 4,
          dueDate: '2027-03-21',
          amount: 9000000,
          planTitle: 'Archived',
        ),
      ];

      final freedom = AnalyticsEngine.calculateDebtFreedom(
        plans,
        installments,
        '2026-12-22',
      );

      expect(freedom.isDebtFree, isFalse);
      expect(freedom.debtFreeDate, '2027-03-21');
      expect(freedom.debtFreeJalali, '۱ فروردین ۱۴۰۶');
      expect(freedom.daysRemaining, 89);
      expect(freedom.totalPaidDebt, 1500000);
      expect(freedom.totalRemainingDebt, 3500000);
      expect(freedom.progressPercent, 30);

      expect(freedom.reliefMilestones, hasLength(2));
      final first = freedom.reliefMilestones[0];
      expect(first.monthKey, '1406-01');
      expect(first.label, 'فروردین ۱۴۰۶');
      expect(first.freedAmount, 5000000);
      expect(first.finishedPlanTitles, ['A', 'B']);

      final second = freedom.reliefMilestones[1];
      expect(second.monthKey, '1406-02');
      expect(second.label, 'اردیبهشت ۱۴۰۶');
      expect(second.freedAmount, 1000000);
      expect(second.finishedPlanTitles, ['C']);

      expect(freedom.nextRelief, isNotNull);
      expect(freedom.nextRelief!.monthKey, '1406-01');
      expect(freedom.nextRelief!.label, 'فروردین ۱۴۰۶');
      expect(freedom.nextRelief!.freedAmount, 5000000);
      expect(freedom.nextRelief!.finishedPlanTitles, ['A', 'B']);
    });

    test('reports debt-free when no active plan has unpaid installments', () {
      final plans = [
        _plan(id: 1, title: 'Paid off', defaultAmount: 2000000),
      ];
      final installments = [
        _installment(
          id: 1,
          planId: 1,
          dueDate: '2026-11-22',
          amount: 2000000,
          paidAt: DateTime.utc(2026, 11, 22, 8),
          planTitle: 'Paid off',
        ),
      ];
      final freedom = AnalyticsEngine.calculateDebtFreedom(
        plans,
        installments,
        '2026-12-22',
      );
      expect(freedom.isDebtFree, isTrue);
      expect(freedom.debtFreeDate, isNull);
      expect(freedom.debtFreeJalali, isNull);
      expect(freedom.daysRemaining, 0);
      expect(freedom.totalRemainingDebt, 0);
      expect(freedom.totalPaidDebt, 2000000);
      expect(freedom.progressPercent, 100);
      expect(freedom.nextRelief, isNull);
      expect(freedom.reliefMilestones, isEmpty);

      final empty = AnalyticsEngine.calculateDebtFreedom(
        const [],
        const [],
        '2026-12-22',
      );
      expect(empty.isDebtFree, isTrue);
      expect(empty.totalRemainingDebt, 0);
      expect(empty.progressPercent, 100);
    });

    test('clamps overdue unpaid debt countdown to zero days remaining', () {
      final plans = [
        _plan(id: 1, title: 'Overdue', defaultAmount: 1000000),
      ];
      final installments = [
        _installment(
          id: 1,
          planId: 1,
          dueDate: '2026-12-01',
          amount: 1000000,
          planTitle: 'Overdue',
        ),
      ];
      final freedom = AnalyticsEngine.calculateDebtFreedom(
        plans,
        installments,
        '2026-12-22',
      );
      expect(freedom.isDebtFree, isFalse);
      expect(freedom.daysRemaining, 0);
      // Relief month (1405-10) equals current month, so it stays upcoming.
      expect(freedom.nextRelief?.monthKey, '1405-10');
    });

    test('selects earliest milestone at or after current Jalali month', () {
      final plans = [
        _plan(id: 1, title: 'Old', defaultAmount: 1000000),
        _plan(id: 2, title: 'Future', defaultAmount: 2000000),
      ];
      final installments = [
        _installment(
          id: 1,
          planId: 1,
          dueDate: jalaliToGregorianIso(1405, 8, 10), // relief 1405-09
          amount: 1000000,
          planTitle: 'Old',
        ),
        _installment(
          id: 2,
          planId: 2,
          dueDate: jalaliToGregorianIso(1405, 11, 1), // relief 1405-12
          amount: 2000000,
          planTitle: 'Future',
        ),
      ];
      final freedom = AnalyticsEngine.calculateDebtFreedom(
        plans,
        installments,
        jalaliToGregorianIso(1405, 10, 1),
      );
      expect(freedom.reliefMilestones.map((m) => m.monthKey).toList(), [
        '1405-09',
        '1405-12',
      ]);
      expect(freedom.nextRelief?.monthKey, '1405-12');
      expect(freedom.nextRelief?.finishedPlanTitles, ['Future']);
    });

    test('excludes archived installments from debt and milestones', () {
      final plans = [
        _plan(id: 1, title: 'Active', defaultAmount: 1000000),
      ];
      final installments = [
        _installment(
          id: 1,
          planId: 1,
          dueDate: '2027-01-21',
          amount: 1000000,
          planTitle: 'Active',
        ),
        _installment(
          id: 2,
          planId: 1,
          dueDate: '2027-03-21',
          amount: 5000000,
          archived: true,
          planTitle: 'Active',
        ),
      ];
      final freedom = AnalyticsEngine.calculateDebtFreedom(
        plans,
        installments,
        '2026-12-22',
      );
      expect(freedom.debtFreeDate, '2027-01-21');
      expect(freedom.totalRemainingDebt, 1000000);
      expect(freedom.reliefMilestones, hasLength(1));
      expect(freedom.reliefMilestones.first.monthKey, '1405-12');
    });
  });

  group('AnalyticsEngine.compute owner scope', () {
    test('excludes shared and archived plans and their installments', () {
      final plans = [
        _plan(id: 1, title: 'Owner', defaultAmount: 1000000),
        _plan(
          id: 2,
          title: 'Shared editor',
          defaultAmount: 5000000,
          role: PlanRole.editor,
        ),
        _plan(
          id: 3,
          title: 'Shared viewer',
          defaultAmount: 4000000,
          role: PlanRole.viewer,
        ),
        _plan(
          id: 4,
          title: 'Archived owner',
          defaultAmount: 9000000,
          archived: true,
        ),
      ];
      final installments = [
        _installment(
          id: 1,
          planId: 1,
          dueDate: '2026-12-22',
          amount: 1000000,
          planTitle: 'Owner',
        ),
        _installment(
          id: 2,
          planId: 1,
          dueDate: '2026-12-22',
          amount: 2000000,
          archived: true,
          planTitle: 'Owner',
        ),
        _installment(
          id: 3,
          planId: 2,
          dueDate: '2026-12-22',
          amount: 5000000,
          planTitle: 'Shared editor',
        ),
        _installment(
          id: 4,
          planId: 3,
          dueDate: '2026-12-22',
          amount: 4000000,
          planTitle: 'Shared viewer',
        ),
        _installment(
          id: 5,
          planId: 4,
          dueDate: '2026-12-22',
          amount: 9000000,
          planTitle: 'Archived owner',
        ),
      ];

      final analytics = AnalyticsEngine.compute(
        plans: plans,
        installments: installments,
        monthlyIncome: _income,
        todayIso: '2026-12-22',
        generatedAt: DateTime.utc(2026, 12, 23, 8, 30),
      );

      expect(analytics.months, hasLength(12));
      expect(analytics.monthlyIncome, _income);
      expect(analytics.redMonthThreshold, 0.5);
      expect(analytics.todayIso, '2026-12-22');

      final first = analytics.months[0];
      expect(first.monthKey, '1405-10');
      expect(first.totalAmount, 1000000);
      expect(first.paidAmount, 0);
      expect(first.unpaidAmount, 1000000);
      expect(first.installmentCount, 1);
      expect(first.incomeRatio, 0.1);
      expect(first.status, MonthlyLoadStatus.safe);

      expect(analytics.freedom.debtFreeDate, '2026-12-22');
      expect(analytics.freedom.totalRemainingDebt, 1000000);
      expect(analytics.freedom.totalPaidDebt, 0);
      expect(analytics.freedom.progressPercent, 0);
      expect(analytics.freedom.reliefMilestones, hasLength(1));
      expect(analytics.freedom.nextRelief?.monthKey, '1405-11');
      expect(analytics.freedom.nextRelief?.freedAmount, 1000000);
      expect(analytics.freedom.nextRelief?.finishedPlanTitles, ['Owner']);
    });
  });

  group('simulateNewPlan parity', () {
    const todayIso = '2026-12-22';

    test('overlays hypothetical installments with Jalali stepping', () {
      final current = AnalyticsEngine.buildMonthlyLoad(
        const [],
        _income,
        todayIso,
      );
      const draft = SimulationDraft(
        title: 'Phone',
        amount: 1000000,
        installmentCount: 3,
        firstDueDate: '2026-12-22',
        intervalMonths: 2,
      );
      final result = AnalyticsEngine.simulateNewPlan(
        current,
        _income,
        draft,
      );

      expect(result.verdict, SimulationVerdict.safe);
      expect(result.verdict.labelFa, 'امن');
      expect(result.redMonthsCount, 0);
      expect(result.newRedMonthsCount, 0);
      expect(result.maxRatio, 0.1);

      final expectedKeys = generateInstallmentDates(
        draft.firstDueDate,
        draft.installmentCount,
        draft.intervalMonths,
      ).map(_monthKeyOf).toList();
      expect(expectedKeys, ['1405-10', '1405-12', '1406-02']);
      final affected =
          result.months.where((m) => m.totalAmount > 0).toList();
      expect(affected.map((m) => m.monthKey).toList(), expectedKeys);
      for (final month in affected) {
        expect(month.totalAmount, 1000000);
        expect(month.paidAmount, 0);
        expect(month.unpaidAmount, 1000000);
        expect(month.installmentCount, 1);
        expect(month.incomeRatio, 0.1);
        expect(month.status, MonthlyLoadStatus.safe);
        expect(month.isRedMonth, isFalse);
      }
      // Input buckets are never mutated.
      expect(
        current.every(
          (m) => m.totalAmount == 0 && m.installmentCount == 0,
        ),
        isTrue,
      );
    });

    test('returns safe, caution and risky verdicts at exact boundaries', () {
      final current = AnalyticsEngine.buildMonthlyLoad(
        const [],
        _income,
        todayIso,
      );

      final safe = AnalyticsEngine.simulateNewPlan(
        current,
        _income,
        const SimulationDraft(
          amount: 3499000,
          installmentCount: 1,
          firstDueDate: '2026-12-22',
        ),
      );
      expect(safe.maxRatio, 0.3499);
      expect(safe.verdict, SimulationVerdict.safe);
      expect(safe.redMonthsCount, 0);

      final caution = AnalyticsEngine.simulateNewPlan(
        current,
        _income,
        const SimulationDraft(
          amount: 3500000,
          installmentCount: 1,
          firstDueDate: '2026-12-22',
        ),
      );
      expect(caution.maxRatio, 0.35);
      expect(caution.verdict, SimulationVerdict.caution);
      expect(caution.verdict.labelFa, 'احتیاط');
      expect(caution.redMonthsCount, 0);

      final cautionAtHalf = AnalyticsEngine.simulateNewPlan(
        current,
        _income,
        const SimulationDraft(
          amount: 5000000,
          installmentCount: 1,
          firstDueDate: '2026-12-22',
        ),
      );
      expect(cautionAtHalf.maxRatio, 0.5);
      expect(cautionAtHalf.verdict, SimulationVerdict.caution);
      expect(cautionAtHalf.redMonthsCount, 0);

      final risky = AnalyticsEngine.simulateNewPlan(
        current,
        _income,
        const SimulationDraft(
          amount: 5001000,
          installmentCount: 1,
          firstDueDate: '2026-12-22',
        ),
      );
      expect(risky.maxRatio, 0.5001);
      expect(risky.verdict, SimulationVerdict.risky);
      expect(risky.verdict.labelFa, 'پرریسک');
      expect(risky.redMonthsCount, 1);
      expect(risky.newRedMonthsCount, 1);
      expect(risky.months[0].totalAmount, 5001000);
      expect(risky.months[0].incomeRatio, 0.5001);
      expect(risky.months[0].status, MonthlyLoadStatus.danger);
      expect(risky.months[0].isRedMonth, isTrue);
    });

    test('counts only newly created red months', () {
      final current = AnalyticsEngine.buildMonthlyLoad(
        [
          _installment(
            id: 1,
            planId: 1,
            dueDate: '2026-12-22',
            amount: 6000000,
          ),
        ],
        _income,
        todayIso,
      );
      expect(current[0].isRedMonth, isTrue);

      final result = AnalyticsEngine.simulateNewPlan(
        current,
        _income,
        SimulationDraft(
          amount: 6000000,
          installmentCount: 1,
          firstDueDate: jalaliToGregorianIso(1405, 12, 1),
        ),
      );
      expect(result.redMonthsCount, 2);
      expect(result.newRedMonthsCount, 1);
      expect(result.verdict, SimulationVerdict.risky);
      final esfand = result.months.firstWhere((m) => m.monthKey == '1405-12');
      expect(esfand.isRedMonth, isTrue);
      expect(esfand.status, MonthlyLoadStatus.danger);
    });

    test('returns caution when monthly income is null or non-positive', () {
      for (final income in <int?>[null, 0, -100]) {
        final current = AnalyticsEngine.buildMonthlyLoad(
          const [],
          income,
          todayIso,
        );
        final result = AnalyticsEngine.simulateNewPlan(
          current,
          income,
          const SimulationDraft(
            amount: 9000000,
            installmentCount: 2,
            firstDueDate: '2026-12-22',
          ),
        );
        expect(result.verdict, SimulationVerdict.caution);
        expect(result.maxRatio, isNull);
        expect(result.redMonthsCount, 0);
        expect(result.newRedMonthsCount, 0);
        expect(
          result.months.every(
            (m) =>
                m.incomeRatio == null &&
                m.status == MonthlyLoadStatus.safe &&
                !m.isRedMonth,
          ),
          isTrue,
        );
      }
    });
  });
}
