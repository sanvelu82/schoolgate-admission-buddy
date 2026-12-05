import 'package:flutter/material.dart';
import '../../models/complaint.dart';
import '../../theme/app_theme.dart';
import '../../widgets/zest.dart';

class ComplaintsTab extends StatelessWidget {
  final List<String> classes;

  const ComplaintsTab({Key? key, required this.classes}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    // Mock data for complaints
    final List<Complaint> mockComplaints = [
      Complaint(
        id: '1',
        title: 'Too much homework',
        description: 'My child is spending 3 hours on math homework every day.',
        classSection: 'Class 5 - Section A',
        parentId: 'parent123',
        timestamp: DateTime.now().subtract(const Duration(days: 1)),
      ),
      Complaint(
        id: '2',
        title: 'Bullying concern',
        description: 'Someone is making fun of my kid during recess.',
        classSection: 'Class 5 - Section B',
        parentId: 'parent456',
        timestamp: DateTime.now().subtract(const Duration(days: 2)),
      ),
    ];

    return Padding(
      padding: const EdgeInsets.all(16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              ZestRingIcon(icon: Icons.report_problem_rounded, color: p.accent, size: 48),
              const SizedBox(width: 12),
              Text('Parent Complaints', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.4)),
            ],
          ),
          const SizedBox(height: 24),
          Expanded(
            child: ListView.builder(
              itemCount: mockComplaints.length,
              itemBuilder: (context, index) {
                final complaint = mockComplaints[index];
                return Card(
                  elevation: 0,
                  margin: const EdgeInsets.symmetric(vertical: 8),
                  child: ListTile(
                    contentPadding: const EdgeInsets.all(16),
                    title: Text(complaint.title, style: const TextStyle(fontWeight: FontWeight.w600)),
                    subtitle: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const SizedBox(height: 8),
                        Text(complaint.description),
                        const SizedBox(height: 12),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              complaint.classSection,
                              style: TextStyle(color: p.textTertiary, fontWeight: FontWeight.w600, fontSize: 12),
                            ),
                            Text(
                              '${complaint.timestamp.day}/${complaint.timestamp.month}/${complaint.timestamp.year}',
                              style: TextStyle(color: p.textTertiary, fontSize: 12),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
