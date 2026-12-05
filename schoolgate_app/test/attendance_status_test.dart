import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/utils/attendance_status.dart';

void main() {
  String status(String trip, bool morning, bool evening, {bool pickup = false}) => attendanceStatus(
      tripType: trip, scannedMorning: morning, scannedEvening: evening, emergencyPickup: pickup);

  test('morning trip', () {
    expect(status('morning', true, false), 'Present');
    expect(status('morning', false, false), 'Absent');
    expect(status('morning', false, true), 'Absent');
  });

  test('an evening scan is Present, with or without a morning scan', () {
    expect(status('evening', true, true), 'Present');
    expect(status('evening', false, true), 'Present');
  });

  test('Missing means scanned in the morning but not in the evening', () {
    expect(status('evening', true, false), 'Missing');
    expect(status('evening', false, false), 'Absent');
  });

  test('emergency pickup comes first', () {
    expect(status('evening', true, false, pickup: true), 'Emergency Pickup');
    expect(status('evening', true, true, pickup: true), 'Emergency Pickup');
  });

  test('only an absent student can be marked by hand, and only today', () {
    final now = DateTime(2026, 11, 28, 14, 30);
    String? blocker(String status, DateTime date) =>
        manualMarkBlocker(status: status, selectedDate: date, now: now);
    expect(blocker('Absent', DateTime(2026, 11, 28)), isNull);
    expect(blocker('Absent', DateTime(2026, 11, 27)), contains('today'));
    expect(blocker('Present', now), contains('absent'));
    expect(blocker('Missing', now), contains('absent'));
    expect(blocker('Emergency Pickup', now), contains('absent'));
  });
}
