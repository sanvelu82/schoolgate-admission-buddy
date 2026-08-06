import 'dart:io';
import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

class ViewFuelBillsScreen extends StatefulWidget {
  final String busId;
  final String busNumber;

  const ViewFuelBillsScreen({
    Key? key,
    required this.busId,
    required this.busNumber,
  }) : super(key: key);

  @override
  State<ViewFuelBillsScreen> createState() => _ViewFuelBillsScreenState();
}

class _ViewFuelBillsScreenState extends State<ViewFuelBillsScreen> {
  DateTimeRange? _selectedDateRange;

  Future<void> _pickDateRange() async {
    final picked = await showDateRangePicker(
      context: context,
      firstDate: DateTime(2020),
      lastDate: DateTime.now(),
      initialDateRange: _selectedDateRange,
    );
    if (picked != null) {
      setState(() {
        // Adjust end date to include the entire day
        _selectedDateRange = DateTimeRange(
          start: picked.start,
          end: picked.end.add(const Duration(hours: 23, minutes: 59, seconds: 59)),
        );
      });
    }
  }

  Future<void> _exportToCSV(List<QueryDocumentSnapshot> docs) async {
    if (docs.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('No data to export.')));
      return;
    }

    try {
      List<List<dynamic>> rows = [];
      // Header row
      rows.add([
        'Date',
        'Bus Number',
        'Amount (Rs)',
        'Litres',
        'Odometer',
        'Logged By'
      ]);

      for (var doc in docs) {
        final data = doc.data() as Map<String, dynamic>;
        final dateObj = (data['date'] as Timestamp?)?.toDate();
        final dateStr = dateObj != null ? DateFormat('dd MMM yyyy, hh:mm a').format(dateObj) : 'N/A';

        rows.add([
          dateStr,
          data['busNumber'] ?? widget.busNumber,
          data['amount'] ?? 0,
          data['litres'] ?? 0,
          data['odometer'] ?? 0,
          data['loggedBy'] ?? 'Unknown'
        ]);
      }

      // Generate CSV string manually
      String csv = rows.map((row) {
        return row.map((e) {
          String val = e.toString().replaceAll('"', '""');
          return '"$val"';
        }).join(',');
      }).join('\n');

      final directory = await getTemporaryDirectory();
      final sanitizedBusNumber = widget.busNumber.replaceAll(RegExp(r'[^a-zA-Z0-9]'), '_');
      final dateStr = DateFormat('yyyyMMdd_HHmmss').format(DateTime.now());
      final path = '${directory.path}/fuel_bills_${sanitizedBusNumber}_$dateStr.csv';
      
      final file = File(path);
      await file.writeAsString(csv);

      await Share.shareXFiles([XFile(path)], text: 'Fuel Bills for Bus ${widget.busNumber}');
    } catch (e) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error exporting CSV: $e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('Fuel Bills - Bus ${widget.busNumber}'),
        backgroundColor: Colors.orange.shade700,
        foregroundColor: Colors.white,
        actions: [
          IconButton(
            icon: const Icon(Icons.date_range),
            tooltip: 'Filter by Date',
            onPressed: _pickDateRange,
          ),
          if (_selectedDateRange != null)
            IconButton(
              icon: const Icon(Icons.clear),
              tooltip: 'Clear Filter',
              onPressed: () {
                setState(() {
                  _selectedDateRange = null;
                });
              },
            ),
        ],
      ),
      body: StreamBuilder<QuerySnapshot>(
        stream: FirebaseFirestore.instance
            .collection('fuelBills')
            .where('busId', isEqualTo: widget.busId)
            .snapshots(),
        builder: (context, snapshot) {
          if (snapshot.hasError) {
            return Center(child: Text('Error: ${snapshot.error}'));
          }
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator());
          }

          var docs = snapshot.data?.docs.toList() ?? [];

          // Sort manually in Dart to avoid needing a Firebase Composite Index
          docs.sort((a, b) {
            final aData = a.data() as Map<String, dynamic>;
            final bData = b.data() as Map<String, dynamic>;
            final aDate = (aData['date'] as Timestamp?)?.toDate() ?? DateTime.fromMillisecondsSinceEpoch(0);
            final bDate = (bData['date'] as Timestamp?)?.toDate() ?? DateTime.fromMillisecondsSinceEpoch(0);
            return bDate.compareTo(aDate); // descending
          });

          // Local filtering by date range
          if (_selectedDateRange != null) {
            docs = docs.where((doc) {
              final data = doc.data() as Map<String, dynamic>;
              final dateObj = (data['date'] as Timestamp?)?.toDate();
              if (dateObj == null) return false;
              return dateObj.isAfter(_selectedDateRange!.start) &&
                  dateObj.isBefore(_selectedDateRange!.end);
            }).toList();
          }

          return Column(
            children: [
              if (_selectedDateRange != null)
                Container(
                  width: double.infinity,
                  color: Colors.orange.shade50,
                  padding: const EdgeInsets.all(8.0),
                  child: Text(
                    'Showing: ${DateFormat('dd MMM yyyy').format(_selectedDateRange!.start)} - ${DateFormat('dd MMM yyyy').format(_selectedDateRange!.end)}',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontWeight: FontWeight.bold, color: Colors.orange.shade800),
                  ),
                ),
              Expanded(
                child: docs.isEmpty
                    ? const Center(child: Text('No fuel bills found.', style: TextStyle(fontSize: 16, color: Colors.grey)))
                    : ListView.builder(
                        padding: const EdgeInsets.all(16),
                        itemCount: docs.length,
                        itemBuilder: (context, index) {
                          final doc = docs[index];
                          final data = doc.data() as Map<String, dynamic>;
                          final dateObj = (data['date'] as Timestamp?)?.toDate();
                          final dateStr = dateObj != null ? DateFormat('dd MMM yyyy, hh:mm a').format(dateObj) : 'N/A';
                          final amount = data['amount'] ?? 0;
                          final litres = data['litres'] ?? 0;
                          final odometer = data['odometer'] ?? 0;
                          final loggedBy = data['loggedBy'] ?? 'Unknown';

                          return Card(
                            elevation: 2,
                            margin: const EdgeInsets.only(bottom: 12),
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                            child: Padding(
                              padding: const EdgeInsets.all(16.0),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Text(
                                        dateStr,
                                        style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16),
                                      ),
                                      Text(
                                        '₹$amount',
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          fontSize: 18,
                                          color: Colors.green.shade700,
                                        ),
                                      ),
                                    ],
                                  ),
                                  const Divider(),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Column(
                                        crossAxisAlignment: CrossAxisAlignment.start,
                                        children: [
                                          Text('Litres: $litres L', style: TextStyle(color: Colors.grey.shade800)),
                                          const SizedBox(height: 4),
                                          Text('Odometer: $odometer km', style: TextStyle(color: Colors.grey.shade800)),
                                        ],
                                      ),
                                      Column(
                                        crossAxisAlignment: CrossAxisAlignment.end,
                                        children: [
                                          const Text('Logged By:', style: TextStyle(fontSize: 12, color: Colors.grey)),
                                          Text(loggedBy, style: const TextStyle(fontWeight: FontWeight.w500)),
                                        ],
                                      ),
                                    ],
                                  )
                                ],
                              ),
                            ),
                          );
                        },
                      ),
              ),
              Padding(
                padding: const EdgeInsets.all(16.0),
                child: SizedBox(
                  width: double.infinity,
                  child: ElevatedButton.icon(
                    icon: const Icon(Icons.download),
                    label: const Text('Export to CSV'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Colors.orange.shade700,
                      foregroundColor: Colors.white,
                      padding: const EdgeInsets.symmetric(vertical: 16),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    onPressed: () => _exportToCSV(docs),
                  ),
                ),
              )
            ],
          );
        },
      ),
    );
  }
}
