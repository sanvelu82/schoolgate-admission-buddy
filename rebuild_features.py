import re
import os

path = "schoolgate_app/lib/screens/driver_students_page.dart"
with open(path, 'rb') as f:
    data = f.read().decode('utf-8')

# 1. Add _activeFilter and _emergencyPickups
data = data.replace(
    "Map<String, List<Map<String, dynamic>>> _studentsByStop = {};",
    "Map<String, List<Map<String, dynamic>>> _studentsByStop = {};\n  Set<String> _emergencyPickups = {};\n  String _activeFilter = 'Total';"
)

# 2. Add _getStudentStatus and update build() counting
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
data = re.sub(r"  @override\r?\n  Widget build\(BuildContext context\) \{", helper, data)

old_count_block = r"    final currentScans = _tripType == 'morning' \? _morningScans : _eveningScans;.*?    }"
new_count_block = """    int present = 0;
    int absent = 0;
    int missing = 0;
    int unscheduledEvening = 0;

    for (final s in _busStudents) {
      final status = _getStudentStatus(s);
      if (status == 'Present') present++;
      else if (status == 'Absent') absent++;
      else if (status == 'Missing') missing++;
      else if (status == 'Absent on Morning') unscheduledEvening++;
    }

    Map<String, List<Map<String, dynamic>>> filteredStudentsByStop = {};
    for (final stop in _studentsByStop.keys) {
      final students = _studentsByStop[stop]!.where((s) {
        if (_activeFilter == 'Total') return true;
        return _getStudentStatus(s) == _activeFilter;
      }).toList();
      if (students.isNotEmpty) {
        filteredStudentsByStop[stop] = students;
      }
    }"""
data = re.sub(old_count_block, new_count_block, data, flags=re.DOTALL)

# 3. Add Missing & Absent on Morning to Stats Row
old_stats_row = r"                  _buildStatColumn\('Total', _busStudents\.length\.toString\(\), Colors\.blue\),.*?                \],"
new_stats_row = """                  _buildStatColumn('Total', _busStudents.length.toString(), Colors.blue),
                  _buildStatColumn('Present', present.toString(), Colors.green),
                  _buildStatColumn('Absent', absent.toString(), Colors.grey),
                  if (_tripType == 'evening')
                    _buildStatColumn('Missing', missing.toString(), Colors.red),
                  if (_tripType == 'evening')
                    _buildStatColumn('Absent on\\nMorning', unscheduledEvening.toString(), Colors.orange),
                ],"""
data = re.sub(old_stats_row, new_stats_row, data, flags=re.DOTALL)


# 4. Modify ListView.builder to use filteredStudentsByStop and add guest students
old_list = r"              \? const Center\(child: Text\('No students assigned to this bus\.'\)\)\r?\n              : ListView\.builder\(.*?\n.*?return Column\("
new_list = """              ? const Center(child: Text('No students assigned to this bus.'))
              : ListView.builder(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  itemCount: filteredStudentsByStop.keys.length + 1,
                  itemBuilder: (context, index) {
                    if (index == filteredStudentsByStop.keys.length) {
                      final guestList = _tripType == 'morning' ? _morningGuestStudents : _eveningGuestStudents;
                      if (guestList.isEmpty || _activeFilter != 'Total') return const SizedBox.shrink();
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Divider(thickness: 2),
                          const Padding(
                            padding: EdgeInsets.symmetric(vertical: 12, horizontal: 4),
                            child: Row(
                              children: [
                                Icon(Icons.people_outline, size: 20, color: Colors.purple),
                                SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    "Other Bus Student Here",
                                    style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16, color: Colors.black87),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          ...guestList.map((s) => _buildStudentCard(s)).toList(),
                          const SizedBox(height: 24),
                        ],
                      );
                    }

                    final stopName = filteredStudentsByStop.keys.elementAt(index);
                    final studentsInStop = filteredStudentsByStop[stopName]!;
                    
                    return Column("""
data = re.sub(old_list, new_list, data, flags=re.DOTALL)

