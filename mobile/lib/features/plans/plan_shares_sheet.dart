import 'dart:async';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../../core/api/api_error.dart';
import '../../core/config.dart';
import '../../data/models/plan.dart';
import '../../data/models/plan_share.dart';
import '../../data/repositories/shares_repository.dart';
import 'plan_permissions.dart';
import 'plans_controller.dart';

Future<void> showPlanSharesSheet(BuildContext context, Plan plan) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Theme.of(context).colorScheme.surface,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (_) => PlanSharesSheet(plan: plan),
  );
}

class PlanSharesSheet extends StatefulWidget {
  const PlanSharesSheet({super.key, required this.plan});

  final Plan plan;

  @override
  State<PlanSharesSheet> createState() => _PlanSharesSheetState();
}

class _PlanSharesSheetState extends State<PlanSharesSheet> {
  late final TextEditingController _labelController;
  late final TextEditingController _percentController;

  ShareRole _role = ShareRole.viewer;
  List<PlanShare> _shares = const <PlanShare>[];
  bool _loading = true;
  String? _loadError;
  bool _creating = false;
  String? _formError;
  PlanShare? _created;
  int? _revokingId;

  bool get _isOwner => widget.plan.isOwner;
  bool get _canView => PlanPermissions.canViewShares(widget.plan.accessRole);

  @override
  void initState() {
    super.initState();
    _labelController = TextEditingController();
    _percentController = TextEditingController(text: '۵۰');
    if (_canView) {
      unawaited(_loadShares());
    } else {
      _loading = false;
    }
  }

  @override
  void dispose() {
    _labelController.dispose();
    _percentController.dispose();
    super.dispose();
  }

