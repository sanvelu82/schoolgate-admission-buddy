import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../services/auth_service.dart';
import '../../theme/app_theme.dart';
import '../../widgets/zest.dart';

class HomeworkItem {
  String? subject;
  TextEditingController descriptionController = TextEditingController();
}

class HomeworkTab extends StatefulWidget {
  final List<String> classes;

  const HomeworkTab({Key? key, required this.classes}) : super(key: key);

  @override
  State<HomeworkTab> createState() => _HomeworkTabState();
}

class _HomeworkTabState extends State<HomeworkTab> {
  AppPalette get p => context.palette;
  final _formKey = GlobalKey<FormState>();
  
  List<String> _classes = [];
  List<String> _sections = [];
  bool _isLoading = true;
  bool _isSubmitting = false;
  
  final List<HomeworkItem> _homeworkItems = [HomeworkItem()];

  final List<String> _subjects = [
    'Tamil',
    'English',
    'Mathematics',
    'Science/EVS',
    'Social Science',
    'Computer Science',
    'Hindi',
    'Custom'
  ];

  @override
  void initState() {
    super.initState();
    _loadTeacherData();
  }

  Future<void> _loadTeacherData() async {
    final user = context.read<AuthService>().currentUser;
    if (user != null) {
      _classes = user.classes ?? [];
      _sections = user.sections ?? [];
      
      // Fetch fresh data from Firestore
      if (user.role == 'teacher' || user.role == 'staff') {
        try {
          final doc = await FirebaseFirestore.instance.collection('staff').doc(user.id).get();
          if (doc.exists) {
            final data = doc.data() as Map<String, dynamic>;
            _classes = (data['classes'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? _classes;
            _sections = (data['sections'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? _sections;
          }
        } catch (_) {}
      }
    }
    if (mounted) setState(() => _isLoading = false);
  }

  @override
  void dispose() {
    for (var item in _homeworkItems) {
      item.descriptionController.dispose();
    }
    super.dispose();
  }

  void _addHomeworkItem() {
    setState(() {
      _homeworkItems.add(HomeworkItem());
    });
  }

  void _removeHomeworkItem(int index) {
    if (_homeworkItems.length > 1) {
      setState(() {
        _homeworkItems[index].descriptionController.dispose();
        _homeworkItems.removeAt(index);
      });
    }
  }

  Future<void> _submitHomework() async {
    if (_formKey.currentState!.validate()) {
      if (_classes.isEmpty || _sections.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('You are not assigned to any class or section.')),
        );
        return;
      }

      setState(() => _isSubmitting = true);
      try {
        final batch = FirebaseFirestore.instance.batch();
        final homeworkRef = FirebaseFirestore.instance.collection('homeworks');
        final now = DateTime.now().toIso8601String();
        
        int count = 0;
        for (final item in _homeworkItems) {
          if (item.subject != null && item.descriptionController.text.trim().isNotEmpty) {
            // Create a homework document for each class-section combination assigned
            for (final c in _classes) {
              for (final s in _sections) {
                final docRef = homeworkRef.doc();
                batch.set(docRef, {
                  'className': c,
                  'section': s,
                  'subject': item.subject,
                  'description': item.descriptionController.text.trim(),
                  'date': now,
                  'type': 'homework'
                });
                count++;
              }
            }
          }
        }
        
        if (count > 0) {
          await batch.commit();
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Homework posted successfully and parents notified!')),
            );
            // Reset form
            for (var item in _homeworkItems) {
              item.descriptionController.dispose();
            }
            setState(() {
              _homeworkItems.clear();
              _homeworkItems.add(HomeworkItem());
            });
          }
        } else {
          if (mounted) {
            ScaffoldMessenger.of(context).showSnackBar(
              const SnackBar(content: Text('Please enter at least one subject and description.')),
            );
          }
        }
      } catch (e) {
        if (mounted) {
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
        }
      } finally {
        if (mounted) setState(() => _isSubmitting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return Center(child: CircularProgressIndicator(color: p.info));
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ZestRingIcon(icon: Icons.menu_book_rounded, color: p.accent, size: 48),
              const SizedBox(width: 12),
              Text('Post Homework', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.4)),
            ],
          ),
          const SizedBox(height: 16),
          
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: p.surface,
              borderRadius: BorderRadius.circular(22),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Posting to your assigned classes:', style: TextStyle(color: p.textTertiary, fontSize: 14)),
                const SizedBox(height: 8),
                Text(
                  _classes.isEmpty ? 'No Class Assigned' : 'Class: ${_classes.join(", ")}',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                ),
                Text(
                  _sections.isEmpty ? 'No Section Assigned' : 'Section: ${_sections.join(", ")}',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16),
                ),
              ],
            ),
          ),
          
          const SizedBox(height: 24),
          
          if (_classes.isEmpty || _sections.isEmpty)
            Center(
              child: Padding(
                padding: const EdgeInsets.all(20.0),
                child: Text('You need to be assigned to at least one class and section to post homework.', 
                  textAlign: TextAlign.center, style: TextStyle(color: p.danger)),
              ),
            )
          else
            Form(
              key: _formKey,
              child: Column(
                children: [
                  ...List.generate(_homeworkItems.length, (index) {
                    final item = _homeworkItems[index];
                    return Card(
                      margin: const EdgeInsets.only(bottom: 16),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
                      elevation: 0,
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text('Subject ${index + 1}', style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 16)),
                                if (_homeworkItems.length > 1)
                                  IconButton(
                                    icon: Icon(Icons.delete, color: p.danger),
                                    onPressed: () => _removeHomeworkItem(index),
                                    tooltip: 'Remove',
                                  ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            DropdownButtonFormField<String>(
                              value: item.subject,
                              decoration: const InputDecoration(labelText: 'Select Subject', border: OutlineInputBorder()),
                              items: _subjects.map((s) => DropdownMenuItem(value: s, child: Text(s))).toList(),
                              onChanged: (val) => setState(() => item.subject = val),
                              validator: (value) => value == null ? 'Please select a subject' : null,
                            ),
                            const SizedBox(height: 16),
                            TextFormField(
                              controller: item.descriptionController,
                              maxLines: 3,
                              decoration: const InputDecoration(labelText: 'Description / Message', border: OutlineInputBorder()),
                              validator: (value) => value == null || value.isEmpty ? 'Please enter a description' : null,
                            ),
                          ],
                        ),
                      ),
                    );
                  }),
                  
                  const SizedBox(height: 8),
                  
                  OutlinedButton.icon(
                    onPressed: _addHomeworkItem,
                    icon: const Icon(Icons.add),
                    label: const Text('Add Another Subject'),
                    style: OutlinedButton.styleFrom(
                      foregroundColor: p.textPrimary,
                      side: BorderSide(color: p.border),
                      minimumSize: const Size(double.infinity, 52),
                      shape: const StadiumBorder(),
                    ),
                  ),
                  
                  const SizedBox(height: 24),
                  
                  SizedBox(
                    width: double.infinity,
                    height: 50,
                    child: ElevatedButton(
                      onPressed: _isSubmitting ? null : _submitHomework,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: p.accent,
                        foregroundColor: p.onAccent,
                        shape: const StadiumBorder(),
                      ),
                      child: _isSubmitting 
                        ? const CircularProgressIndicator(color: Colors.white)
                        : const Text('Send Homework', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
