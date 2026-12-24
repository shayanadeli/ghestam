import 'package:flutter/foundation.dart';

import '../../core/api/api_error.dart';
import '../../core/deep_links/deep_link_service.dart';
import '../../data/repositories/shares_repository.dart';
import '../auth/auth_controller.dart';
import '../plans/plans_controller.dart';

class ShareAcceptOutcome {
  const ShareAcceptOutcome._({
    required this.ok,
    required this.message,
    this.planTitle,
    this.alreadyMember = false,
  });

  const ShareAcceptOutcome.success({
    required String message,
    String? planTitle,
    bool alreadyMember = false,
  }) : this._(
          ok: true,
          message: message,
          planTitle: planTitle,
          alreadyMember: alreadyMember,
        );

  const ShareAcceptOutcome.failure(String message)
      : this._(ok: false, message: message);

  final bool ok;
  final String message;
  final String? planTitle;
  final bool alreadyMember;
}

/// Owns the pending invite token strictly in memory.
///
/// While signed out, [submitToken] / [submitInviteText] stash the token so
/// login can complete first. Logout and `401` wipe call [clearAfterLogout];
/// nothing is ever written to SharedPreferences or secure storage.
class ShareAcceptController extends ChangeNotifier {
  ShareAcceptController({
    required this.repository,
    required this.plansController,
    required this.authController,
  });

  final SharesRepository repository;
  final PlansController plansController;
  final AuthController authController;

  String? _pendingToken;
  bool _confirmVisible = false;
  bool _busy = false;
  String? _inputError;

  /// In-memory invite token waiting for confirmation/acceptance.
  String? get pendingToken => _pendingToken;

  bool get hasPendingInvite => _pendingToken != null;

  bool get busy => _busy;

  String? get inputError => _inputError;

  /// True only once the user is authenticated and a confirm prompt is due.
  bool get needsConfirmation =>
      _pendingToken != null &&
      _confirmVisible &&
      !_busy &&
      authController.status == AuthStatus.authenticated;

  /// Accepts a pasted invite URL or message containing one. Returns `false`
  /// and sets [inputError] when no valid invite link can be extracted.
  bool submitInviteText(String raw) {
    final token = DeepLinkService.extractShareTokenFromText(raw);
    if (token == null) {
      _inputError = 'لینک دعوت نامعتبر است.';
      notifyListeners();
      return false;
    }
    return submitToken(token);
  }

  /// Stashes a parsed invite token in memory and requests confirmation once
  /// the user is authenticated. Returns `false` for an empty token.
  bool submitToken(String token) {
    final normalized = token.trim();
    if (normalized.isEmpty) {
      _inputError = 'لینک دعوت نامعتبر است.';
      notifyListeners();
      return false;
    }
    _pendingToken = normalized;
    _confirmVisible = true;
    _inputError = null;
    notifyListeners();
    return true;
  }

  /// Cancels a pending confirmation without calling the server.
  void dismissPendingInvite() {
    if (_pendingToken == null && !_confirmVisible && _inputError == null) return;
    _pendingToken = null;
    _confirmVisible = false;
    _inputError = null;
    notifyListeners();
  }

  /// Calls `POST /api/shares/:token/accept`, refreshes plans on success, and
  /// maps `404` / `409` to clear Persian messages.
  Future<ShareAcceptOutcome> acceptPending() async {
    final token = _pendingToken;
    if (token == null) {
      return const ShareAcceptOutcome.failure(
        'لینک دعوت نامعتبر یا منقضی شده است.',
      );
    }
    if (_busy) {
      return const ShareAcceptOutcome.failure(
        'در حال پذیرش دعوت هستید؛ لطفاً صبر کنید.',
      );
    }
    _busy = true;
    _confirmVisible = false;
    _inputError = null;
    notifyListeners();

    try {
      final result = await repository.acceptShare(token);
      _pendingToken = null;
      try {
        await plansController.refresh();
      } catch (_) {
        // The membership is already accepted; a failed refresh must not turn
        // the result into a misleading failure.
      }
      final title = result.plan.title.trim();
      final planLabel = title.isEmpty ? 'طرح' : '«$title»';
      final roleLabel = result.plan.accessRole.labelFa;
      final message = result.alreadyMember
          ? 'شما از قبل عضو $planLabel هستید.'
          : 'به $planLabel با نقش $roleLabel اضافه شدید.';
      return ShareAcceptOutcome.success(
        message: message,
        planTitle: title.isEmpty ? null : title,
        alreadyMember: result.alreadyMember,
      );
    } on ApiError catch (error) {
      if (error.httpStatus == 404 || error.code == ApiErrorCodes.notFound) {
        _pendingToken = null;
        return const ShareAcceptOutcome.failure(
          'لینک دعوت نامعتبر یا منقضی شده است.',
        );
      }
      if (error.httpStatus == 409 || error.code == ApiErrorCodes.conflict) {
        _pendingToken = null;
        return const ShareAcceptOutcome.failure(
          'قبلاً عضو این طرح هستید یا مالک طرح هستید.',
        );
      }
      if (error.isUnauthorized) {
        _pendingToken = null;
        return const ShareAcceptOutcome.failure(
          'نشست شما منقضی شده است؛ لطفاً دوباره وارد شوید.',
        );
      }
      return ShareAcceptOutcome.failure(
        error.message.isEmpty ? ApiErrorMessages.unknown : error.message,
      );
    } catch (_) {
      return const ShareAcceptOutcome.failure(ApiErrorMessages.unknown);
    } finally {
      _busy = false;
      notifyListeners();
    }
  }

  /// Clears every in-memory invite detail on logout / session expiry.
  void clearAfterLogout() {
    _pendingToken = null;
    _confirmVisible = false;
    _busy = false;
    _inputError = null;
    notifyListeners();
  }
}
