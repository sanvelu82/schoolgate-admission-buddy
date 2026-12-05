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
