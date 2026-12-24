import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/constants/plan_providers.dart';
import '../../core/format/input_parsers.dart';
import '../../core/format/jalali_format.dart';
import '../../core/format/persian.dart';
import '../../data/models/plan.dart';
import 'plan_feedback.dart';
import 'plans_controller.dart';

Future<void> showPlanFormSheet(BuildContext context, {Plan? plan}) async {
  final result = await showModalBottomSheet<PlansActionResult>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Theme.of(context).colorScheme.surface,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (_) => PlanFormSheet(plan: plan),
  );
  if (result != null && context.mounted) {
    showPlansResultSnackBar(
      context,
      result,
      successMessage: plan == null
          ? 'طرح با موفقیت ثبت شد.'
          : 'تغییرات طرح ذخیره شد.',
    );
  }
}

class PlanFormSheet extends StatefulWidget {
  const PlanFormSheet({super.key, this.plan});

  final Plan? plan;

  @override
  State<PlanFormSheet> createState() => _PlanFormSheetState();
}

class _PlanFormSheetState extends State<PlanFormSheet> {
  late final TextEditingController _titleController;
  late final TextEditingController _amountController;
  late final TextEditingController _dueDateController;
  late final TextEditingController _countController;
  late final TextEditingController _paidCountController;
  late final TextEditingController _intervalController;
  late final TextEditingController _remainingController;
  late final TextEditingController _sayadiController;
  late final TextEditingController _recipientController;
  late final TextEditingController _paymentInfoController;
  late final TextEditingController _noteController;

  String _providerId = 'other';
  PlanType _planType = PlanType.installment;
  String? _errorText;
  bool _submitting = false;

  bool get _isEdit => widget.plan != null;

  @override
  void initState() {
    super.initState();
    final plan = widget.plan;
    if (plan != null) {
      _providerId =
          validProviderIds.contains(plan.provider) ? plan.provider : 'other';
      _planType = plan.planType;
      _titleController = TextEditingController(text: plan.title);
      _amountController = TextEditingController(
        text: toPersianDigits(plan.defaultAmount),
      );
      _dueDateController = TextEditingController(text: plan.firstDueDate);
      _countController = TextEditingController(
        text: toPersianDigits(plan.installmentCount),
      );
      _paidCountController = TextEditingController(text: toPersianDigits(0));
      _intervalController = TextEditingController(
        text: toPersianDigits(plan.intervalMonths),
      );
      _remainingController = TextEditingController();
      _sayadiController = TextEditingController(text: plan.sayadiId);
      _recipientController = TextEditingController(text: plan.recipientName);
      _paymentInfoController = TextEditingController(text: plan.paymentInfo);
      _noteController = TextEditingController(text: plan.note);
    } else {
      final template = planProviderInfo('other');
      _providerId = template.id;
      _planType = PlanType.installment;
      _titleController = TextEditingController();
      _amountController = TextEditingController(
        text: toPersianDigits(template.defaultAmount),
      );
      _dueDateController = TextEditingController(text: tehranTodayIso());
      _countController = TextEditingController(
        text: toPersianDigits(template.defaultCount),
      );
      _paidCountController = TextEditingController(text: toPersianDigits(0));
      _intervalController = TextEditingController(
        text: toPersianDigits(template.defaultInterval),
      );
      _remainingController = TextEditingController();
      _sayadiController = TextEditingController();
      _recipientController = TextEditingController();
      _paymentInfoController = TextEditingController();
      _noteController = TextEditingController();
    }
  }

  @override
  void dispose() {
    _titleController.dispose();
    _amountController.dispose();
    _dueDateController.dispose();
    _countController.dispose();
    _paidCountController.dispose();
    _intervalController.dispose();
    _remainingController.dispose();
    _sayadiController.dispose();
    _recipientController.dispose();
    _paymentInfoController.dispose();
    _noteController.dispose();
    super.dispose();
  }