  void _showSnack(String message) {
    if (!mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    messenger.hideCurrentSnackBar();
    messenger.showSnackBar(SnackBar(content: Text(message)));
  }

  Future<void> _loadShares() async {
    final plansController = context.read<PlansController>();
    final repository = context.read<SharesRepository>();
    if (plansController.offline) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = PlansController.offlineMutationMessage;
      });
      return;
    }
    if (mounted) {
      setState(() {
        _loading = true;
        _loadError = null;
      });
    }
    try {
      final shares = await repository.fetchShares(widget.plan.id);
      if (!mounted) return;
      setState(() {
        _shares = shares;
        _loading = false;
        _loadError = null;
      });
    } on ApiError catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError =
            error.message.isEmpty ? ApiErrorMessages.unknown : error.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = ApiErrorMessages.unknown;
      });
    }
  }

  Future<void> _createShare() async {
    if (_creating || !_isOwner) return;
    final plansController = context.read<PlansController>();
    if (plansController.offline) {
      setState(() => _formError = PlansController.offlineMutationMessage);
      return;
    }
    final label = _labelController.text.trim();
    if (label.length > shareMemberLabelMaxLength) {
      setState(
        () => _formError = 'برچسب عضو نمی‌تواند بیشتر از ۱۲۰ کاراکتر باشد.',
      );
      return;
    }
    final ratio = parseSharePercent(_percentController.text);
    if (ratio == null) {
      setState(() => _formError = 'درصد سهم باید عددی بین ۰ تا ۱۰۰ باشد.');
      return;
    }

    final repository = context.read<SharesRepository>();
    setState(() {
      _creating = true;
      _formError = null;
    });
    try {
      final share = await repository.createShare(
        widget.plan.id,
        memberLabel: label,
        shareRatio: ratio,
        role: _role,
      );
      if (!mounted) return;
      setState(() {
        _creating = false;
        _shares = <PlanShare>[
          ..._shares.where((entry) => entry.id != share.id),
          share,
        ];
        _created = share;
        _labelController.clear();
        _percentController.text = '۵۰';
        _role = ShareRole.viewer;
      });
      _showSnack('لینک دعوت ساخته شد');
    } on ArgumentError catch (_) {
      if (!mounted) return;
      setState(() {
        _creating = false;
        _formError = 'مقادیر واردشده برای اشتراک نامعتبر است.';
      });
    } on ApiError catch (error) {
      if (!mounted) return;
      setState(() {
        _creating = false;
        _formError =
            error.message.isEmpty ? ApiErrorMessages.unknown : error.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _creating = false;
        _formError = ApiErrorMessages.unknown;
      });
    }
  }

  String? _inviteLink(PlanShare share) {
    if (!_isOwner || share.isClaimed) return null;
    final url = share.shareUrl?.trim() ?? '';
    if (url.isNotEmpty) return url;
    final token = share.shareToken?.trim() ?? '';
    if (token.isEmpty) return null;
    final origin = ApiConfig.baseUrl.replaceFirst(RegExp(r'/+$'), '');
    return '$origin/share/${Uri.encodeComponent(token)}';
  }

  String _maskedLink(String link) {
    final uri = Uri.tryParse(link);
    if (uri == null || uri.host.isEmpty) return '••••••';
    final scheme = uri.scheme.isEmpty ? 'https' : uri.scheme;
    return '$scheme://${uri.host}/share/••••••';
  }

  Future<void> _copyLink(String link) async {
    final plansController = context.read<PlansController>();
    if (plansController.offline) {
      _showSnack(PlansController.offlineMutationMessage);
      return;
    }
    await Clipboard.setData(ClipboardData(text: link));
    if (!mounted) return;
    _showSnack('لینک دعوت کپی شد');
  }

  Future<void> _confirmRevoke(PlanShare share) async {
    if (!_isOwner || _revokingId != null) return;
    final plansController = context.read<PlansController>();
    if (plansController.offline) {
      _showSnack(PlansController.offlineMutationMessage);
      return;
    }
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('لغو اشتراک'),
        content: const Text(
          'اشتراک این عضو لغو شود؟ دسترسی او به این طرح فوراً قطع می‌شود و لینک دعوتش از کار می‌افتد.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: const Text('انصراف'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(dialogContext).colorScheme.error,
              foregroundColor: Theme.of(dialogContext).colorScheme.onError,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: const Text('لغو اشتراک'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final repository = context.read<SharesRepository>();
    setState(() => _revokingId = share.id);
    try {
      await repository.revokeShare(widget.plan.id, share.id);
      if (!mounted) return;
      setState(() {
        _shares = _shares
            .where((entry) => entry.id != share.id)
            .toList(growable: false);
        if (_created?.id == share.id) _created = null;
        _revokingId = null;
      });
      _showSnack('اشتراک لغو شد');
    } on ApiError catch (error) {
      if (!mounted) return;
      setState(() => _revokingId = null);
      _showSnack(
        error.message.isEmpty ? ApiErrorMessages.unknown : error.message,
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _revokingId = null);
      _showSnack(ApiErrorMessages.unknown);
    }
  }

  Widget _chip({
    required String label,
    required Color color,
    required ThemeData theme,
  }) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: theme.textTheme.labelSmall?.copyWith(
          color: color,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }

  Widget _inlineError({
    required String message,
    required ThemeData theme,
    required ColorScheme scheme,
  }) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.errorContainer.withValues(alpha: 0.7),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Text(
        message,
        style: theme.textTheme.bodySmall?.copyWith(
          color: scheme.onErrorContainer,
          height: 1.6,
        ),
      ),
    );
  }

  List<Widget> _buildOwnerForm(ThemeData theme, ColorScheme scheme) {
    return [
      TextField(
        controller: _labelController,
        enabled: !_creating,
        maxLength: shareMemberLabelMaxLength,
        decoration: const InputDecoration(
          labelText: 'برچسب عضو',
          hintText: 'مثلاً همسر یا برادر',
          counterText: '',
        ),
      ),
      const SizedBox(height: 10),
      TextField(
        controller: _percentController,
        enabled: !_creating,
        keyboardType: const TextInputType.numberWithOptions(decimal: true),
        decoration: const InputDecoration(
          labelText: 'سهم عضو (درصد)',
          hintText: '۵۰',
        ),
      ),
      const SizedBox(height: 12),
      Text(
        'نقش دسترسی',
        style: theme.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w600),
      ),
      const SizedBox(height: 6),
      SegmentedButton<ShareRole>(
        segments: [
          ButtonSegment<ShareRole>(
            value: ShareRole.viewer,
            label: Text(ShareRole.viewer.labelFa),
            icon: const Icon(Icons.visibility_outlined),
          ),
          ButtonSegment<ShareRole>(
            value: ShareRole.editor,
            label: Text(ShareRole.editor.labelFa),
            icon: const Icon(Icons.edit_outlined),
          ),
        ],
        selected: {_role},
        showSelectedIcon: false,
        onSelectionChanged: (selection) {
          if (_creating || selection.isEmpty) return;
          setState(() => _role = selection.first);
        },
      ),
      const SizedBox(height: 8),
      Text(
        'مشاهده‌گر فقط می‌تواند طرح را ببیند؛ ویرایشگر می‌تواند طرح و اقساط را ویرایش کند اما نمی‌تواند طرح را حذف یا عضو اضافه کند.',
        style: theme.textTheme.bodySmall?.copyWith(
          color: scheme.onSurface.withValues(alpha: 0.65),
          height: 1.6,
        ),
      ),
      if (_formError != null) ...[
        const SizedBox(height: 10),
        _inlineError(message: _formError!, theme: theme, scheme: scheme),
      ],
      const SizedBox(height: 12),
      FilledButton.icon(
        onPressed: _creating ? null : _createShare,
        icon: _creating
            ? const SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(strokeWidth: 2.2),
              )
            : const Icon(Icons.link_rounded),
        label: Text(_creating ? 'در حال ساخت…' : 'ساخت لینک دعوت'),
      ),
      const SizedBox(height: 16),
    ];
  }

  Widget _buildCreatedBox(ThemeData theme, ColorScheme scheme) {
    final created = _created;
    if (created == null) return const SizedBox.shrink();
    final label = created.memberLabel.trim();
    final link = _inviteLink(created);
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.primary.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: scheme.primary.withValues(alpha: 0.25)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              _chip(label: 'لینک دعوت ساخته شد', color: scheme.primary, theme: theme),
              Text(
                label.isNotEmpty
                    ? 'برای $label'
                    : 'این لینک را برای عضو موردنظر بفرستید',
                style: theme.textTheme.labelSmall?.copyWith(
                  color: scheme.onSurface.withValues(alpha: 0.7),
                ),
              ),
            ],
          ),
          if (link != null) ...[
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: scheme.surfaceContainerHighest.withValues(alpha: 0.7),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                _maskedLink(link),
                textDirection: TextDirection.ltr,
                textAlign: TextAlign.left,
                style: theme.textTheme.bodySmall?.copyWith(
                  fontFamily: 'monospace',
                ),
              ),
            ),
            const SizedBox(height: 8),
            FilledButton.tonalIcon(
              onPressed: () => _copyLink(link),
              icon: const Icon(Icons.copy_rounded, size: 18),
              label: const Text('کپی لینک دعوت'),
            ),
          ],
          const SizedBox(height: 8),
          Text(
            'لینک دعوت محرمانه است و فقط یک بار قابل استفاده است؛ آن را فقط به عضو موردنظر بدهید.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.65),
              height: 1.6,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildShareItem(
    ThemeData theme,
    ColorScheme scheme,
    PlanShare share,
  ) {
    final claimed = share.isClaimed;
    final label = share.memberLabel.trim();
    final memberName = share.memberName?.trim() ?? '';
    final displayName = claimed
        ? (memberName.isNotEmpty
            ? memberName
            : (label.isNotEmpty ? label : 'عضو'))
        : (label.isNotEmpty ? label : 'دعوت‌شده');
    final link = _inviteLink(share);
    final revoking = _revokingId == share.id;

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 6,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Text(
                displayName,
                style: theme.textTheme.titleSmall?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              _chip(
                label: share.role.labelFa,
                color: scheme.tertiary,
                theme: theme,
              ),
              _chip(
                label: formatSharePercent(share.shareRatio),
                color: scheme.primary,
                theme: theme,
              ),
              _chip(
                label: claimed ? 'عضو شده' : 'در انتظار عضویت',
                color: claimed ? scheme.primary : scheme.tertiary,
                theme: theme,
              ),
            ],
          ),
          if (claimed &&
              label.isNotEmpty &&
              memberName.isNotEmpty &&
              label != memberName) ...[
            const SizedBox(height: 4),
            Text(
              'برچسب: $label',
              style: theme.textTheme.labelSmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.6),
              ),
            ),
          ],
          if (_isOwner && link != null) ...[
            const SizedBox(height: 8),
            Text(
              _maskedLink(link),
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.left,
              style: theme.textTheme.labelSmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.6),
                fontFamily: 'monospace',
              ),
            ),
          ],
          if (_isOwner) ...[
            const SizedBox(height: 8),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                if (link != null)
                  OutlinedButton.icon(
                    onPressed: revoking ? null : () => _copyLink(link),
                    icon: const Icon(Icons.copy_rounded, size: 16),
                    label: const Text('کپی لینک دعوت'),
                  ),
                OutlinedButton.icon(
                  onPressed: revoking ? null : () => _confirmRevoke(share),
                  style: OutlinedButton.styleFrom(
                    foregroundColor: scheme.error,
                    side: BorderSide(color: scheme.error.withValues(alpha: 0.5)),
                  ),
                  icon: revoking
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.delete_outline_rounded, size: 16),
                  label: const Text('لغو اشتراک'),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildList(ThemeData theme, ColorScheme scheme) {
    if (_loading) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 18),
        child: Center(
          child: Text(
            'در حال دریافت اعضا…',
            style: theme.textTheme.bodySmall?.copyWith(
              color: scheme.onSurface.withValues(alpha: 0.65),
            ),
          ),
        ),
      );
    }
    if (_loadError != null) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Column(
          children: [
            Text(
              'دریافت اعضا انجام نشد',
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: 6),
            Text(
              _loadError!,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodySmall?.copyWith(
                color: scheme.onSurface.withValues(alpha: 0.7),
                height: 1.6,
              ),
            ),
            const SizedBox(height: 8),
            TextButton.icon(
              onPressed: _loadShares,
              icon: const Icon(Icons.refresh_rounded, size: 18),
              label: const Text('تلاش دوباره'),
            ),
          ],
        ),
      );
    }
    if (_shares.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 16),
        child: Text(
          _isOwner
              ? 'هنوز لینک دعوتی ساخته نشده است.'
              : 'هنوز عضو دیگری به این طرح اضافه نشده است.',
          textAlign: TextAlign.center,
          style: theme.textTheme.bodySmall?.copyWith(
            color: scheme.onSurface.withValues(alpha: 0.65),
            height: 1.6,
          ),
        ),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < _shares.length; i++) ...[
          if (i > 0) const SizedBox(height: 8),
          _buildShareItem(theme, scheme, _shares[i]),
        ],
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final isOwner = _isOwner;
    final canView = _canView;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(context).height * 0.9,
        ),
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
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          isOwner ? 'اشتراک‌گذاری طرح' : 'اعضای طرح',
                          style: theme.textTheme.titleLarge?.copyWith(
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          widget.plan.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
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
            Divider(
              height: 1,
              color: scheme.outlineVariant.withValues(alpha: 0.4),
            ),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
                child: !canView
                    ? Text(
                        'شما به فهرست اعضای این طرح دسترسی ندارید.',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: scheme.onSurface.withValues(alpha: 0.7),
                          height: 1.7,
                        ),
                      )
                    : Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (isOwner) ..._buildOwnerForm(theme, scheme),
                          if (isOwner && _created != null)
                            _buildCreatedBox(theme, scheme),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  isOwner ? 'اعضای فعلی' : 'فهرست اعضا',
                                  style: theme.textTheme.titleSmall?.copyWith(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                              if (!isOwner)
                                _chip(
                                  label: 'فقط‌خواندنی',
                                  color: scheme.outline,
                                  theme: theme,
                                ),
                            ],
                          ),
                          const SizedBox(height: 8),
                          _buildList(theme, scheme),
                          const SizedBox(height: 12),
                          Text(
                            isOwner
                                ? 'با لغو اشتراک، دسترسی عضو فوراً قطع می‌شود و لینک دعوت او از کار می‌افتد.'
                                : 'فقط مالک طرح می‌تواند عضو جدید اضافه یا اشتراک را لغو کند.',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: scheme.onSurface.withValues(alpha: 0.65),
                              height: 1.6,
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