# 5. Modify _buildStatColumn to handle tap
old_stat_column = r"  Widget _buildStatColumn\(String label, String value, Color color\) \{\r?\n    return Container\("
new_stat_column = """  Widget _buildStatColumn(String label, String value, Color color) {
    final isActive = _activeFilter == label.replaceAll('\\n', ' ');
    return GestureDetector(
      onTap: () {
        setState(() {
          _activeFilter = isActive ? 'Total' : label.replaceAll('\\n', ' ');
        });
      },
      child: Container(
"""
data = re.sub(old_stat_column, new_stat_column, data)

old_stat_decoration = r"        decoration: BoxDecoration\(\r?\n          color: color\.withOpacity\(0\.1\),\r?\n          borderRadius: BorderRadius\.circular\(12\),\r?\n        \),\r?\n        child: Column\(\r?\n          children: \[\r?\n            Text\(value, style: TextStyle\(fontSize: 20, fontWeight: FontWeight\.bold, color: color\)\),\r?\n            Text\(label, style: TextStyle\(fontSize: 12, color: color\.withOpacity\(0\.8\), fontWeight: FontWeight\.w500\)\),\r?\n          \],\r?\n        \),"
new_stat_decoration = """        decoration: BoxDecoration(
          color: isActive ? color.withOpacity(0.15) : Colors.transparent,
          border: Border.all(color: isActive ? color.withOpacity(0.5) : Colors.transparent),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          children: [
            Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: color)),
            Text(label, style: TextStyle(fontSize: 11, color: isActive ? color : Colors.grey, fontWeight: FontWeight.w600), textAlign: TextAlign.center),
          ],
        ),"""
data = re.sub(old_stat_decoration, new_stat_decoration, data, flags=re.DOTALL)

# 6. Update _buildStudentCard colors and logic
old_card_logic = r"    Color bgColor = Colors\.white;\r?\n    Color borderColor = Colors\.transparent;\r?\n    \r?\n    if \(isScannedNow\) \{\r?\n      bgColor = Colors\.green\.shade50;\r?\n      borderColor = Colors\.green\.shade300;\r?\n    \} else if \(isScannedOnOtherBus\) \{\r?\n      bgColor = Colors\.yellow\.shade100;\r?\n      borderColor = Colors\.yellow\.shade600;\r?\n    \}"
new_card_logic = """    Color bgColor = Colors.white;
    Color borderColor = Colors.transparent;
    
    if (isScannedNow) {
      bgColor = Colors.green.shade50;
      borderColor = Colors.green.shade300;
    } else if (isScannedOnOtherBus) {
      bgColor = Colors.yellow.shade100;
      borderColor = Colors.yellow.shade600;
    } else if (_tripType == 'evening' && wasScannedMorning) {
      final isPickedUp = (sid != null && _emergencyPickups.contains(sid)) || (alternativeId != null && _emergencyPickups.contains(alternativeId));
      if (isPickedUp) {
        bgColor = Colors.orange.shade50;
        borderColor = Colors.orange.shade400;
      } else {
        bgColor = Colors.red.shade50;
        borderColor = Colors.red.shade400;
      }
    } else if (_tripType == 'evening' && !wasScannedMorning && isScannedNow) {
      bgColor = Colors.cyan.shade50;
      borderColor = Colors.cyan.shade400;
    }"""
data = re.sub(old_card_logic, new_card_logic, data)

# 7. Add Absent on Morning label to the student card
old_card_subtitle = r"                    Text\('Reg: \$reg • Class: \$cls', style: TextStyle\(fontSize: 12, color: Colors\.grey\.shade600\)\),"
new_card_subtitle = """                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Reg: $reg • Class: $cls', style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
                        if (_tripType == 'evening' && !wasScannedMorning && !isScannedOnOtherBus && isScannedNow)
                          Text('🔵 Absent on Morning', style: TextStyle(fontSize: 12, color: Colors.cyan.shade800, fontWeight: FontWeight.bold)),
                      ],
                    ),"""
data = re.sub(old_card_subtitle, new_card_subtitle, data)


with open(path, 'wb') as f:
    f.write(data.encode('utf-8'))

print("SUCCESS")
