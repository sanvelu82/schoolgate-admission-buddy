import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/foundation.dart';

/// Who drives a bus. [name] is empty when it is not known.
typedef BusDriver = ({String name, String phone});

/// Finds the driver of a bus, best match first:
///  1. the driver linked to the bus on the website (`assignedBusId`),
///  2. a driver linked the old way (`busId`),
///  3. the driver whose phone number is saved on the bus,
///  4. the name saved on the bus itself.
///
/// Parents and teachers may only look up staff with `role == 'driver'`, one at a
/// time (firestore.rules, `match /staff`). Any other staff query is refused, so
/// every lookup here goes through [_oneDriver]. A lookup that fails does not stop
/// the ones after it.
Future<BusDriver> findBusDriver({
  required CollectionReference staff,
  required String busId,
  required Map<String, dynamic>? bus,
}) async {
  final busPhone = _text(bus, const ['driver', 'driverId', 'driverPhone']);
  final digits = busPhone.replaceAll(RegExp(r'\D'), '');
  // The website saves staff phones as 10 digits; the bus may hold "+91 …".
  final phones = {
    if (digits.length > 10) digits.substring(digits.length - 10) else if (digits.length == 10) digits,
    if (busPhone.isNotEmpty) busPhone,
  };

  final lookups = <(String, String)>[
    ('assignedBusId', busId),
    ('busId', busId),
    for (final field in const ['phone', 'mobile', 'phoneNumber'])
      for (final phone in phones) (field, phone),
  ];
  for (final (field, value) in lookups) {
    final driver = await _oneDriver(staff, field, value);
    final name = _text(driver, const ['name', 'displayName']);
    if (name.isNotEmpty) {
      final phone = _text(driver, const ['phone', 'mobile', 'phoneNumber']);
      return (name: name, phone: phone.isNotEmpty ? phone : busPhone);
    }
  }

  final savedPhone = _text(bus, const ['driverPhone']);
  return (name: _text(bus, const ['driverName']), phone: savedPhone.isNotEmpty ? savedPhone : busPhone);
}

Future<Map<String, dynamic>?> _oneDriver(CollectionReference staff, String field, String value) async {
  try {
    final found = await staff
        .where('role', isEqualTo: 'driver')
        .where(field, isEqualTo: value)
        .limit(1)
        .get();
    return found.docs.isEmpty ? null : found.docs.first.data() as Map<String, dynamic>?;
  } catch (e) {
    debugPrint('Driver lookup by $field failed: $e');
    return null;
  }
}

/// The first of [fields] that has a value.
String _text(Map<String, dynamic>? data, List<String> fields) {
  for (final field in fields) {
    final value = data?[field]?.toString().trim() ?? '';
    if (value.isNotEmpty) return value;
  }
  return '';
}
