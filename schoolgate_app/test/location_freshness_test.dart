import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/utils/location_freshness.dart';

void main() {
  final now = DateTime(2026, 11, 28, 13, 0, 0);

  test('live only within two minutes', () {
    expect(isLocationLive(now, now), isTrue);
    expect(isLocationLive(now.subtract(const Duration(seconds: 120)), now), isTrue);
    expect(isLocationLive(now.subtract(const Duration(seconds: 121)), now), isFalse);
    expect(isLocationLive(now.add(const Duration(seconds: 30)), now), isTrue);
    expect(isLocationLive(now.add(const Duration(minutes: 6)), now), isFalse);
    expect(isLocationLive(null, now), isFalse);
  });

  test('describes when an old location was sent', () {
    expect(describeUpdateTime(DateTime(2026, 11, 28, 9, 5), now), 'today, 9:05 AM');
    expect(describeUpdateTime(DateTime(2026, 11, 27, 16, 59), now), 'yesterday, 4:59 PM');
    expect(describeUpdateTime(DateTime(2026, 11, 12, 8, 5), now), '12 Nov, 8:05 AM');
    expect(describeUpdateTime(DateTime(2025, 12, 31, 8, 5), now), '31 Dec 2025, 8:05 AM');
    expect(describeUpdateTime(null, now), 'time unknown');
  });

  test('yesterday works just after midnight', () {
    expect(describeUpdateTime(DateTime(2026, 11, 27, 23, 59), DateTime(2026, 11, 28, 0, 5)),
        'yesterday, 11:59 PM');
  });

  test('compact status line', () {
    expect(locationStatusText(now, now), 'Live bus location');
    expect(locationStatusText(DateTime(2026, 11, 27, 16, 59), now), 'Last updated yesterday, 4:59 PM');
  });
}
