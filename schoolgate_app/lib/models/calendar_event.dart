import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import '../utils/replay_latest.dart';

/// Academic calendar event. Mirrors functions/src/calendarLogic.ts.
///
/// The whole academic year is ONE Firestore document,
/// academicCalendar/{"2026-27"}, with every event in its `events` map, so the
/// app reads one document per year (plus one read per change while open).
class CalendarEvent {
  final String id;
  final String title;
  final String type; // holiday | exam | ptm | event | other
  final String start; // YYYY-MM-DD
  final String end; // YYYY-MM-DD
  final String? time; // HH:MM
  final List<String> classes; // empty = all classes
  final String? description;

  const CalendarEvent({
    required this.id,
    required this.title,
    required this.type,
    required this.start,
    required this.end,
    this.time,
    this.classes = const [],
    this.description,
  });

  static final _day = RegExp(r'^\d{4}-\d{2}-\d{2}$');

  /// Null when the stored entry is not a usable event.
  static CalendarEvent? fromMap(String id, dynamic raw) {
    if (raw is! Map) return null;
    final title = (raw['title'] ?? '').toString().trim();
    final start = (raw['start'] ?? '').toString();
    var end = (raw['end'] ?? '').toString();
    if (title.isEmpty || !_day.hasMatch(start)) return null;
    if (!_day.hasMatch(end) || end.compareTo(start) < 0) end = start;
    final type = (raw['type'] ?? '').toString();
    final time = (raw['time'] ?? '').toString().trim();
    final desc = (raw['description'] ?? '').toString().trim();
    return CalendarEvent(
      id: id,
      title: title,
      type: eventTypes.containsKey(type) ? type : 'other',
      start: start,
      end: end,
      time: time.isEmpty ? null : time,
      classes: (raw['classes'] is List)
          ? (raw['classes'] as List).map((e) => e.toString().trim()).where((e) => e.isNotEmpty).toList()
          : const [],
      description: desc.isEmpty ? null : desc,
    );
  }

  bool occursOn(String day) => start.compareTo(day) <= 0 && day.compareTo(end) <= 0;
  bool get isMultiDay => start != end;
  int get days => parseDay(end).difference(parseDay(start)).inDays + 1;

  /// Whether a child in one of [childClasses] should see it.
  bool isForAny(Iterable<String> childClasses) =>
      classes.isEmpty || childClasses.isEmpty || classes.any(childClasses.contains);

  EventTypeInfo get info => eventTypes[type] ?? eventTypes['other']!;

  String get time12 {
    if (time == null) return '';
    final parts = time!.split(':');
    final h = int.tryParse(parts[0]) ?? 0;
    final m = parts.length > 1 ? parts[1] : '00';
    return '${((h + 11) % 12) + 1}:$m ${h < 12 ? 'AM' : 'PM'}';
  }

  String get audience => classes.isEmpty ? 'All classes' : 'Class ${classes.join(', ')}';
}

class EventTypeInfo {
  final String label;
  final String emoji;
  final Color color;
  const EventTypeInfo(this.label, this.emoji, this.color);
}

/// Same order as the website: holiday wins when a day has several events.
const Map<String, EventTypeInfo> eventTypes = {
  'holiday': EventTypeInfo('Holiday', '🏖️', Color(0xFFE11D48)),
  'exam': EventTypeInfo('Exam', '📝', Color(0xFF7C3AED)),
  'ptm': EventTypeInfo('PTM', '🤝', Color(0xFFD97706)),
  'event': EventTypeInfo('Event', '🎉', Color(0xFF0284C7)),
  'other': EventTypeInfo('Other', '📌', Color(0xFF64748B)),
};

String _pad(int n) => n.toString().padLeft(2, '0');

String dayKey(DateTime d) => '${d.year}-${_pad(d.month)}-${_pad(d.day)}';
DateTime parseDay(String day) => DateTime.parse('${day}T00:00:00');

/// "2026-27" for any date from May 2026 to April 2027 (May = the coming year).
String academicYearFor(DateTime d) {
  final start = d.month >= 5 ? d.year : d.year - 1;
  return '$start-${_pad((start + 1) % 100)}';
}

/// The 11 months June → April as the first day of each month.
List<DateTime> academicMonths(String yearKey) {
  final start = int.parse(yearKey.substring(0, 4));
  return List.generate(11, (i) => DateTime(start, 6 + i, 1));
}

/// Live events of one academic year, sorted by date then time. A new listener
/// gets the latest list straight away (see [replayLatest]).
Stream<List<CalendarEvent>> watchAcademicCalendar(String yearKey) {
  return replayLatest(FirebaseFirestore.instance.collection('academicCalendar').doc(yearKey).snapshots().map((snap) {
    final map = snap.data()?['events'];
    final list = <CalendarEvent>[];
    if (map is Map) {
      map.forEach((id, raw) {
        final e = CalendarEvent.fromMap(id.toString(), raw);
        if (e != null) list.add(e);
      });
    }
    list.sort((a, b) {
      final c = a.start.compareTo(b.start);
      if (c != 0) return c;
      final t = (a.time ?? '').compareTo(b.time ?? '');
      return t != 0 ? t : a.title.compareTo(b.title);
    });
    return list;
  }));
}
