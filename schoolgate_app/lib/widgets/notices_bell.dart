import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../models/school_announcement.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';
import 'notification_bell.dart';

/// Header bell for drivers and transport admins: opens their notification list
/// (dot also lights for unread school announcements). On first build it also
/// saves this device's push token on the staff record, so the office can
/// notify this person.
class NoticesBell extends StatefulWidget {
  const NoticesBell({super.key});

  @override
  State<NoticesBell> createState() => _NoticesBellState();
}

class _NoticesBellState extends State<NoticesBell> {
  String? _staffId;
  Stream<List<SchoolAnnouncement>>? _stream;
  DateTime? _seen;

  // Token sync runs once per app session, however often the header rebuilds.
  static String? _syncedFor;

  @override
  void initState() {
    super.initState();
    _staffId = context.read<AuthService>().currentUser?.id;
    final id = _staffId;
    if (id == null || id.isEmpty) return;
    _stream = watchAnnouncements(staffId: id);
    announcementsSeenChanged.addListener(_refreshSeen);
    announcementsLastSeen(id).then((t) {
      if (mounted) setState(() => _seen = t ?? DateTime.fromMillisecondsSinceEpoch(0));
    });
    if (_syncedFor != id) {
      _syncedFor = id;
      unawaited(context.read<AuthService>().ensureStaffPhoto());
      unawaited(context
          .read<NotificationService>()
          .syncStaffToken(staffDocId: id, firebaseService: context.read<FirebaseService>())
          .catchError((e) => debugPrint('NoticesBell: staff token sync failed: $e')));
    }
  }

  void _refreshSeen() {
    final id = _staffId;
    if (id == null) return;
    announcementsLastSeen(id).then((t) {
      if (mounted) setState(() => _seen = t);
    });
  }

  @override
  void dispose() {
    announcementsSeenChanged.removeListener(_refreshSeen);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_stream == null) return const SizedBox.shrink();
    return StreamBuilder<List<SchoolAnnouncement>>(
      stream: _stream,
      builder: (context, snap) {
        final seen = _seen;
        final unread = seen == null ? 0 : (snap.data ?? const []).where((a) => a.createdAt.isAfter(seen)).length;
        return NotificationBell(extraDot: unread > 0);
      },
    );
  }
}
