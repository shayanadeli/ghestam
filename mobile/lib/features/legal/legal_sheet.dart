import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/config.dart';
import '../../core/format/persian.dart';

/// Sections shown in [LegalSheet].
enum LegalSection { privacy, terms }

/// Opens the offline-ready Persian privacy/terms sheet.
Future<void> showLegalSheet(
  BuildContext context, {
  LegalSection initialSection = LegalSection.privacy,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Theme.of(context).colorScheme.surface,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (_) => LegalSheet(initialSection: initialSection),
  );
}

/// Reusable legal/privacy viewer with copyable canonical URLs and support.
class LegalSheet extends StatefulWidget {
  const LegalSheet({super.key, this.initialSection = LegalSection.privacy});

  final LegalSection initialSection;

  @override
  State<LegalSheet> createState() => _LegalSheetState();
}

class _LegalSheetState extends State<LegalSheet> {
  late LegalSection _section;

  @override
  void initState() {
    super.initState();
    _section = widget.initialSection;
  }

  Future<void> _copy(String value, String successMessage) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!mounted) return;
    final messenger = ScaffoldMessenger.maybeOf(context);
    messenger?.hideCurrentSnackBar();
    messenger?.showSnackBar(SnackBar(content: Text(successMessage)));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final media = MediaQuery.of(context);

    return Padding(
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: media.size.height * 0.9),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: 10),
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(
                  color: scheme.onSurface.withValues(alpha: 0.2),
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 10, 8, 4),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'اسناد و پشتیبانی قسطم',
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'نسخه ${toPersianDigits(ApiConfig.appVersion)} — قابل مطالعه بدون اینترنت',
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: scheme.onSurface.withValues(alpha: 0.65),
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'بستن',
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 6, 20, 10),
              child: Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  ChoiceChip(
                    label: const Text('حریم خصوصی'),
                    avatar: const Icon(Icons.privacy_tip_outlined, size: 17),
                    selected: _section == LegalSection.privacy,
                    onSelected: (_) {
                      if (_section != LegalSection.privacy) {
                        setState(() => _section = LegalSection.privacy);
                      }
                    },
                  ),
                  ChoiceChip(
                    label: const Text('قوانین استفاده و سلب مسئولیت'),
                    avatar: const Icon(Icons.gavel_rounded, size: 17),
                    selected: _section == LegalSection.terms,
                    onSelected: (_) {
                      if (_section != LegalSection.terms) {
                        setState(() => _section = LegalSection.terms);
                      }
                    },
                  ),
                ],
              ),
            ),
            Divider(
              height: 1,
              color: scheme.outlineVariant.withValues(alpha: 0.4),
            ),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (_section == LegalSection.privacy)
                      const _LegalDocumentBody(
                        title: 'حریم خصوصی',
                        intro: 'قسطم فقط برای نگهداری و یادآوری اطلاعات اقساط شما طراحی شده است. این متن به‌صورت کامل در برنامه موجود است و برای مطالعه آن به اینترنت نیاز نیست.',
                        sections: [
                          _LegalBlock(
                            heading: 'چه داده‌هایی ذخیره می‌شود؟',
                            body: 'فقط داده‌هایی که خودتان وارد می‌کنید: طرح‌ها، اقساط، مبالغ، سررسیدها، یادداشت و تصویر رسید، نام نمایشی و تنظیمات یادآوری و نمایش. توکن‌های ورود و لینک‌های اتصال به‌صورت رمزنگاری‌شده روی دستگاه نگهداری می‌شوند و رمز برنامه (PIN) هرگز روی دستگاه ذخیره نمی‌شود.',
                          ),
                          _LegalBlock(
                            heading: 'تبلیغات و ردیابی',
                            body: 'قسطم هیچ SDK تبلیغاتی، ابزار ردیابی، تحلیل رفتار شخص ثالث یا فروش داده به دیگران ندارد و هیچ داده‌ای را برای تبلیغات جمع‌آوری نمی‌کند.',
                          ),
                          _LegalBlock(
                            heading: 'دسترسی‌های برنامه',
                            body: 'برنامه تنها به دسترسی‌های ضروری درخواست می‌دهد: اینترنت برای همگام‌سازی، اعلان برای یادآوری اقساط، احراز هویت دستگاه برای قفل برنامه و بازکردن لینک دعوت. قسطم هیچ دسترسی غیرضروری مانند مخاطبین، پیامک یا موقعیت مکانی درخواست نمی‌کند.',
                          ),
                          _LegalBlock(
                            heading: 'درخواست حذف کامل داده‌ها',
                            body: 'برای حذف کامل داده‌ها ابتدا از بخش تنظیمات از حساب خارج شوید تا اطلاعات محلی دستگاه پاک شود؛ سپس از طریق تلگرام به @ghestmbot پیام دهید و «حذف کامل داده‌ها» را همراه با نام نمایشی یا شناسه حساب خود درخواست کنید. درخواست شما در کوتاه‌ترین زمان ممکن پردازش می‌شود.',
                          ),
                        ],
                      )
                    else
                      const _LegalDocumentBody(
                        title: 'قوانین استفاده و سلب مسئولیت مالی',
                        intro: 'با استفاده از قسطم، شرایط زیر را می‌پذیرید:',
                        sections: [
                          _LegalBlock(
                            heading: 'ماهیت ابزار',
                            body: 'قسطم یک ابزار شخصی برای یادآوری و پیگیری اقساط، وام‌ها، چک‌ها و خریدهای اقساطی است و هیچ خدمت مالی، اعتباری، بیمه‌ای یا مشاوره سرمایه‌گذاری ارائه نمی‌کند.',
                          ),
                          _LegalBlock(
                            heading: 'عدم وابستگی رسمی',
                            body: 'قسطم هیچ ارتباط رسمی، وابستگی یا تأییدیه‌ای از بانک مرکزی، سامانه صیاد، بانک‌ها یا مؤسسات اعتباری ندارد. نام‌ها و مفاهیم بانکی تنها برای توصیف عمومی انواع تعهدات استفاده می‌شوند.',
                          ),
                          _LegalBlock(
                            heading: 'مسئولیت کاربر',
                            body: 'مسئولیت صحت مبالغ، تاریخ‌ها و ثبت پرداخت‌ها، صحت پرداخت‌های بانکی و هرگونه جریمه دیرکرد یا خطای ناشی از اطلاعات نادرست صرفاً بر عهده خود کاربر است. پیش از هر پرداخت، اطلاعات را با مستندات بانکی خود تطبیق دهید.',
                          ),
                          _LegalBlock(
                            heading: 'یادآوری‌ها و تغییرات',
                            body: 'یادآوری‌ها ممکن است به دلیل محدودیت‌های سیستم‌عامل یا تنظیمات دستگاه با تأخیر ارسال شوند. ممکن است این شرایط برای بهبود امنیت یا شفافیت به‌روزرسانی شود؛ برای پرسش یا پشتیبانی با @ghestmbot در تماس باشید.',
                          ),
                        ],
                      ),
                    const SizedBox(height: 20),
                    _CanonicalLinksCard(
                      onCopyPrivacy: () => _copy(
                        ApiConfig.privacyPolicyUrl,
                        'نشانی حریم خصوصی کپی شد.',
                      ),
                      onCopyTerms: () =>
                          _copy(ApiConfig.termsUrl, 'نشانی قوانین کپی شد.'),
                      onCopySupport: () => _copy(
                        ApiConfig.supportTelegram,
                        'شناسه پشتیبانی کپی شد.',
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LegalDocumentBody extends StatelessWidget {
  const _LegalDocumentBody({
    required this.title,
    required this.intro,
    required this.sections,
  });

  final String title;
  final String intro;
  final List<_LegalBlock> sections;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Icon(Icons.description_outlined, size: 20, color: scheme.primary),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                title,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(intro, style: theme.textTheme.bodySmall?.copyWith(height: 1.7)),
        const SizedBox(height: 14),
        for (final section in sections) ...[
          section,
          const SizedBox(height: 12),
        ],
      ],
    );
  }
}

