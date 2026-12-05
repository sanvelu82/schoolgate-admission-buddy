import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/screens/splash_screen.dart';
import 'package:schoolgate_app/theme/app_theme.dart';

/// The intro is all custom painting, so play every frame of it (light and
/// dark, phone and tablet) and make sure nothing throws and it hands over.
void main() {
  Widget app(ThemeMode mode, VoidCallback onFinish) => MaterialApp(
        theme: AppTheme.light(),
        darkTheme: AppTheme.dark(),
        themeMode: mode,
        home: SplashScreen(onFinish: onFinish),
      );

  for (final mode in [ThemeMode.light, ThemeMode.dark]) {
    for (final size in const [Size(360, 640), Size(390, 844), Size(800, 1280)]) {
      testWidgets('plays to the end and finishes ($mode, $size)', (tester) async {
        tester.view.physicalSize = size * 2;
        tester.view.devicePixelRatio = 2;
        addTearDown(tester.view.reset);
        var finished = 0;
        await tester.pumpWidget(app(mode, () => finished++));
        for (var ms = 0; ms < 3400; ms += 16) {
          await tester.pump(const Duration(milliseconds: 16));
        }
        await tester.pump(const Duration(milliseconds: 100)); // last frame: animation completes
        await tester.pump(const Duration(milliseconds: 400)); // short hand-off delay
        expect(tester.takeException(), isNull);
        expect(finished, 1);
      });
    }
  }

  testWidgets('tap skips the intro', (tester) async {
    var finished = 0;
    await tester.pumpWidget(app(ThemeMode.light, () => finished++));
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(find.byType(SplashScreen));
    expect(finished, 1);
    await tester.pump(const Duration(seconds: 4)); // animation completes
    await tester.pump(const Duration(milliseconds: 400)); // hand-off delay runs
    expect(finished, 1); // not twice when the animation ends
  });
}
