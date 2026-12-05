import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../services/auth_service.dart';
import '../../services/firebase_service.dart';
import '../../theme/app_theme.dart';

class StudentMarkState {
  final DocumentSnapshot studentDoc;
  final TextEditingController scoreController;
  String? existingMarkId;
  bool isUploading = false;

  StudentMarkState({
    required this.studentDoc,
    required this.scoreController,
    this.existingMarkId,
  });
}

class ExamMarksTab extends StatefulWidget {
  const ExamMarksTab({super.key});

  @override
  State<ExamMarksTab> createState() => _ExamMarksTabState();
}

class _ExamMarksTabState extends State<ExamMarksTab> {
  AppPalette get p => context.palette;
  final FirebaseService _firebaseService = FirebaseService();

  String? _assignedClass;
  String? _assignedSection;
  
  bool _isLoading = true;
  bool _showForm = false;
  
  late String _currentWeekTitle;
  String _examTitle = '';
  List<String> _historyTitles = [];
  bool _isCurrentWeekUploaded = false;

  final TextEditingController _maxScoreController = TextEditingController(text: '100');
  final TextEditingController _descriptionController = TextEditingController();

  List<StudentMarkState> _studentStates = [];

  @override
  void initState() {
    super.initState();
    _currentWeekTitle = _getCurrentWeekExamTitle();
    _loadHistory();
  }

  String _getCurrentWeekExamTitle() {
    final now = DateTime.now();
    final daysToSaturday = DateTime.saturday - now.weekday; 
    final saturday = now.add(Duration(days: daysToSaturday));

    final firstDayOfMonth = DateTime(saturday.year, saturday.month, 1);
    int firstSaturdayOffset = DateTime.saturday - firstDayOfMonth.weekday;
    if (firstSaturdayOffset < 0) {
      firstSaturdayOffset += 7;
    }
    final firstSaturday = firstDayOfMonth.add(Duration(days: firstSaturdayOffset));
    
    int weekNumber = 1 + ((saturday.day - firstSaturday.day) / 7).floor();
    
    final monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    final monthStr = monthNames[saturday.month - 1];
    
    return '$monthStr (Week $weekNumber)';
  }

