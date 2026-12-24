import 'dart:async';

import 'package:app_links/app_links.dart';

const String _shareHost = 'ghestam.wandering-queen-6be1.workers.dev';
const String _sharePathPrefix = '/share/';
final RegExp _tokenPattern = RegExp(r'^[A-Za-z0-9_-]+$');
final RegExp _invalidTokenChars = RegExp(r'[\s/\\?#]');
final RegExp _urlInTextPattern = RegExp(
  r'(?:https://|ghestam://)[^\s]+',
  caseSensitive: false,
);

/// Extracts a share invite token from:
/// - `https://ghestam.wandering-queen-6be1.workers.dev/share/<token>`
/// - `ghestam://share/<token>`
///
/// The token segment is URL-decoded and validated. Unsupported schemes,
/// hosts, empty tokens, extra path segments, or malformed escapes return
/// `null`.
String? extractShareToken(Uri uri) => _extractShareTokenFromUri(uri);

/// Parses [raw] (a pasted invite URL or a message containing one) into a
/// share invite token. Returns `null` when no valid invite URL is present.
String? extractShareTokenFromText(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return null;

  final direct = Uri.tryParse(trimmed);
  if (direct != null && direct.scheme.isNotEmpty) {
    final directToken = _extractShareTokenFromUri(direct);
    if (directToken != null) return directToken;
  }

  for (final match in _urlInTextPattern.allMatches(trimmed)) {
    var candidate = match.group(0) ?? '';
    candidate = candidate.replaceAll(RegExp(r'[.,;:!?،؛»)\]}⟩>]+$'), '');
    final uri = Uri.tryParse(candidate);
    if (uri == null) continue;
    final token = _extractShareTokenFromUri(uri);
    if (token != null) return token;
  }
  return null;
}

String? _extractShareTokenFromUri(Uri uri) {
  final scheme = uri.scheme.toLowerCase();
  final host = uri.host.toLowerCase();
  final path = uri.path;

  String? rawSegment;
  if (scheme == 'https') {
    if (host != _shareHost) return null;
    if (!path.startsWith(_sharePathPrefix)) return null;
    rawSegment = path.substring(_sharePathPrefix.length);
  } else if (scheme == 'ghestam') {
    if (host != 'share') return null;
    if (!path.startsWith('/')) return null;
    rawSegment = path.substring(1);
  } else {
    return null;
  }

  if (rawSegment.endsWith('/')) {
    rawSegment = rawSegment.substring(0, rawSegment.length - 1);
  }
  if (rawSegment.isEmpty || rawSegment.contains('/')) return null;
  return _decodeAndValidateToken(rawSegment);
}

String? _decodeAndValidateToken(String raw) {
  String decoded;
  try {
    decoded = Uri.decodeComponent(raw);
  } catch (_) {
    return null;
  }
  if (decoded.isEmpty || decoded.length > 128) return null;
  if (_invalidTokenChars.hasMatch(decoded)) return null;
  if (!_tokenPattern.hasMatch(decoded)) return null;
  return decoded;
}

/// Captures initial + incoming `app_links` URIs without ever throwing on
/// unsupported platforms or in tests where the plugin is unavailable.
class DeepLinkService {
  DeepLinkService({AppLinks? appLinks}) : _appLinks = appLinks ?? AppLinks();

  final AppLinks _appLinks;
  StreamSubscription<Uri>? _subscription;
  bool _started = false;

  static String? extractShareToken(Uri uri) => _extractShareTokenFromUri(uri);

  static String? extractShareTokenFromText(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return null;
    final direct = Uri.tryParse(trimmed);
    if (direct != null && direct.scheme.isNotEmpty) {
      final token = _extractShareTokenFromUri(direct);
      if (token != null) return token;
    }
    for (final match in _urlInTextPattern.allMatches(trimmed)) {
      var candidate = match.group(0) ?? '';
      candidate = candidate.replaceAll(RegExp(r'[.,;:!?،؛»)\]}⟩>]+$'), '');
      final uri = Uri.tryParse(candidate);
      if (uri == null) continue;
      final token = _extractShareTokenFromUri(uri);
      if (token != null) return token;
    }
    return null;
  }

  /// Starts listening to the initial link and subsequent app links. Safe to
  /// call on platforms without plugin support: failures are swallowed.
  Future<void> start({required void Function(String token) onShareToken}) async {
    if (_started) return;
    _started = true;

    try {
      final initial = await _appLinks.getInitialLink();
      if (initial != null) {
        final token = _extractShareTokenFromUri(initial);
        if (token != null) onShareToken(token);
      }
    } catch (_) {
      // Plugin unavailable (tests / unsupported platforms); ignore.
    }

    try {
      _subscription = _appLinks.uriLinkStream.listen(
        (uri) {
          final token = _extractShareTokenFromUri(uri);
          if (token != null) onShareToken(token);
        },
        onError: (Object _) {
          // Malformed / unsupported link events must never crash the app.
        },
      );
    } catch (_) {
      // Stream unavailable; ignore.
    }
  }

  Future<void> stop() async {
    try {
      await _subscription?.cancel();
    } catch (_) {
      // Ignore platform errors during teardown.
    }
    _subscription = null;
    _started = false;
  }
}
