import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/data/repositories/auth_repository.dart';

void main() {
  group('AuthRepository.extractLoginToken', () {
    const token32 = 'abcdef0123456789abcdef0123456789';
    const token48 =
        'abcdef0123456789abcdef0123456789abcdef0123456789';

    test('accepts a raw 32-hex token', () {
      expect(AuthRepository.extractLoginToken(token32), token32);
    });

    test('accepts a raw 48-hex token and trims whitespace', () {
      expect(AuthRepository.extractLoginToken('  $token48\n'), token48);
    });

    test('accepts uppercase hex (case-insensitive) and preserves it', () {
      const upper = 'ABCDEF0123456789ABCDEF0123456789';
      expect(AuthRepository.extractLoginToken(upper), upper);
    });

    test('extracts token from a permanent /u/<token> URL', () {
      expect(
        AuthRepository.extractLoginToken(
          'https://ghestam.wandering-queen-6be1.workers.dev/u/$token48',
        ),
        token48,
      );
    });

    test('accepts trailing slash, query and fragment on login URL', () {
      expect(
        AuthRepository.extractLoginToken(
          'https://example.test/u/$token32/?x=1#frag',
        ),
        token32,
      );
    });

    test('accepts local dev http login URL', () {
      expect(
        AuthRepository.extractLoginToken('http://127.0.0.1:8787/u/$token32'),
        token32,
      );
    });

    test('rejects empty or whitespace-only input', () {
      expect(AuthRepository.extractLoginToken(''), isNull);
      expect(AuthRepository.extractLoginToken('   '), isNull);
    });

    test('rejects token shorter than 32 hex chars', () {
      expect(
        AuthRepository.extractLoginToken('abcdef0123456789abcdef012345678'),
        isNull,
      );
    });

    test('rejects non-hex characters', () {
      expect(
        AuthRepository.extractLoginToken('zzzzzz0123456789abcdef0123456789'),
        isNull,
      );
    });

    test('rejects unrelated URLs and other paths', () {
      expect(
        AuthRepository.extractLoginToken(
          'https://example.test/share/$token32',
        ),
        isNull,
      );
      expect(
        AuthRepository.extractLoginToken(
          'https://example.test/u/$token32/extra',
        ),
        isNull,
      );
      expect(
        AuthRepository.extractLoginToken('https://example.test/u/short'),
        isNull,
      );
    });

    test('rejects non-http schemes and arbitrary text', () {
      expect(
        AuthRepository.extractLoginToken('javascript:alert(1)'),
        isNull,
      );
      expect(
        AuthRepository.extractLoginToken('ftp://example.test/u/$token32'),
        isNull,
      );
      expect(AuthRepository.extractLoginToken('not a token at all'), isNull);
      expect(
        AuthRepository.extractLoginToken('$token32 extra'),
        isNull,
      );
    });
  });
}