  void _onProviderChanged(String? value) {
    if (value == null || value == _providerId) return;
    final previousTemplate = planProviderInfo(_providerId);
    final nextTemplate = planProviderInfo(value);
    setState(() {
      _providerId = nextTemplate.id;
      if (!_isEdit) {
        if (_titleController.text.trim().isEmpty) {
          _titleController.text = nextTemplate.defaultTitle;
        }
        if (_amountController.text ==
            toPersianDigits(previousTemplate.defaultAmount)) {
          _amountController.text = toPersianDigits(nextTemplate.defaultAmount);
        }
        if (_countController.text ==
            toPersianDigits(previousTemplate.defaultCount)) {
          _countController.text = toPersianDigits(nextTemplate.defaultCount);
        }
        if (_intervalController.text ==
            toPersianDigits(previousTemplate.defaultInterval)) {
          _intervalController.text =
              toPersianDigits(nextTemplate.defaultInterval);
        }
      }
    });
  }

  Future<void> _submit() async {
    if (_submitting) return;
    final controller = context.read<PlansController>();
    if (controller.offline) {
      setState(() => _errorText = PlansController.offlineMutationMessage);
      return;
    }

    final title = _titleController.text.trim();
    if (title.isEmpty) {
      setState(() => _errorText = 'عنوان طرح را وارد کنید.');
      return;
    }
    if (title.length > 120) {
      setState(
        () => _errorText = 'عنوان طرح نمی‌تواند بیشتر از ۱۲۰ کاراکتر باشد.',
      );
      return;
    }
    final note = _noteController.text.trim();
    if (note.length > 500) {
      setState(() => _errorText = 'یادداشت نمی‌تواند بیشتر از ۵۰۰ کاراکتر باشد.');
      return;
    }
    final paymentInfo = _paymentInfoController.text.trim();
    if (paymentInfo.length > 500) {
      setState(
        () => _errorText = 'اطلاعات پرداخت نمی‌تواند بیشتر از ۵۰۰ کاراکتر باشد.',
      );
      return;
    }
    final recipientName = _recipientController.text.trim();
    if (recipientName.length > 120) {
      setState(
        () => _errorText = 'نام دریافت‌کننده نمی‌تواند بیشتر از ۱۲۰ کاراکتر باشد.',
      );
      return;
    }

    String sayadiId = '';
    if (_planType == PlanType.check) {
      final normalizedSayadi = normalizeSayadiIdInput(_sayadiController.text);
      if (normalizedSayadi == null) {
        setState(() => _errorText = 'شناسه صیادی باید ۱۶ رقم باشد.');
        return;
      }
      sayadiId = normalizedSayadi;
    }

    final payload = <String, dynamic>{
      'title': title,
      'provider':
          validProviderIds.contains(_providerId) ? _providerId : 'other',
      'plan_type': _planType.apiValue,
      'note': note,
      'sayadi_id': sayadiId,
      'recipient_name':
          _planType == PlanType.installment ? '' : recipientName,
      'payment_info': paymentInfo,
    };

    if (!_isEdit) {
      final dueDate = normalizeIsoDateInput(_dueDateController.text);
      if (dueDate == null) {
        setState(
          () => _errorText =
              'تاریخ سررسید باید به شکل YYYY-MM-DD و یک تاریخ معتبر باشد.',
        );
        return;
      }
      final amount = parsePositiveIntInput(_amountController.text);
      if (amount == null) {
        setState(
          () => _errorText =
              'مبلغ را به تومان و به‌صورت عدد صحیح مثبت وارد کنید.',
        );
        return;
      }
      payload['next_due_date'] = dueDate;
      payload['default_amount'] = amount;

      if (_planType == PlanType.installment) {
        final count = parsePositiveIntInput(_countController.text);
        if (count == null || count < 1 || count > 120) {
          setState(() => _errorText = 'تعداد اقساط باید بین ۱ تا ۱۲۰ باشد.');
          return;
        }
        final paidCount = parseNonNegativeIntInput(_paidCountController.text);
        if (paidCount == null || paidCount < 0 || paidCount >= count) {
          setState(
            () => _errorText =
                'تعداد اقساط پرداخت‌شده باید بین ۰ و کمتر از کل اقساط باشد.',
          );
          return;
        }
        final interval = parsePositiveIntInput(_intervalController.text);
        if (interval == null || interval < 1 || interval > 12) {
          setState(() => _errorText = 'فاصله اقساط باید بین ۱ تا ۱۲ ماه باشد.');
          return;
        }
        payload['installment_count'] = count;
        payload['paid_count'] = paidCount;
        payload['interval_months'] = interval;

        final remaining =
            parseRemainingAmountsInput(_remainingController.text);
        if (remaining == null) {
          setState(
            () => _errorText =
                'مبالغ سفارشی باید اعداد صحیح مثبت جدا شده با ویرگول باشند.',
          );
          return;
        }
        if (remaining.isNotEmpty) {
          payload['remaining_amounts'] = remaining;
        }
      }
    } else {
      if (_planType == PlanType.installment &&
          _remainingController.text.trim().isNotEmpty) {
        final remaining =
            parseRemainingAmountsInput(_remainingController.text);
        if (remaining == null) {
          setState(
            () => _errorText =
                'مبالغ سفارشی باید اعداد صحیح مثبت جدا شده با ویرگول باشند.',
          );
          return;
        }
        if (remaining.isNotEmpty) {
          payload['remaining_amounts'] = remaining;
        }
      }
    }

    setState(() {
      _submitting = true;
      _errorText = null;
    });

    final PlansActionResult result;
    if (_isEdit) {
      result = await controller.updatePlan(widget.plan!.id, payload);
    } else {
      result = await controller.createPlan(payload);
    }

    if (!mounted) return;
    if (result.ok) {
      Navigator.of(context).pop(result);
    } else {
      setState(() {
        _submitting = false;
        _errorText = result.errorMessage ?? 'ذخیره طرح ناموفق بود.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final media = MediaQuery.of(context);
    final dueDate = normalizeIsoDateInput(_dueDateController.text);
    final showInstallmentFields = _planType == PlanType.installment;

    return Padding(
      padding: EdgeInsets.only(bottom: media.viewInsets.bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: media.size.height * 0.92),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 10),
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: scheme.onSurface.withValues(alpha: 0.2),
                borderRadius: BorderRadius.circular(4),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 8, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      _isEdit ? 'ویرایش طرح' : 'طرح جدید',
                      style: theme.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  IconButton(
                    tooltip: 'بستن',
                    onPressed: _submitting
                        ? null
                        : () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded),
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: scheme.outlineVariant.withValues(alpha: 0.4)),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'نوع طرح',
                      style: theme.textTheme.labelLarge?.copyWith(
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        for (final type in PlanType.values)
                          ChoiceChip(
                            selected: _planType == type,
                            onSelected: _submitting
                                ? null
                                : (_) => setState(() {
                                      _planType = type;
                                      _errorText = null;
                                    }),
                            label: Text(type.labelFa),
                          ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _titleController,
                      enabled: !_submitting,
                      textInputAction: TextInputAction.next,
                      decoration: const InputDecoration(
                        labelText: 'عنوان طرح',
                        hintText: 'مثلاً خرید قسطی گوشی',
                      ),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      initialValue: _providerId,
                      decoration: const InputDecoration(
                        labelText: 'ارائه‌دهنده / وام‌دهنده',
                      ),
                      items: [
                        for (final provider in planProviderList)
                          DropdownMenuItem<String>(
                            value: provider.id,
                            child: Text(provider.labelFa),
                          ),
                      ],
                      onChanged: _submitting ? null : _onProviderChanged,
                    ),
                    if (!_isEdit) ...[
                      const SizedBox(height: 12),
                      TextField(
                        controller: _dueDateController,
                        enabled: !_submitting,
                        textDirection: TextDirection.ltr,
                        textAlign: TextAlign.left,
                        keyboardType: TextInputType.datetime,
                        onChanged: (_) => setState(() {}),
                        decoration: InputDecoration(
                          labelText: 'تاریخ اولین سررسید (YYYY-MM-DD)',
                          hintText: '۲۰۲۶-۱۲-۲۳',
                          helperText: dueDate == null
                              ? 'تاریخ میلادی معتبر وارد کنید.'
                              : formatJalaliDate(dueDate),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _amountController,
                        enabled: !_submitting,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'مبلغ هر قسط (تومان)',
                          hintText: '۳٬۵۰۰٬۰۰۰',
                        ),
                      ),
                    ],
                    if (showInstallmentFields && !_isEdit) ...[
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: TextField(
                              controller: _countController,
                              enabled: !_submitting,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'تعداد کل اقساط',
                                hintText: '۱ تا ۱۲۰',
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: TextField(
                              controller: _paidCountController,
                              enabled: !_submitting,
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(
                                labelText: 'پرداخت‌شده',
                                hintText: '۰',
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _intervalController,
                        enabled: !_submitting,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'فاصله اقساط (ماه)',
                          hintText: '۱ تا ۱۲',
                        ),
                      ),
                    ],
                    if (showInstallmentFields) ...[
                      const SizedBox(height: 12),
                      TextField(
                        controller: _remainingController,
                        enabled: !_submitting,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'مبالغ سفارشی اقساط باقی‌مانده (اختیاری)',
                          hintText: 'مثلاً ۲۵۰۰۰۰۰، ۲۵۰۰۰۰۰',
                          helperText:
                              'فقط برای طرح اقساطی؛ مبالغ را به ترتیب با ویرگول جدا کنید.',
                        ),
                      ),
                    ],
                    if (_planType == PlanType.check) ...[
                      const SizedBox(height: 12),
                      TextField(
                        controller: _sayadiController,
                        enabled: !_submitting,
                        textDirection: TextDirection.ltr,
                        textAlign: TextAlign.left,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'شناسه صیادی (۱۶ رقم، اختیاری)',
                          hintText: '۱۶ رقم',
                          helperText:
                              'اگر وارد شود باید دقیقاً ۱۶ رقم باشد؛ ارقام فارسی هم پذیرفته می‌شوند.',
                        ),
                      ),
                    ],
                    if (_planType != PlanType.installment) ...[
                      const SizedBox(height: 12),
                      TextField(
                        controller: _recipientController,
                        enabled: !_submitting,
                        decoration: const InputDecoration(
                          labelText: 'نام دریافت‌کننده / در وجه (اختیاری)',
                        ),
                      ),
                    ],
                    const SizedBox(height: 12),
                    TextField(
                      controller: _paymentInfoController,
                      enabled: !_submitting,
                      maxLines: 3,
                      minLines: 1,
                      decoration: const InputDecoration(
                        labelText: 'اطلاعات پرداخت (اختیاری)',
                        hintText: 'شماره کارت، شبا یا نام صاحب حساب',
                        helperText: 'در صفحه جزئیات طرح با یک لمس قابل کپی است.',
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _noteController,
                      enabled: !_submitting,
                      maxLines: 2,
                      minLines: 1,
                      decoration: const InputDecoration(
                        labelText: 'یادداشت (اختیاری)',
                      ),
                    ),
                    if (_isEdit) ...[
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: scheme.surfaceContainerHighest.withValues(
                            alpha: 0.5,
                          ),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(
                              Icons.info_outline_rounded,
                              size: 18,
                              color: scheme.primary,
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                'برای تغییر مبلغ، تاریخ سررسید یا وضعیت پرداخت هر قسط، از صفحه جزئیات طرح استفاده کنید.',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  height: 1.6,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    if (_errorText != null) ...[
                      const SizedBox(height: 14),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: scheme.errorContainer.withValues(alpha: 0.7),
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Text(
                          _errorText!,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: scheme.onErrorContainer,
                            height: 1.6,
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    FilledButton(
                      onPressed: _submitting ? null : _submit,
                      child: _submitting
                          ? const SizedBox(
                              width: 22,
                              height: 22,
                              child: CircularProgressIndicator(strokeWidth: 2.4),
                            )
                          : Text(_isEdit ? 'ذخیره تغییرات' : 'ثبت طرح'),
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