class _LegalBlock extends StatelessWidget {
  const _LegalBlock({required this.heading, required this.body});

  final String heading;
  final String body;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.45),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            heading,
            style: theme.textTheme.labelLarge?.copyWith(
              fontWeight: FontWeight.w700,
              color: scheme.primary,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            body,
            style: theme.textTheme.bodySmall?.copyWith(
              height: 1.75,
              color: scheme.onSurface.withValues(alpha: 0.85),
            ),
          ),
        ],
      ),
    );
  }
}

class _CanonicalLinksCard extends StatelessWidget {
  const _CanonicalLinksCard({
    required this.onCopyPrivacy,
    required this.onCopyTerms,
    required this.onCopySupport,
  });

  final VoidCallback onCopyPrivacy;
  final VoidCallback onCopyTerms;
  final VoidCallback onCopySupport;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.outlineVariant.withValues(alpha: 0.6)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'نشانی‌های رسمی و پشتیبانی',
            style: theme.textTheme.labelLarge?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          _CopyableValue(
            label: 'سیاست حریم خصوصی (/privacy)',
            value: ApiConfig.privacyPolicyUrl,
            copyTooltip: 'کپی نشانی حریم خصوصی',
            onCopy: onCopyPrivacy,
          ),
          const SizedBox(height: 6),
          _CopyableValue(
            label: 'قوانین استفاده (/terms)',
            value: ApiConfig.termsUrl,
            copyTooltip: 'کپی نشانی قوانین',
            onCopy: onCopyTerms,
          ),
          const SizedBox(height: 6),
          _CopyableValue(
            label: 'پشتیبانی تلگرام',
            value: ApiConfig.supportTelegram,
            copyTooltip: 'کپی شناسه پشتیبانی',
            onCopy: onCopySupport,
          ),
        ],
      ),
    );
  }
}

class _CopyableValue extends StatelessWidget {
  const _CopyableValue({
    required this.label,
    required this.value,
    required this.copyTooltip,
    required this.onCopy,
  });

  final String label;
  final String value;
  final String copyTooltip;
  final VoidCallback onCopy;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Row(
      children: [
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: theme.textTheme.labelSmall?.copyWith(
                  color: scheme.onSurface.withValues(alpha: 0.65),
                ),
              ),
              const SizedBox(height: 2),
              SelectableText(
                value,
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.left,
                style: theme.textTheme.bodySmall?.copyWith(
                  fontFamily: 'monospace',
                ),
              ),
            ],
          ),
        ),
        IconButton(
          tooltip: copyTooltip,
          onPressed: onCopy,
          icon: const Icon(Icons.copy_rounded, size: 18),
        ),
      ],
    );
  }
}
