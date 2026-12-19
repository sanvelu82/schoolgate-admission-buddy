import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/screens/bus_intro_screen.dart';
import 'package:schoolgate_app/theme/app_theme.dart';
import 'package:schoolgate_app/widgets/bus_drive_intro.dart';

/// The Live Track intro is all custom painting, so play every frame of it
/// (light and dark, small phones to tablets) and make sure nothing throws,
/// tracking loads from the start, and the intro opens onto it.
void main() {
  setUp(() => globalHasPlayedBusIntro = false);

  Widget app({ThemeMode mode = ThemeMode.light, bool noAnimations = false}) => MaterialApp(
        theme: AppTheme.light(),
        darkTheme: AppTheme.dark(),
        themeMode: mode,
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(disableAnimations: noAnimations),
          child: child!,
        ),
        home: const BusIntroScreen(trackingOverride: _FakeTracking()),
      );

  final intro = find.byType(BusDriveIntro);
  final loaded = find.byType(_FakeTracking, skipOffstage: false); // in the tree, maybe not visible
  final visible = find.byType(_FakeTracking);

  for (final mode in [ThemeMode.light, ThemeMode.dark]) {
    for (final size in const [Size(320, 568), Size(360, 640), Size(390, 1000), Size(800, 1280), Size(844, 390)]) {
      testWidgets('plays to the end and opens tracking ($mode, $size)', (tester) async {
        tester.view.physicalSize = size * 2;
        tester.view.devicePixelRatio = 2;
        addTearDown(tester.view.reset);
        _FakeTracking.started = 0;
        await tester.pumpWidget(app(mode: mode));
        expect(loaded, findsOneWidget); // loading behind the intro from the first frame
        expect(visible, findsNothing);
        for (var ms = 0; ms < 2500; ms += 16) {
          await tester.pump(const Duration(milliseconds: 16));
        }
        expect(visible, findsNothing);
        for (var ms = 0; ms < 800; ms += 16) {
          await tester.pump(const Duration(milliseconds: 16));
        }
        expect(tester.takeException(), isNull);
        expect(intro, findsNothing);
        expect(visible, findsOneWidget);
        expect(_FakeTracking.started, 1); // same screen kept, not loaded twice
        expect(globalHasPlayedBusIntro, isTrue);
      });
    }
  }

  testWidgets('a tap opens tracking straight away', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 400));
    await tester.tap(intro);
    await tester.pump();
    expect(visible, findsOneWidget); // painted while the intro opens up
    await tester.tap(intro, warnIfMissed: false); // a second tap changes nothing
    await tester.pump(BusDriveIntro.reveal + const Duration(milliseconds: 20));
    await tester.pump();
    expect(intro, findsNothing);
    expect(visible, findsOneWidget);
  });

  testWidgets('plays only once after the app is opened', (tester) async {
    globalHasPlayedBusIntro = true;
    await tester.pumpWidget(app());
    expect(intro, findsNothing);
    expect(visible, findsOneWidget);
  });

  testWidgets('no intro when the phone removes animations', (tester) async {
    await tester.pumpWidget(app(noAnimations: true));
    expect(intro, findsNothing);
    expect(visible, findsOneWidget);
  });

  testWidgets('going back in the middle leaves nothing running', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 900));
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 4));
    expect(tester.takeException(), isNull);
    expect(globalHasPlayedBusIntro, isFalse); // not seen through, so it plays next time
  });
}

class _FakeTracking extends StatefulWidget {
  const _FakeTracking();
  static int started = 0;

  @override
  State<_FakeTracking> createState() => _FakeTrackingState();
}

class _FakeTrackingState extends State<_FakeTracking> {
  @override
  void initState() {
    super.initState();
    _FakeTracking.started++;
  }

  @override
  Widget build(BuildContext context) => const Scaffold(body: Center(child: Text('Map')));
}
