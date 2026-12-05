import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// School announcement sent from the admin website (sendAnnouncement function).
/// Mirrors functions/src/announcementLogic.ts. Kept 30 days on the server.
class SchoolAnnouncement {
  final String id;
  final String title;
  final String message;
  final String category; // general | fee | transport | academic | urgent
  final String audienceLabel;
  final DateTime createdAt;

  const SchoolAnnouncement({
    required this.id,
    required this.title,
    required this.message,
    required this.category,
    required this.audienceLabel,
    required this.createdAt,
  });

  static SchoolAnnouncement? fromDoc(DocumentSnapshot<Map<String, dynamic>> doc) {
    final d = doc.data();
    if (d == null) return null;
    final title = (d['title'] ?? '').toString().trim();
    if (title.isEmpty) return null;
    final ts = d['createdAt'];
    return SchoolAnnouncement(
      id: doc.id,
      title: title,
      message: (d['message'] ?? '').toString().trim(),
      category: announcementCategories.containsKey(d['category']) ? d['category'] as String : 'general',
      audienceLabel: (d['audienceLabel'] ?? '').toString(),
      createdAt: ts is Timestamp ? ts.toDate() : DateTime.now(),
    );
  }

  AnnouncementCategoryInfo get info => announcementCategories[category]!;
}

class AnnouncementCategoryInfo {
  final String label;
  final String emoji;
  final Color color;
  const AnnouncementCategoryInfo(this.label, this.emoji, this.color);
}

const Map<String, AnnouncementCategoryInfo> announcementCategories = {
  'general': AnnouncementCategoryInfo('General', '📢', Color(0xFF0284C7)),
  'fee': AnnouncementCategoryInfo('Fees', '💰', Color(0xFF059669)),
  'transport': AnnouncementCategoryInfo('Transport', '🚌', Color(0xFFD97706)),
  'academic': AnnouncementCategoryInfo('Academic', '📚', Color(0xFF7C3AED)),
  'urgent': AnnouncementCategoryInfo('Urgent', '⚠️', Color(0xFFE11D48)),
};

const int announcementKeepDays = 30;

/// Live inbox, newest first. Parents: their own + whole-school announcements.
/// Staff: announcements addressed to them. Equality queries only (no indexes);
/// the server deletes anything older than 30 days, so each read stays small.
Stream<List<SchoolAnnouncement>> watchAnnouncements({String? parentId, String? staffId}) {
  final col = FirebaseFirestore.instance.collection('announcements');
  final queries = <Query<Map<String, dynamic>>>[
    if (parentId != null && parentId.isNotEmpty) ...[
      col.where('parentIds', arrayContains: parentId),
      col.where('toAllParents', isEqualTo: true),
    ],
    if (staffId != null && staffId.isNotEmpty) col.where('staffIds', arrayContains: staffId),
  ];
  return mergeAnnouncementStreams([
    for (final q in queries)
      q.snapshots().map((snap) => snap.docs.map(SchoolAnnouncement.fromDoc).whereType<SchoolAnnouncement>().toList()),
  ]);
}

/// Merges several result lists into one newest-first, de-duplicated list
/// (nothing older than [announcementKeepDays]).
///
/// The result is a BROADCAST stream: a card inside a scrolling list drops its
/// StreamBuilder when scrolled off screen and subscribes again when it comes
/// back, and a one-shot stream would throw "Stream has already been listened
/// to". Source subscriptions open with the first listener and close with the
/// last, and the latest merged list is replayed to a returning listener.
Stream<List<SchoolAnnouncement>> mergeAnnouncementStreams(List<Stream<List<SchoolAnnouncement>>> sources) {
  if (sources.isEmpty) return Stream.value(const []);

  final latest = List<List<SchoolAnnouncement>?>.filled(sources.length, null);
  final subs = <StreamSubscription>[];
  List<SchoolAnnouncement>? merged;
  late final StreamController<List<SchoolAnnouncement>> controller;

  void emit() {
    if (latest.any((l) => l == null)) return; // wait for every source's first answer
    final cutoff = DateTime.now().subtract(const Duration(days: announcementKeepDays));
    final byId = <String, SchoolAnnouncement>{};
    for (final list in latest) {
      for (final a in list!) {
        if (a.createdAt.isAfter(cutoff)) byId[a.id] = a;
      }
    }
    merged = byId.values.toList()..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    controller.add(merged!);
  }

  controller = StreamController<List<SchoolAnnouncement>>.broadcast(
    onListen: () {
      // A returning listener sees the last list straight away while sources reconnect.
      if (merged != null) scheduleMicrotask(() => controller.add(merged!));
      for (var i = 0; i < sources.length; i++) {
        subs.add(sources[i].listen((list) {
          latest[i] = list;
          emit();
        }, onError: controller.addError));
      }
    },
    onCancel: () async {
      for (final s in subs) {
        await s.cancel();
      }
      subs.clear();
    },
  );
  return controller.stream;
}

/// "Seen up to" time per user, for the unread badge.
Future<DateTime?> announcementsLastSeen(String userKey) async {
  final prefs = await SharedPreferences.getInstance();
  final ms = prefs.getInt('announcements_seen_$userKey');
  return ms == null ? null : DateTime.fromMillisecondsSinceEpoch(ms);
}

/// Bumped whenever announcements are marked seen, so every bell / card showing
/// an unread count can refresh itself.
final ValueNotifier<int> announcementsSeenChanged = ValueNotifier<int>(0);

Future<void> markAnnouncementsSeen(String userKey) async {
  final prefs = await SharedPreferences.getInstance();
  await prefs.setInt('announcements_seen_$userKey', DateTime.now().millisecondsSinceEpoch);
  announcementsSeenChanged.value++;
}
