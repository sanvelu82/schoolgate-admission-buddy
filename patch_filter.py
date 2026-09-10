import re

path = "schoolgate_app/lib/screens/driver_students_page.dart"
with open(path, 'rb') as f:
    data = f.read().decode('utf-8')

# 1. Add the helper method before build()
helper = """
  String _getStudentStatus(Map<String, dynamic> student) {
    final sid = student['docId']?.toString();
    final altId = student['id']?.toString();
    if (sid == null) return 'Absent';

    final currentScans = _tripType == 'morning' ? _morningScans : _eveningScans;
    final otherScans = _tripType == 'morning' ? _morningOtherBusScans : _eveningOtherBusScans;
    
    final isScannedNow = currentScans.contains(sid) || (altId != null && currentScans.contains(altId));
    final isScannedOther = otherScans.contains(sid) || (altId != null && otherScans.contains(altId));
    
    final wasMorning = _morningScans.contains(sid) || (altId != null && _morningScans.contains(altId));
    final wasMorningOther = _morningOtherBusScans.contains(sid) || (altId != null && _morningOtherBusScans.contains(altId));

    if (isScannedNow || isScannedOther) {
      if (_tripType == 'evening' && !(wasMorning || wasMorningOther)) {
        return 'Absent on Morning';
      }
      return 'Present';
    } else {
      if (_tripType == 'evening' && (wasMorning || wasMorningOther)) {
        return 'Missing';
      }
      return 'Absent';
    }
  }

  @override
  Widget build(BuildContext context) {"""
data = data.replace('  @override\n  Widget build(BuildContext context) {', helper)
data = data.replace('  @override\r\n  Widget build(BuildContext context) {', helper)

# 2. Replace the counting block inside build()
old_count_block_regex = r"    final currentScans = _tripType == 'morning' \? _morningScans : _eveningScans;.*?    }"

new_count_block = """    int present = 0;
    int absent = 0;
    int missing = 0; // Present morning, absent evening
    int unscheduledEvening = 0; // Absent morning, present evening

    for (final s in _busStudents) {
      final status = _getStudentStatus(s);
      if (status == 'Present') present++;
      else if (status == 'Absent') absent++;
      else if (status == 'Missing') missing++;
      else if (status == 'Absent on Morning') unscheduledEvening++;
    }

    // Filter students
    Map<String, List<Map<String, dynamic>>> filteredStudentsByStop = {};
    for (final stop in _studentsByStop.keys) {
      final students = _studentsByStop[stop]!.where((s) {
        if (_activeFilter == 'Total') return true;
        final status = _getStudentStatus(s);
        if (_activeFilter == 'Absent on\\nMorning' || _activeFilter == 'Absent on Morning') {
          return status == 'Absent on Morning';
        }
        return status == _activeFilter;
      }).toList();
      if (students.isNotEmpty) {
        filteredStudentsByStop[stop] = students;
      }
    }"""

data = re.sub(old_count_block_regex, new_count_block, data, flags=re.DOTALL)

# 3. Rename "Unscheduled Evening" to "Absent on Morning" in _buildStatColumn
data = data.replace("'Unscheduled\\nEvening'", "'Absent on\\nMorning'")
data = data.replace("Unscheduled Evening", "Absent on Morning")

# 4. Use filteredStudentsByStop instead of _studentsByStop in ListView
data = data.replace("itemCount: _studentsByStop.keys.length + 1,", "itemCount: filteredStudentsByStop.keys.length + 1,")
data = data.replace("if (index == _studentsByStop.keys.length) {", "if (index == filteredStudentsByStop.keys.length) {")
data = data.replace("final stopName = _studentsByStop.keys.elementAt(index);", "final stopName = filteredStudentsByStop.keys.elementAt(index);")
data = data.replace("final studentsInStop = _studentsByStop[stopName]!;", "final studentsInStop = filteredStudentsByStop[stopName]!;")

# Also need to fix the case where _studentsByStop wasn't used but might be inside _buildStudentCard text
data = data.replace("🔵 Unscheduled Evening", "🔵 Absent on Morning")

with open(path, 'wb') as f:
    f.write(data.encode('utf-8'))

print("SUCCESS")
