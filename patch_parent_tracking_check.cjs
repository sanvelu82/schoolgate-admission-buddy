const fs = require('fs');
const file = 'schoolgate_app/lib/screens/parent_home_screen.dart';
let code = fs.readFileSync(file, 'utf8');

const checkCode = `
                            final doc = await FirebaseFirestore.instance.collection('app_settings').doc('global').get();
                            final isEnabled = doc.data()?['parentTrackingEnabled'] ?? true;
                            if (!isEnabled) {
                              if (context.mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Tracking is currently disabled by the Transport Admin.')),
                                );
                              }
                              return;
                            }
`;

// Patch 1: The "Bus Tracking" Action Card onTap
const oldOnTap1 = `                          onTap: () {
                            final targetStudentId = (_parentData?.students.isNotEmpty == true && _selectedStudentIndex < _parentData!.students.length) 
                               ? _parentData!.students[_selectedStudentIndex].id 
                               : null;
                            Navigator.push(context,
                                MaterialPageRoute(builder: (_) => BusIntroScreen(targetStudentId: targetStudentId)));
                          },`;

const newOnTap1 = `                          onTap: () async {
${checkCode}
                            final targetStudentId = (_parentData?.students.isNotEmpty == true && _selectedStudentIndex < _parentData!.students.length) 
                               ? _parentData!.students[_selectedStudentIndex].id 
                               : null;
                            Navigator.push(context,
                                MaterialPageRoute(builder: (_) => BusIntroScreen(targetStudentId: targetStudentId)));
                          },`;

code = code.replace(oldOnTap1, newOnTap1);

// Patch 2: Track Live on the bus card
const oldOnTap2 = `                          onPressed: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(builder: (_) => BusIntroScreen(targetStudentId: student.id)),
                            );
                          },`;

const newOnTap2 = `                          onPressed: () async {
${checkCode}
                            Navigator.push(
                              context,
                              MaterialPageRoute(builder: (_) => BusIntroScreen(targetStudentId: student.id)),
                            );
                          },`;

code = code.replace(oldOnTap2, newOnTap2);

fs.writeFileSync(file, code);
console.log("Patched parent_home_screen.dart successfully.");
