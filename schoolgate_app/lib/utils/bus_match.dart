/// The bus's current number, or null when its record has none.
///
/// Show this, not the record ID: the ID keeps the bus's first number forever, so
/// after a rename it looks like the old number.
String? currentBusNumber(Map<String, dynamic>? bus) {
  for (final field in const ['busNumber', 'number', 'vehicleNumber']) {
    final number = bus?[field]?.toString().trim() ?? '';
    if (number.isNotEmpty) return number;
  }
  return null;
}

/// Whether a student's saved bus number refers to the bus being scanned on.
///
/// A bus keeps the record ID created from its first number, even after the
/// number is edited. Student records can hold either one, so [busKeys] should
/// contain both the record ID and the bus's current number.
///
/// Returns true when there is nothing to compare, so a scan is never blocked
/// just because data is missing.
bool studentBelongsToBus({required String? studentBus, required Iterable<String?> busKeys}) {
  String clean(String? value) => (value ?? '').toLowerCase().trim();

  final student = clean(studentBus);
  final keys = busKeys.map(clean).where((k) => k.isNotEmpty).toList();
  if (student.isEmpty || keys.isEmpty) return true;

  return keys.any((key) => student == key || student.contains(key) || key.contains(student));
}
