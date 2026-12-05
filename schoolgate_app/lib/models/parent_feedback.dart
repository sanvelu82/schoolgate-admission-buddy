import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';

/// "Share with School": a parent's message to the school office.
/// Mirrors functions/src/feedbackLogic.ts (same collection, topics, statuses).
/// The website lists these under Notifications → Parent Messages; the nightly
/// purge deletes them after [feedbackKeepDays] days.
const String feedbackCollection = 'parentFeedback';
const int feedbackKeepDays = 30;
const int feedbackMaxLength = 1000;

class FeedbackTopic {
  final String key;
  final String label;
  final String emoji;
  final Color color;
  const FeedbackTopic(this.key, this.label, this.emoji, this.color);
}

const List<FeedbackTopic> feedbackTopics = [
  FeedbackTopic('transport', 'Transport', '🚌', Color(0xFFD97706)),
  FeedbackTopic('academics', 'Studies', '📚', Color(0xFF7C3AED)),
  FeedbackTopic('fees', 'Fees', '💳', Color(0xFF059669)),
  FeedbackTopic('campus', 'Campus', '🏫', Color(0xFF0284C7)),
  FeedbackTopic('suggestion', 'Suggestion', '💡', Color(0xFFDB2777)),
  FeedbackTopic('other', 'Other', '💬', Color(0xFF64748B)),
];

FeedbackTopic feedbackTopic(String? key) =>
    feedbackTopics.firstWhere((t) => t.key == key, orElse: () => feedbackTopics.last);

/// Which child the message is about (the office sees name, class and bus).
class FeedbackChild {
  final String id;
  final String name;
  final String className;
  final String section;
  final String? busNumber;
  const FeedbackChild({required this.id, required this.name, required this.className, required this.section, this.busNumber});
}

class ParentFeedback {
  final String id;
  final String topic;
  final String message;
  final String studentName;
  final String status; // new | seen | resolved
  final DateTime createdAt;
  const ParentFeedback({
    required this.id,
    required this.topic,
    required this.message,
    required this.studentName,
    required this.status,
    required this.createdAt,
  });

  /// What the parent sees for each office status.
  String get statusLabel => switch (status) {
        'seen' => 'Seen by school',
        'resolved' => 'Resolved',
        _ => 'Sent',
      };
}

Future<void> sendParentFeedback({
  required String parentId,
  required String parentName,
  required String parentPhone,
  required FeedbackChild? child,
  required String topic,
  required String message,
}) {
  final text = message.trim();
  return FirebaseFirestore.instance.collection(feedbackCollection).add({
    'parentId': parentId,
    'parentName': parentName,
    'parentPhone': parentPhone,
    'studentId': child?.id ?? '',
    'studentName': child?.name ?? '',
    'className': child?.className ?? '',
    'section': child?.section ?? '',
    'busNumber': child?.busNumber ?? '',
    'topic': topic,
    'message': text.length > feedbackMaxLength ? text.substring(0, feedbackMaxLength) : text,
    'status': 'new',
    'createdAt': FieldValue.serverTimestamp(),
  });
}

/// This parent's own messages, newest first. One equality filter: no index.
Stream<List<ParentFeedback>> watchMyFeedback(String parentId) {
  return FirebaseFirestore.instance
      .collection(feedbackCollection)
      .where('parentId', isEqualTo: parentId)
      .snapshots()
      .map((snap) {
    final cutoff = DateTime.now().subtract(const Duration(days: feedbackKeepDays));
    final list = <ParentFeedback>[];
    for (final d in snap.docs) {
      final m = d.data();
      // Just sent: the server time is not back yet, show it as "now".
      final at = (m['createdAt'] as Timestamp?)?.toDate() ?? DateTime.now();
      if (at.isBefore(cutoff)) continue;
      list.add(ParentFeedback(
        id: d.id,
        topic: (m['topic'] ?? 'other').toString(),
        message: (m['message'] ?? '').toString(),
        studentName: (m['studentName'] ?? '').toString(),
        status: (m['status'] ?? 'new').toString(),
        createdAt: at,
      ));
    }
    list.sort((a, b) => b.createdAt.compareTo(a.createdAt));
    return list;
  });
}
