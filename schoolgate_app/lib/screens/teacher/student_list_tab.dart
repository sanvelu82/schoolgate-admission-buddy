import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../models/auth_user.dart';
import '../../services/auth_service.dart';
import '../../services/firebase_service.dart';

class StudentListTab extends StatefulWidget {
  const StudentListTab({super.key});

  @override
  State<StudentListTab> createState() => _StudentListTabState();
}

class _StudentListTabState extends State<StudentListTab> {
  final FirebaseService _firebaseService = FirebaseService();
  bool _isLoading = true;
  List<DocumentSnapshot> _students = [];

  @override
  void initState() {
    super.initState();
    _loadStudents();
  }

  Future<void> _loadStudents() async {
    final user = context.read<AuthService>().currentUser;
    if (user != null) {
      List<String> classes = user.classes ?? [];
      List<String> sections = user.sections ?? [];
      
      // Fetch fresh data from Firestore to avoid stale login session state
      if (user.role == 'teacher' || user.role == 'staff') {
        try {
          final doc = await FirebaseFirestore.instance.collection('staff').doc(user.id).get();
          if (doc.exists) {
            final data = doc.data() as Map<String, dynamic>;
            classes = (data['classes'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? classes;
            sections = (data['sections'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? sections;
          }
        } catch (_) {}
      }

      final students = await _firebaseService.getTeacherStudents(classes, sections);
      if (mounted) {
        setState(() {
          _students = students;
          _isLoading = false;
        });
      }
    }
  }

  Future<void> _callParent(String? phoneNumber) async {
    if (phoneNumber == null || phoneNumber.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Phone number not available for this parent')),
      );
      return;
    }
    final Uri url = Uri(scheme: 'tel', path: phoneNumber);
    if (await canLaunchUrl(url)) {
      await launchUrl(url);
    } else {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Could not launch dialer')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const Center(child: CircularProgressIndicator(color: Colors.pink));
    }

    if (_students.isEmpty) {
      return const Center(
        child: Text(
          'No students assigned to your classes and sections yet.',
          style: TextStyle(color: Colors.grey, fontSize: 16),
        ),
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(16.0),
      itemCount: _students.length,
      itemBuilder: (context, index) {
        final data = _students[index].data() as Map<String, dynamic>;
        final studentName = data['name'] ?? data['studentFullName'] ?? 'Unknown Student';
        final className = data['classApplyingFor'] ?? '';
        final section = data['section'] ?? '';
        final parentPhone = data['fatherMobile'] ?? data['motherMobile'] ?? data['parentPhone'] ?? '';

        return Card(
          margin: const EdgeInsets.only(bottom: 12.0),
          elevation: 2,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          child: ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            leading: CircleAvatar(
              backgroundColor: Colors.pink.shade50,
              child: Text(
                studentName.isNotEmpty ? studentName[0].toUpperCase() : 'S',
                style: const TextStyle(color: Colors.pink, fontWeight: FontWeight.bold),
              ),
            ),
            title: Text(studentName, style: const TextStyle(fontWeight: FontWeight.bold)),
            subtitle: Text('Class $className - $section'),
            trailing: IconButton(
              icon: const Icon(Icons.phone, color: Colors.green),
              onPressed: () => _callParent(parentPhone),
              tooltip: 'Call Parent',
            ),
          ),
        );
      },
    );
  }
}
