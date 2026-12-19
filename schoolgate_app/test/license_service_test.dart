import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/services/license_service.dart';

void main() {
  final now = DateTime(2027, 1, 15, 12);
  const svv = 'agenticai-recuitment';
  const other = 'abc-school';

  bool on(Map<String, dynamic>? data, {bool exists = true, String project = other}) =>
      LicenseService.isOn(exists: exists, data: data, projectId: project, now: now);

  test('missing license: SVV runs, a new school is paused', () {
    expect(on(null, exists: false, project: svv), isTrue);
    expect(on(null, exists: false), isFalse);
  });

  test('manual pause and not-activated plan', () {
    expect(on({'paused': true, 'validUntil': Timestamp.fromDate(now.add(const Duration(days: 90)))}), isFalse);
    expect(on({'plan': 'none'}), isFalse);
  });

  test('runs until end date + grace, then pauses', () {
    final ended3DaysAgo = Timestamp.fromDate(now.subtract(const Duration(days: 3)));
    expect(on({'plan': 'paid', 'validUntil': ended3DaysAgo}), isTrue); // inside 7-day grace
    expect(on({'plan': 'paid', 'validUntil': ended3DaysAgo, 'graceDays': 2}), isFalse);
    expect(on({'plan': 'trial', 'validUntil': Timestamp.fromDate(now.add(const Duration(days: 1)))}), isTrue);
  });

  test('no end date runs', () {
    expect(on({'plan': 'paid'}), isTrue);
  });
}
