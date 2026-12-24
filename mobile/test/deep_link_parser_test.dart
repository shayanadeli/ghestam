import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/deep_links/deep_link_service.dart';

const String _host = 'ghestam.wandering-queen-6be1.workers.dev';

void main() {
  group('extractShareToken', () {
    test('parses https production share URLs', () {
      final uri = Uri.parse('https://$_host/share/AbC123_-xyz');
      expect(extractShareToken(uri), 'AbC123_-xyz');
      expect(DeepLinkService.extractShareToken(uri), 'AbC123_-xyz');
    });

    test('parses custom ghestam://share/<token> URLs', () {
      final uri = Uri.parse('ghestam://share/AbC123_-xyz');
      expect(extractShareToken(uri), 'AbC123_-xyz');
      expect(DeepLinkService.extractShareToken(uri), 'AbC123_-xyz');
    });

    test('URL-decodes the token segment for both schemes', () {
      expect(
        extractShareToken(
          Uri.parse('https://$_host/share/abc%5Fdef-123'),
        ),
        'abc_def-123',
      );
      expect(
        extractShareToken(Uri.parse('ghestam://share/abc%2Ddef')),
        'abc-def',
      );
    });

    test('handles trailing slash on the token', () {
      expect(
        extractShareToken(Uri.parse('https://$_host/share/token123/')),
        'token123',
      );
      expect(
        extractShareToken(Uri.parse('ghestam://share/token123/')),
        'token123',
      );
    });

    test('rejects unsupported schemes', () {
      expect(
        extractShareToken(Uri.parse('http://$_host/share/token123')),
        isNull,
      );
      expect(
        extractShareToken(Uri.parse('ghestam2://share/token123')),
        isNull,
      );
    });

    test('rejects wrong hosts and wrong paths', () {
      expect(
        extractShareToken(Uri.parse('https://evil.example/share/token123')),
        isNull,
      );
      expect(
        extractShareToken(Uri.parse('https://$_host/other/token123')),
        isNull,
      );
      expect(
        extractShareToken(Uri.parse('ghestam://invite/token123')),
        isNull,
      );
      expect(
        extractShareToken(Uri.parse('ghestam://share/token123/extra')),
        isNull,
      );
    });

    test('rejects empty, overly long, or malformed tokens', () {
      expect(extractShareToken(Uri.parse('https://$_host/share/')), isNull);
      expect(extractShareToken(Uri.parse('ghestam://share/')), isNull);
      expect(extractShareToken(Uri.parse('ghestam://share')), isNull);
      expect(
        extractShareToken(Uri.parse('https://$_host/share/%20')),
        isNull,
      );
      expect(
        extractShareToken(Uri.parse('https://$_host/share/%2F')),
        isNull,
      );
      expect(
        extractShareToken(Uri.parse('https://$_host/share/a%2Fb')),
        isNull,
      );
      expect(
        extractShareToken(Uri.parse('https://$_host/share/${'a' * 129}')),
        isNull,
      );
    });
  });

  group('extractShareTokenFromText', () {
    test('extracts from raw invite URL with surrounding whitespace', () {
      expect(
        extractShareTokenFromText('  https://$_host/share/tok_123  '),
        'tok_123',
      );
      expect(
        DeepLinkService.extractShareTokenFromText(
          '  ghestam://share/tok_123  ',
        ),
        'tok_123',
      );
    });

    test('extracts from a chat message containing a URL', () {
      const message =
          'سلام! دعوت عضویت در طرح: https://$_host/share/tok_123. ممنون';
      expect(extractShareTokenFromText(message), 'tok_123');

      const custom =
          'لینک دعوت (ghestam://share/custom-token) را باز کنید';
      expect(extractShareTokenFromText(custom), 'custom-token');
    });

    test('decodes URL-encoded tokens in pasted text', () {
      expect(
        extractShareTokenFromText(
          'https://$_host/share/abc%5Fdef-123',
        ),
        'abc_def-123',
      );
    });

    test('returns null for empty text or text without a valid invite', () {
      expect(extractShareTokenFromText(''), isNull);
      expect(extractShareTokenFromText('   '), isNull);
      expect(extractShareTokenFromText('لینک دعوت ندارم'), isNull);
      expect(
        extractShareTokenFromText('https://evil.example/share/tok'),
        isNull,
      );
      expect(
        extractShareTokenFromText('https://$_host/share/'),
        isNull,
      );
    });
  });
}