  Future<void> _fetchAssignedClassAndSection() async {
    final user = context.read<AuthService>().currentUser;
    if (user == null) return;

    if (user.role == 'teacher' || user.role == 'staff') {
      try {
        final doc = await FirebaseFirestore.instance.collection('staff').doc(user.id).get();
        if (doc.exists) {
          final data = doc.data() as Map<String, dynamic>;
          final classes = (data['classes'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? [];
          final sections = (data['sections'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? [];
          if (classes.isNotEmpty) _assignedClass = classes.first;
          if (sections.isNotEmpty) _assignedSection = sections.first;
        }
      } catch (_) {}
    }
    
    _assignedClass ??= (user.classes?.isNotEmpty == true ? user.classes!.first : null);
    _assignedSection ??= (user.sections?.isNotEmpty == true ? user.sections!.first : null);
  }

  Future<void> _loadHistory() async {
    await _fetchAssignedClassAndSection();

    if (_assignedClass == null || _assignedSection == null) {
      if (mounted) setState(() => _isLoading = false);
      return;
    }

    try {
      final marksSnapshot = await FirebaseFirestore.instance
          .collection('marks')
          .where('className', isEqualTo: _assignedClass)
          .where('section', isEqualTo: _assignedSection)
          .get();

      final Set<String> uniqueTitles = {};
      for (var doc in marksSnapshot.docs) {
        final title = doc.data()['title'] as String?;
        if (title != null && title.isNotEmpty) {
          uniqueTitles.add(title);
        }
      }

      _historyTitles = uniqueTitles.toList()..sort((a, b) => b.compareTo(a)); // simple sort desc
      _isCurrentWeekUploaded = _historyTitles.contains(_currentWeekTitle);
    } catch (e) {
      // Handle error
    }

    if (mounted) {
      setState(() {
        _isLoading = false;
      });
    }
  }

  Future<void> _startForm(String title) async {
    setState(() {
      _examTitle = title;
      _showForm = true;
      _isLoading = true;
    });

    final students = await _firebaseService.getTeacherStudents([_assignedClass!], [_assignedSection!]);

    final marksSnapshot = await FirebaseFirestore.instance
        .collection('marks')
        .where('className', isEqualTo: _assignedClass)
        .where('section', isEqualTo: _assignedSection)
        .where('title', isEqualTo: _examTitle)
        .get();

    final marksMap = <String, DocumentSnapshot>{};
    String? commonDescription;
    String? commonMaxScore;

    for (var markDoc in marksSnapshot.docs) {
      final data = markDoc.data();
      final studentId = data['studentId'] as String?;
      if (studentId != null) {
        marksMap[studentId] = markDoc;
      }
      if (commonDescription == null && data['description'] != null) {
        commonDescription = data['description'] as String?;
      }
      if (commonMaxScore == null && data['maxScore'] != null) {
        commonMaxScore = data['maxScore'].toString();
      }
    }

    if (commonDescription != null) _descriptionController.text = commonDescription;
    if (commonMaxScore != null) _maxScoreController.text = commonMaxScore;

    final List<StudentMarkState> states = [];
    for (var student in students) {
      final existingMark = marksMap[student.id];
      String initialScore = '';
      if (existingMark != null) {
        final score = existingMark.data() as Map<String, dynamic>;
        initialScore = (score['score'] ?? '').toString();
      }
      
      states.add(StudentMarkState(
        studentDoc: student,
        scoreController: TextEditingController(text: initialScore),
        existingMarkId: existingMark?.id,
      ));
    }

    if (mounted) {
      setState(() {
        _studentStates = states;
        _isLoading = false;
      });
    }
  }

  @override
  void dispose() {
    _maxScoreController.dispose();
    _descriptionController.dispose();
    for (var state in _studentStates) {
      state.scoreController.dispose();
    }
    super.dispose();
  }

  Future<void> _uploadStudentMark(int index) async {
    final state = _studentStates[index];
    final scoreText = state.scoreController.text.trim();
    if (scoreText.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Please enter a score first')));
      return;
    }

    final double? score = double.tryParse(scoreText);
    if (score == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Invalid score format')));
      return;
    }

    setState(() => state.isUploading = true);

    try {
      final user = context.read<AuthService>().currentUser;
      final markData = {
        'studentId': state.studentDoc.id,
        'className': _assignedClass,
        'section': _assignedSection,
        'subject': 'Weekly Exam',
        'title': _examTitle,
        'description': _descriptionController.text.trim(),
        'score': score,
        'maxScore': double.tryParse(_maxScoreController.text.trim()) ?? 100.0,
        'date': DateTime.now().toIso8601String(),
        'teacherId': user?.id ?? '',
        'type': 'exam_mark'
      };

      if (state.existingMarkId != null) {
        // Update
        await FirebaseFirestore.instance.collection('marks').doc(state.existingMarkId).update(markData);
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Mark updated successfully!')));
        }
      } else {
        // Create
        final docRef = await FirebaseFirestore.instance.collection('marks').add(markData);
        state.existingMarkId = docRef.id;
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Mark uploaded and parents notified!')));
        }
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
      }
    } finally {
      if (mounted) setState(() => state.isUploading = false);
    }
  }

  Widget _buildHistoryList() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text('Exam Marks', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.4)),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: p.accentSoft,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(
                '$_assignedClass - $_assignedSection',
                style: TextStyle(fontWeight: FontWeight.w600, color: p.accent),
              ),
            )
          ],
        ),
        const SizedBox(height: 24),

        SizedBox(
          width: double.infinity,
          height: 50,
          child: ElevatedButton.icon(
            onPressed: _isCurrentWeekUploaded ? null : () => _startForm(_currentWeekTitle),
            icon: const Icon(Icons.add_circle_outline),
            label: Text(
              _isCurrentWeekUploaded ? 'Already Uploaded for this week' : 'Upload This Week ($_currentWeekTitle)',
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
            ),
            style: ElevatedButton.styleFrom(
              backgroundColor: p.accent,
              foregroundColor: p.onAccent,
              disabledBackgroundColor: p.border,
              disabledForegroundColor: p.textSecondary,
              shape: const StadiumBorder(),
            ),
          ),
        ),

        const SizedBox(height: 32),
        Text('Previous Weeks', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: p.textPrimary)),
        const SizedBox(height: 12),
        
        if (_historyTitles.isEmpty)
          Padding(
            padding: const EdgeInsets.all(24.0),
            child: Center(child: Text('No exam marks history found.', style: TextStyle(color: p.textTertiary))),
          )
        else
          ListView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: _historyTitles.length,
            itemBuilder: (context, index) {
              final title = _historyTitles[index];
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
                elevation: 0,
                child: ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                  leading: CircleAvatar(
                    backgroundColor: p.info,
                    child: const Icon(Icons.assignment_turned_in, color: Colors.white),
                  ),
                  title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => _startForm(title),
                ),
              );
            },
          ),
      ],
    );
  }

  Widget _buildForm() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            IconButton(
              icon: const Icon(Icons.arrow_back),
              onPressed: () {
                setState(() {
                  _showForm = false;
                  _isLoading = true;
                });
                _loadHistory();
              },
            ),
            const Text('Upload Exam Marks', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600)),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: p.accentSoft,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Text(
                '$_assignedClass - $_assignedSection',
                style: TextStyle(fontWeight: FontWeight.w600, color: p.accent),
              ),
            )
          ],
        ),
        const SizedBox(height: 24),
        
        Card(
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
          child: Padding(
            padding: const EdgeInsets.all(16.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                TextFormField(
                  initialValue: _examTitle,
                  readOnly: true,
                  decoration: const InputDecoration(
                    labelText: 'Exam Week',
                    border: OutlineInputBorder(),
                    filled: true,
                    fillColor: Colors.black12,
                  ),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: TextFormField(
                        controller: _descriptionController,
                        decoration: const InputDecoration(labelText: 'Description (Optional)', border: OutlineInputBorder()),
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      flex: 1,
                      child: TextFormField(
                        controller: _maxScoreController,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Max Score', border: OutlineInputBorder()),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        
        const SizedBox(height: 24),
        const Text('Students List', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        const SizedBox(height: 12),
        
        if (_studentStates.isEmpty)
          const Text('No students found in this class.')
        else
          ListView.builder(
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            itemCount: _studentStates.length,
            itemBuilder: (context, index) {
              final state = _studentStates[index];
              final data = state.studentDoc.data() as Map<String, dynamic>;
              final studentName = data['name'] ?? data['studentFullName'] ?? 'Unknown';
              
              final bool isUploaded = state.existingMarkId != null;

              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                  child: Row(
                    children: [
                      Expanded(
                        flex: 3,
                        child: Text(
                          studentName, 
                          style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(width: 16),
                      Expanded(
                        flex: 2,
                        child: TextFormField(
                          controller: state.scoreController,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(
                            labelText: 'Score',
                            border: OutlineInputBorder(),
                            contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 16),
                      SizedBox(
                        width: 90,
                        child: state.isUploading
                          ? const Center(child: SizedBox(width: 24, height: 24, child: CircularProgressIndicator()))
                          : ElevatedButton(
                              onPressed: () => _uploadStudentMark(index),
                              style: ElevatedButton.styleFrom(
                                backgroundColor: isUploaded ? p.success : p.accent,
                                foregroundColor: isUploaded ? Colors.white : p.onAccent,
                                padding: const EdgeInsets.symmetric(horizontal: 0),
                                minimumSize: const Size(0, 44),
                                shape: const StadiumBorder(),
                              ),
                              child: Text(isUploaded ? 'Update' : 'Upload'),
                            ),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return Center(child: CircularProgressIndicator(color: p.accent));
    }

    if (_assignedClass == null || _assignedSection == null) {
      return Center(
        child: Text('No class or section assigned.', style: TextStyle(fontSize: 16, color: p.textTertiary)),
      );
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: _showForm ? _buildForm() : _buildHistoryList(),
    );
  }
}
