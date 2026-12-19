// ignore_for_file: subtype_of_sealed_class
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/utils/bus_driver_lookup.dart';

/// The `staff` collection as a parent or teacher sees it: like firestore.rules, it
/// refuses every query that is not "one person with role driver".
class _Staff extends Fake implements CollectionReference<Map<String, dynamic>> {
  _Staff(this.people, {this.failOn = const {}});
  final List<Map<String, dynamic>> people;

  /// Lookups by these fields fail (refused, or no network).
  final Set<String> failOn;

  /// What was asked, as `field=value`, in order, and what the rules refuse.
  final asked = <String>[];
  final refused = <String>[];

  @override
  Query<Map<String, dynamic>> where(Object field,
          {Object? isEqualTo, Object? isNotEqualTo, Object? isLessThan, Object? isLessThanOrEqualTo,
          Object? isGreaterThan, Object? isGreaterThanOrEqualTo, Object? arrayContains,
          Iterable<Object?>? arrayContainsAny, Iterable<Object?>? whereIn, Iterable<Object?>? whereNotIn, bool? isNull}) =>
      _Query(this, {field as String: isEqualTo}, null);

  @override
  Future<QuerySnapshot<Map<String, dynamic>>> get([GetOptions? options]) => _Query(this, const {}, null).get();
}

class _Query extends Fake implements Query<Map<String, dynamic>> {
  _Query(this.staff, this.filters, this.max);
  final _Staff staff;
  final Map<String, Object?> filters;
  final int? max;

  @override
  Query<Map<String, dynamic>> where(Object field,
          {Object? isEqualTo, Object? isNotEqualTo, Object? isLessThan, Object? isLessThanOrEqualTo,
          Object? isGreaterThan, Object? isGreaterThanOrEqualTo, Object? arrayContains,
          Iterable<Object?>? arrayContainsAny, Iterable<Object?>? whereIn, Iterable<Object?>? whereNotIn, bool? isNull}) =>
      _Query(staff, {...filters, field as String: isEqualTo}, max);

  @override
  Query<Map<String, dynamic>> limit(int limit) => _Query(staff, filters, limit);

  @override
  Future<QuerySnapshot<Map<String, dynamic>>> get([GetOptions? options]) async {
    final lookup = filters.entries.where((f) => f.key != 'role');
    staff.asked.add(lookup.map((f) => '${f.key}=${f.value}').join('&'));
    final allowed = filters['role'] == 'driver' && max == 1;
    if (!allowed) staff.refused.add(staff.asked.last);
    if (!allowed || lookup.any((f) => staff.failOn.contains(f.key))) {
      throw FirebaseException(plugin: 'cloud_firestore', code: 'permission-denied');
    }
    final found = staff.people.where((p) => filters.entries.every((f) => p[f.key] == f.value));
    return _Result([for (final p in found.take(1)) _Person(p)]);
  }
}

class _Result extends Fake implements QuerySnapshot<Map<String, dynamic>> {
  _Result(this.docs);
  @override
  final List<QueryDocumentSnapshot<Map<String, dynamic>>> docs;
}

class _Person extends Fake implements QueryDocumentSnapshot<Map<String, dynamic>> {
  _Person(this._data);
  final Map<String, dynamic> _data;
  @override
  Map<String, dynamic> data() => _data;
}

void main() {
  final linked = {'role': 'driver', 'name': 'Linked', 'phone': '9000000001', 'assignedBusId': 'b1'};
  final oldLink = {'role': 'driver', 'name': 'Old link', 'phone': '9000000002', 'busId': 'b1'};
  final byPhone = {'role': 'driver', 'name': 'By phone', 'phone': '9000000003'};
  final bus = {'busNumber': 'BUS1', 'driver': '+91 90000 00003', 'driverName': 'On the bus'};

  Future<BusDriver> find(_Staff staff, [Map<String, dynamic>? busData]) =>
      findBusDriver(staff: staff, busId: 'b1', bus: busData ?? bus);

  test('looks in order: website link, old link, phone, then the name on the bus', () async {
    expect((await find(_Staff([byPhone, oldLink, linked]))).name, 'Linked');
    expect((await find(_Staff([byPhone, oldLink]))).name, 'Old link');
    expect(await find(_Staff([byPhone])), (name: 'By phone', phone: '9000000003'));

    final nobody = _Staff([]);
    expect((await find(nobody)).name, 'On the bus');
    expect(nobody.asked, [
      'assignedBusId=b1',
      'busId=b1',
      'phone=9000000003', 'phone=+91 90000 00003',
      'mobile=9000000003', 'mobile=+91 90000 00003',
      'phoneNumber=9000000003', 'phoneNumber=+91 90000 00003',
    ]);
  });

  test('a linked driver takes one query', () async {
    final staff = _Staff([linked]);
    await find(staff);
    expect(staff.asked, ['assignedBusId=b1']);
  });

  test('never sends a query a parent is refused', () async {
    for (final people in [<Map<String, dynamic>>[], [linked], [oldLink], [byPhone]]) {
      final staff = _Staff(people);
      await find(staff);
      expect(staff.refused, isEmpty);
    }
  });

  test('one refused lookup does not stop the next ones', () async {
    expect((await find(_Staff([oldLink], failOn: {'assignedBusId'}))).name, 'Old link');
    expect((await find(_Staff([byPhone], failOn: {'assignedBusId', 'busId'}))).name, 'By phone');
    expect((await find(_Staff([linked], failOn: {'assignedBusId', 'busId', 'phone', 'mobile', 'phoneNumber'}))).name,
        'On the bus');
  });

  test('only a driver is named, not a teacher on the same bus or with the same phone', () async {
    final teacher = {'role': 'teacher', 'name': 'Teacher', 'phone': '9000000003', 'assignedBusId': 'b1'};
    expect((await find(_Staff([teacher]))).name, 'On the bus');
  });

  test('a driver record without a name falls through to the next lookup', () async {
    expect((await find(_Staff([{...linked, 'name': ' '}, byPhone]))).name, 'By phone');
  });

  test('nothing known gives an empty name and only the two link lookups', () async {
    for (final empty in [<String, dynamic>{}, {'driver': '', 'driverName': null}]) {
      final staff = _Staff([]);
      expect(await find(staff, empty), (name: '', phone: ''));
      expect(staff.asked, ['assignedBusId=b1', 'busId=b1']);
    }
    expect(await findBusDriver(staff: _Staff([]), busId: 'b1', bus: null), (name: '', phone: ''));
  });

  test('uses the phone saved on the bus when the name comes from the bus', () async {
    expect(await find(_Staff([]), {'driverName': 'On the bus', 'driverPhone': '9000000009'}),
        (name: 'On the bus', phone: '9000000009'));
  });
}
