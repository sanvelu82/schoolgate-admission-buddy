import 'package:flutter_test/flutter_test.dart';
import 'package:live_tracking_app/app.dart';

void main() {
  testWidgets('App should load and display the driver dashboard', (WidgetTester tester) async {
    await tester.pumpWidget(App());

    // Verify that the driver dashboard is displayed
    expect(find.text('Driver Dashboard'), findsOneWidget);
  });

  testWidgets('App should navigate to live tracking page', (WidgetTester tester) async {
    await tester.pumpWidget(App());

    // Simulate a tap on the live tracking button
    await tester.tap(find.byKey(Key('liveTrackingButton')));
    await tester.pumpAndSettle();

    // Verify that the live tracking page is displayed
    expect(find.text('Live Tracking'), findsOneWidget);
  });
}