import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/utils/bus_match.dart';

void main() {
  // (record ID, current number, old number as saved on students)
  const renamed = [
    ('tn29as5047', 'TN29AS5046', 'TN29AS5047'),
    ('tn42f4277', 'TN42F4377', 'TN42F4277'),
    ('tn70r0617', 'TN70R0612', 'TN70R0617'),
  ];
  const unchanged = [('tn29bw3180', 'TN29BW3180'), ('tn29dw7992', 'TN29DW7992')];

  bool check(String? student, String id, String? number) =>
      studentBelongsToBus(studentBus: student, busKeys: [id, number]);

  test('renamed buses accept both the old and the new number', () {
    for (final (id, current, old) in renamed) {
      expect(check(old, id, current), isTrue, reason: '$old on $id');
      expect(check(current, id, current), isTrue, reason: '$current on $id');
      expect(check(' ${current.toLowerCase()} ', id, current), isTrue);
    }
  });

  test('a student from another bus still raises the alert', () {
    final all = [
      for (final (id, current, old) in renamed) (id, current, [old, current]),
      for (final (id, current) in unchanged) (id, current, [current]),
    ];
    for (final (id, current, _) in all) {
      for (final (otherId, _, otherNumbers) in all) {
        if (otherId == id) continue;
        for (final student in otherNumbers) {
          expect(check(student, id, current), isFalse, reason: '$student on $id');
        }
      }
    }
  });

  test('without the bus number only the record ID matches', () {
    expect(check('TN29AS5047', 'tn29as5047', null), isTrue);
    expect(check('TN29AS5046', 'tn29as5047', null), isFalse);
  });

  test('the current number is shown, never the record ID', () {
    expect(currentBusNumber({'id': 'tn29as5047', 'busNumber': ' TN29AS5046 '}), 'TN29AS5046');
    expect(currentBusNumber({'busNumber': '', 'vehicleNumber': 'TN29AS5046'}), 'TN29AS5046');
    expect(currentBusNumber({'id': 'tn29as5047'}), isNull);
    expect(currentBusNumber(null), isNull);
  });

  test('missing data never blocks a scan', () {
    expect(check(null, 'tn29as5047', 'TN29AS5046'), isTrue);
    expect(check('', 'tn29as5047', 'TN29AS5046'), isTrue);
    expect(studentBelongsToBus(studentBus: 'TN29AS5046', busKeys: [null, '']), isTrue);
  });
}
