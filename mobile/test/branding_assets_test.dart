import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:ghestam_mobile/core/config.dart';

const _androidRes = 'android/app/src/main/res';

File _resolveFile(String relativePath) {
  final direct = File(relativePath);
  if (direct.existsSync()) return direct;
  final fromRepoRoot = File('mobile/$relativePath');
  if (fromRepoRoot.existsSync()) return fromRepoRoot;
  return direct;
}

String _readText(String relativePath) {
  final file = _resolveFile(relativePath);
  expect(file.existsSync(), isTrue, reason: 'Missing asset: $relativePath');
  return file.readAsStringSync();
}

void _expectNonEmptyPng(String relativePath, int expectedSize) {
  final file = _resolveFile(relativePath);
  expect(file.existsSync(), isTrue, reason: 'Missing PNG: $relativePath');
  final bytes = file.readAsBytesSync();
  expect(bytes.length, greaterThan(8), reason: 'Empty PNG: $relativePath');
  expect(
    bytes.sublist(0, 8),
    [137, 80, 78, 71, 13, 10, 26, 10],
    reason: 'Invalid PNG signature: $relativePath',
  );
  final data = ByteData.sublistView(bytes);
  expect(data.getUint32(16), expectedSize, reason: 'PNG width: $relativePath');
  expect(data.getUint32(20), expectedSize, reason: 'PNG height: $relativePath');
}

void main() {
  group('Branding assets', () {
    test('adaptive icon XML and vector drawables exist and are wired', () {
      final adaptive = _readText('$_androidRes/mipmap-anydpi-v26/ic_launcher.xml');
      expect(adaptive, contains('<adaptive-icon'));
      expect(adaptive, contains('@drawable/ic_launcher_background'));
      expect(adaptive, contains('@drawable/ic_launcher_foreground'));
      expect(adaptive, contains('@drawable/ic_launcher_monochrome'));

      for (final name in [
        'ic_launcher_background.xml',
        'ic_launcher_foreground.xml',
        'ic_launcher_monochrome.xml',
      ]) {
        final path = '$_androidRes/drawable/$name';
        final xml = _readText(path);
        expect(xml, contains('<vector'), reason: 'Not a vector drawable: $path');
        expect(xml, contains('android:viewportWidth="108"'));
        expect(xml, contains('android:viewportHeight="108"'));
        expect(xml, contains('<path'), reason: 'No vector path in $path');
      }

      final manifest = _readText('android/app/src/main/AndroidManifest.xml');
      expect(manifest, contains('android:icon="@mipmap/ic_launcher"'));
    });

    test('all 5 legacy launcher PNGs exist with valid dimensions', () {
      const legacyIcons = {
        'mipmap-mdpi': 48,
        'mipmap-hdpi': 72,
        'mipmap-xhdpi': 96,
        'mipmap-xxhdpi': 144,
        'mipmap-xxxhdpi': 192,
      };
      for (final entry in legacyIcons.entries) {
        _expectNonEmptyPng(
          '$_androidRes/${entry.key}/ic_launcher.png',
          entry.value,
        );
      }
    });

    test('Android 12+ splash styles define background and animated icon', () {
      for (final stylesPath in [
        '$_androidRes/values-v31/styles.xml',
        '$_androidRes/values-night-v31/styles.xml',
      ]) {
        final styles = _readText(stylesPath);
        expect(
          styles,
          contains('android:windowSplashScreenBackground'),
          reason: stylesPath,
        );
        expect(
          styles,
          contains('@color/launch_background'),
          reason: stylesPath,
        );
        expect(
          styles,
          contains('android:windowSplashScreenAnimatedIcon'),
          reason: stylesPath,
        );
        expect(
          styles,
          contains('@drawable/ic_launcher_foreground'),
          reason: stylesPath,
        );
      }

      for (final launchPath in [
        '$_androidRes/drawable/launch_background.xml',
        '$_androidRes/drawable-v21/launch_background.xml',
      ]) {
        final launch = _readText(launchPath);
        expect(launch, contains('@color/launch_background'), reason: launchPath);
        expect(
          launch,
          contains('@drawable/ic_launcher_foreground'),
          reason: launchPath,
        );
      }
    });

    test('pubspec version matches ApiConfig.appVersion', () {
      final pubspec = _readText('pubspec.yaml');
      final match = RegExp(
        r'^version:\s*([^\s#]+)',
        multiLine: true,
      ).firstMatch(pubspec);
      expect(match, isNotNull, reason: 'version not found in pubspec.yaml');
      final pubspecVersion = match!.group(1)!;
      expect(pubspecVersion, '2.0.0+1');
      final versionName = pubspecVersion.split('+').first;
      expect(versionName, ApiConfig.appVersion);
      expect(ApiConfig.appVersion, '2.0.0');
    });
  });
}
