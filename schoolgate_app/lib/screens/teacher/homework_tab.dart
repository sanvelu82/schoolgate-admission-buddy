import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../services/auth_service.dart';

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
      return const Center(child: CircularProgressIndicator(color: Colors.blue));
    }

    return SingleChildScrollView(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.book, color: Colors.blue, size: 32),
              const SizedBox(width: 12),
              const Text('Post Homework', style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
            ],
          ),
          const SizedBox(height: 16),
          
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.blue.shade50,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: Colors.blue.shade100),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Posting to your assigned classes:', style: TextStyle(color: Colors.blueGrey, fontSize: 14)),
                const SizedBox(height: 8),
                Text(
                  _classes.isEmpty ? 'No Class Assigned' : 'Class: ${_classes.join(", ")}',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
                Text(
                  _sections.isEmpty ? 'No Section Assigned' : 'Section: ${_sections.join(", ")}',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                ),
              ],
            ),
          ),
          
          const SizedBox(height: 24),
          
          if (_classes.isEmpty || _sections.isEmpty)
            const Center(
              child: Padding(
                padding: EdgeInsets.all(20.0),
                child: Text('You need to be assigned to at least one class and section to post homework.', 
                  textAlign: TextAlign.center, style: TextStyle(color: Colors.red)),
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
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      elevation: 2,
                      child: Padding(
                        padding: const EdgeInsets.all(16.0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text('Subject ${index + 1}', style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                                if (_homeworkItems.length > 1)
                                  IconButton(
                                    icon: const Icon(Icons.delete, color: Colors.red),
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
                      foregroundColor: Colors.blue,
                      side: const BorderSide(color: Colors.blue),
                      minimumSize: const Size(double.infinity, 50),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                  ),
                  
                  const SizedBox(height: 24),
                  
                  SizedBox(
                    width: double.infinity,
                    height: 50,
                    child: ElevatedButton(
                      onPressed: _isSubmitting ? null : _submitHomework,
                      style: ElevatedButton.styleFrom(
                        backgroundColor: Colors.blue, 
                        foregroundColor: Colors.white,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      ),
                      child: _isSubmitting 
                        ? const CircularProgressIndicator(color: Colors.white)
                        : const Text('Send Homework', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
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
