import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'dart:io';

import '../services/firebase_service.dart';
import 'driver_students_page.dart';

class BusStudentListScreen extends StatefulWidget {
  final String busId;
  final String busNumber;

  const BusStudentListScreen({
    Key? key,
    required this.busId,
    required this.busNumber,
  }) : super(key: key);

  @override
  State<BusStudentListScreen> createState() => _BusStudentListScreenState();
}

class _BusStudentListScreenState extends State<BusStudentListScreen> {
  bool _isExporting = false;

  Future<void> _exportData() async {
    setState(() => _isExporting = true);
    try {
      final firebase = context.read<FirebaseService>();
      final students = await firebase.getStudentsForBus(widget.busId);
      
      if (students.isEmpty) {
        if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('No data to export')));
        setState(() => _isExporting = false);
        return;
      }

      // Sort by pickupLocation then studentName
      students.sort((a, b) {
        final stopA = (a['pickupLocation']?.toString() ?? '').toLowerCase();
        final stopB = (b['pickupLocation']?.toString() ?? '').toLowerCase();
        final comp = stopA.compareTo(stopB);
        if (comp != 0) return comp;
        
        final nameA = (a['studentFullName']?.toString() ?? '').toLowerCase();
        final nameB = (b['studentFullName']?.toString() ?? '').toLowerCase();
        return nameA.compareTo(nameB);
      });

      List<List<dynamic>> rows = [];
      // Headers
      rows.add(["Reg No", "Student Name", "Class", "Section", "Stop Name", "Parent Mobile", "Student Photo"]);

      // Data
      for (var s in students) {
        rows.add([
          s['registrationNumber'] ?? '',
          s['studentFullName'] ?? '',
          s['classApplyingFor'] ?? '',
          s['section'] ?? '',
          s['pickupLocation'] ?? '',
          s['fatherMobile'] ?? s['motherMobile'] ?? '',
          s['studentPhoto'] ?? '',
        ]);
      }

      // Generate CSV string manually
      String csvData = rows.map((row) {
        return row.map((e) {
          String val = e.toString().replaceAll('"', '""');
          return '"$val"';
        }).join(',');
      }).join('\n');
      
      final directory = await getApplicationDocumentsDirectory();
      final path = "${directory.path}/bus_${widget.busNumber}_students.csv";
      final file = File(path);
      await file.writeAsString(csvData);

      await Share.shareXFiles(
        [XFile(path)], 
        text: 'Student List for Bus ${widget.busNumber}'
      );
    } catch (e) {
      debugPrint('Export error: $e');
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Failed to export: $e')));
      }
    } finally {
      if (mounted) setState(() => _isExporting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.grey.shade50,
      appBar: AppBar(
        title: Text('Bus ${widget.busNumber} Attendance', style: const TextStyle(fontWeight: FontWeight.bold, color: Colors.white, fontSize: 18)),
        flexibleSpace: Container(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [Colors.purple.shade600, Colors.purpleAccent.shade200],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
          ),
        ),
        elevation: 0,
        actions: [
          _isExporting
              ? const Padding(padding: EdgeInsets.all(16.0), child: SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2)))
              : IconButton(
                  icon: const Icon(Icons.download, color: Colors.white),
                  tooltip: 'Export CSV',
                  onPressed: _exportData,
                ),
        ],
      ),
      body: DriverStudentsPage(
        busId: widget.busId,
        isAdmin: true,
      ),
    );
  }
}
