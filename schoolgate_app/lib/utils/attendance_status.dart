/// Works out each student's attendance for one trip.
library;

class AttendanceStatus {
  static const present = 'Present';
  static const missing = 'Missing';
  static const absent = 'Absent';
  static const emergencyPickup = 'Emergency Pickup';
}

/// [scannedMorning] and [scannedEvening] include scans on any bus.
///
/// A student scanned on this trip is always Present. In the evening, a student
/// who was scanned in the morning but not yet in the evening is Missing.
String attendanceStatus({
  required String tripType,
  required bool scannedMorning,
  required bool scannedEvening,
  bool emergencyPickup = false,
}) {
  if (emergencyPickup) return AttendanceStatus.emergencyPickup;
  final evening = tripType == 'evening';
  if (evening ? scannedEvening : scannedMorning) return AttendanceStatus.present;
  if (evening && scannedMorning) return AttendanceStatus.missing;
  return AttendanceStatus.absent;
}

/// Returns null if a student can be marked present by hand, otherwise why not.
///
/// Only an Absent student can be marked, and only for today, because a record
/// is always saved with the current date and time.
String? manualMarkBlocker({required String status, required DateTime selectedDate, required DateTime now}) {
  if (status != AttendanceStatus.absent) return 'Only an absent student can be marked present';
  final isToday =
      selectedDate.year == now.year && selectedDate.month == now.month && selectedDate.day == now.day;
  return isToday ? null : "Attendance can only be marked for today";
}
