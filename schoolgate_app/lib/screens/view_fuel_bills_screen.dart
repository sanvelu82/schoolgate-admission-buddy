import 'dart:io';
import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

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
  AppPalette get p => context.palette;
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
      backgroundColor: p.background,
      appBar: ZestTopBar(
        title: 'Fuel bills',
        trailing: IconButton(
          icon: Icon(Icons.calendar_month_rounded, color: p.textPrimary),
          tooltip: 'Filter by Date',
          onPressed: _pickDateRange,
        ),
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
            return Center(child: CircularProgressIndicator(color: p.accent));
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

          num total = 0;
          for (final d in docs) {
            final v = (d.data() as Map<String, dynamic>)['amount'];
            if (v is num) total += v;
          }

          return Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(kZestGutter, 4, kZestGutter, 8),
                child: ZestScoreHeader(
                  icon: Icons.local_gas_station_rounded,
                  color: p.warning,
                  title: '₹${total % 1 == 0 ? total.toInt() : total.toStringAsFixed(2)}',
                  strong: '${docs.length}',
                  subtitle: 'bills · Bus ${widget.busNumber}',
                ),
              ),
              if (_selectedDateRange != null)
                Padding(
                  padding: const EdgeInsets.fromLTRB(kZestGutter, 4, kZestGutter, 4),
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(16, 6, 6, 6),
                    decoration: BoxDecoration(color: p.warningSoft, borderRadius: BorderRadius.circular(24)),
                    child: Row(
                      children: [
                        Icon(Icons.date_range_rounded, size: 18, color: p.warning),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            '${DateFormat('dd MMM yyyy').format(_selectedDateRange!.start)} - ${DateFormat('dd MMM yyyy').format(_selectedDateRange!.end)}',
                            style: TextStyle(fontWeight: FontWeight.w600, color: p.warning, fontSize: 13),
                          ),
                        ),
                        IconButton(
                          icon: Icon(Icons.close_rounded, color: p.warning, size: 18),
                          tooltip: 'Clear Filter',
                          visualDensity: VisualDensity.compact,
                          onPressed: () {
                            setState(() {
                              _selectedDateRange = null;
                            });
                          },
                        ),
                      ],
                    ),
                  ),
                ),
              Expanded(
                child: docs.isEmpty
                    ? const ZestEmptyState(icon: Icons.receipt_long_rounded, title: 'No fuel bills found.')
                    : ListView.builder(
                        padding: const EdgeInsets.fromLTRB(kZestGutter, 8, kZestGutter, 8),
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

                          return Padding(
                            padding: const EdgeInsets.only(bottom: 12),
                            child: ZestCard(
                              padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Text(
                                          dateStr,
                                          style: TextStyle(fontWeight: FontWeight.w500, fontSize: 15, color: p.textPrimary, letterSpacing: -0.2),
                                        ),
                                      ),
                                      Text(
                                        '₹$amount',
                                        style: TextStyle(fontWeight: FontWeight.w600, fontSize: 20, color: p.textPrimary, letterSpacing: -0.5),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 10),
                                  Divider(height: 1, color: p.border.withOpacity(0.7)),
                                  const SizedBox(height: 10),
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text('Litres: $litres L', style: TextStyle(color: p.textSecondary, fontSize: 13)),
                                            const SizedBox(height: 3),
                                            Text('Odometer: $odometer km', style: TextStyle(color: p.textSecondary, fontSize: 13)),
                                          ],
                                        ),
                                      ),
                                      Column(
                                        crossAxisAlignment: CrossAxisAlignment.end,
                                        children: [
                                          Text('Logged by', style: TextStyle(fontSize: 12, color: p.textTertiary)),
                                          Text('$loggedBy', style: TextStyle(fontWeight: FontWeight.w500, color: p.textPrimary)),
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
              SafeArea(
                top: false,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(kZestGutter, 8, kZestGutter, 12),
                  child: ZestPillButton(
                    label: 'Export to CSV',
                    icon: Icons.download_rounded,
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
