import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

const int wrongBusKeepDays = 7;

/// A student who tried to board a bus other than the one they are assigned to.
class WrongBusEntry {
  final String id;
  final String studentName;
  final String gradeSection;
  final String assignedBus;
  final String currentBus;
  final DateTime at;
  const WrongBusEntry({
    required this.id,
    required this.studentName,
    required this.gradeSection,
    required this.assignedBus,
    required this.currentBus,
    required this.at,
  });
}

/// Alerts of the last [wrongBusKeepDays] days, newest first. One range filter
/// on a single field: no index needed, and older alerts are never read.
Stream<List<WrongBusEntry>> watchWrongBus() {
  final since = Timestamp.fromDate(DateTime.now().subtract(const Duration(days: wrongBusKeepDays)));
  return FirebaseFirestore.instance
      .collection('adminAlerts')
      .where('timestamp', isGreaterThan: since)
      .snapshots()
      .map((snap) {
    final out = <WrongBusEntry>[];
    for (final d in snap.docs) {
      final m = d.data();
      if (m['type'] != 'wrong_bus_boarding') continue;
      final at = (m['timestamp'] as Timestamp?)?.toDate();
      if (at == null) continue;
      out.add(WrongBusEntry(
        id: d.id,
        studentName: (m['studentName'] ?? 'Student').toString(),
        gradeSection: (m['gradeSection'] ?? '').toString(),
        assignedBus: (m['assignedBus'] ?? 'Unknown').toString(),
        currentBus: (m['currentBus'] ?? 'Unknown').toString(),
        at: at,
      ));
    }
    out.sort((a, b) => b.at.compareTo(a.at));
    return out;
  });
}

class WrongBusScreen extends StatelessWidget {
  const WrongBusScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      backgroundColor: p.background,
      appBar: const ZestTopBar(title: 'Boarded a different bus'),
      body: StreamBuilder<List<WrongBusEntry>>(
        stream: watchWrongBus(),
        builder: (context, snap) {
          if (snap.hasError) {
            return Center(child: Text('Could not load the list.', style: TextStyle(color: p.textSecondary)));
          }
          if (!snap.hasData) return const ZestSkeletonList(count: 4, itemHeight: 84, padding: EdgeInsets.fromLTRB(16, 16, 16, 0));
          final list = snap.data!;
          if (list.isEmpty) {
            return const ZestEmptyState(icon: Icons.verified_rounded, title: 'No one boarded a different bus in the last 7 days');
          }
          final rows = <Widget>[];
          String? last;
          for (final e in list) {
            final label = _dayLabel(e.at);
            if (label != last) {
              rows.add(Padding(
                padding: EdgeInsets.only(top: last == null ? 0 : 10, bottom: 8, left: 4),
                child: Row(children: [
                  Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: p.textSecondary)),
                  const SizedBox(width: 8),
                  Text('${list.where((x) => _dayLabel(x.at) == label).length}',
                      style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: p.textTertiary)),
                ]),
              ));
              last = label;
            }
            rows.add(ZestFadeIn(index: rows.length, child: _tile(p, e)));
          }
          rows.add(Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text('Kept for $wrongBusKeepDays days.',
                textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: p.textTertiary)),
          ));
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
            physics: const BouncingScrollPhysics(),
            children: rows,
          );
        },
      ),
    );
  }

  static String _dayLabel(DateTime t) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final day = DateTime(t.year, t.month, t.day);
    if (day == today) return 'Today';
    if (day == today.subtract(const Duration(days: 1))) return 'Yesterday';
    return DateFormat('EEEE, d MMM').format(day);
  }

  Widget _tile(AppPalette p, WrongBusEntry e) {
    Widget bus(String label, String number, Color c) => Expanded(
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            decoration: BoxDecoration(color: c.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: TextStyle(fontSize: 11, color: p.textSecondary, fontWeight: FontWeight.w600)),
              const SizedBox(height: 2),
              Text(number.toUpperCase(),
                  maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: c)),
            ]),
          ),
        );
    final when = DateFormat('h:mm a').format(e.at);
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(20)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Text(e.studentName,
                style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: p.textPrimary)),
          ),
          Text(when, style: TextStyle(fontSize: 12, color: p.textTertiary, fontWeight: FontWeight.w600)),
        ]),
        if (e.gradeSection.isNotEmpty && e.gradeSection != '-')
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Text(e.gradeSection, style: TextStyle(fontSize: 13, color: p.textSecondary)),
          ),
        const SizedBox(height: 10),
        Row(children: [
          bus('Assigned bus', e.assignedBus, p.success),
          Padding(padding: const EdgeInsets.symmetric(horizontal: 6), child: Icon(Icons.arrow_forward_rounded, size: 18, color: p.textTertiary)),
          bus('Boarded bus', e.currentBus, p.danger),
        ]),
      ]),
    );
  }
}
