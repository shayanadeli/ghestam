/// Provider metadata mirrored from `PROVIDER_LIST` in `src/shared/persian.ts`.
class PlanProviderInfo {
  const PlanProviderInfo({
    required this.id,
    required this.labelFa,
    required this.defaultTitle,
    required this.defaultCount,
    required this.defaultAmount,
    required this.defaultInterval,
  });

  final String id;
  final String labelFa;
  final String defaultTitle;
  final int defaultCount;
  final int defaultAmount;
  final int defaultInterval;
}

const List<PlanProviderInfo> planProviderList = [
  PlanProviderInfo(
    id: 'bank_loan',
    labelFa: 'وام بانکی',
    defaultTitle: 'وام بانکی',
    defaultCount: 12,
    defaultAmount: 5000000,
    defaultInterval: 1,
  ),
  PlanProviderInfo(
    id: 'store',
    labelFa: 'گوشی / لپ‌تاپ',
    defaultTitle: 'خرید قسطی گوشی/لپ‌تاپ',
    defaultCount: 12,
    defaultAmount: 3500000,
    defaultInterval: 1,
  ),
  PlanProviderInfo(
    id: 'digipay',
    labelFa: 'دیجی‌پی',
    defaultTitle: 'قسط دیجی‌پی',
    defaultCount: 4,
    defaultAmount: 2000000,
    defaultInterval: 1,
  ),
  PlanProviderInfo(
    id: 'snapppay',
    labelFa: 'اسنپ‌پی',
    defaultTitle: 'قسط اسنپ‌پی',
    defaultCount: 4,
    defaultAmount: 1000000,
    defaultInterval: 1,
  ),
  PlanProviderInfo(
    id: 'car',
    labelFa: 'ماشین',
    defaultTitle: 'قسط خودرو',
    defaultCount: 24,
    defaultAmount: 12000000,
    defaultInterval: 1,
  ),
  PlanProviderInfo(
    id: 'other',
    labelFa: 'سایر',
    defaultTitle: 'قسط جدید',
    defaultCount: 6,
    defaultAmount: 1500000,
    defaultInterval: 1,
  ),
];

const Set<String> validProviderIds = {
  'bank_loan',
  'store',
  'digipay',
  'snapppay',
  'car',
  'other',
};

PlanProviderInfo planProviderInfo(String? id) {
  for (final provider in planProviderList) {
    if (provider.id == id) return provider;
  }
  return planProviderList.last;
}

String providerLabelFa(String? id) => planProviderInfo(id).labelFa;
