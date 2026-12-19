import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';

import 'school_profile.dart';

/// School license (Firestore `license/current`, written only by the seller
/// console). Same rules as functions/src/licenseLogic.ts:
///  - paused: true            → paused at once
///  - no document             → SVV's own project runs; any other school is paused
///  - after validUntil + graceDays → paused
/// The Cloud Functions enforce the same thing by the server clock (logins and
/// notifications stop), so changing the phone's date doesn't get around it.
class LicenseService {
  static const int defaultGraceDays = 7;

  /// true while the school may use the app. Starts true so a slow or offline
  /// start never locks anyone out.
  static final ValueNotifier<bool> serviceOn = ValueNotifier(true);

  static StreamSubscription<DocumentSnapshot<Map<String, dynamic>>>? _sub;
  static Timer? _timer;
  static Map<String, dynamic>? _data;
  static bool _exists = false;
  static bool _loaded = false;

  static String? _projectId() {
    try {
      return Firebase.app().options.projectId;
    } catch (_) {
      return null;
    }
  }

  /// Pure rule, kept separate so it can be unit-tested.
  static bool isOn({
    required bool exists,
    required Map<String, dynamic>? data,
    required String? projectId,
    required DateTime now,
  }) {
    if (!exists || data == null) return projectId == SchoolProfile.legacyProjectId;
    if (data['paused'] == true) return false;
    if (data['plan'] == 'none') return false;
    final until = _toDate(data['validUntil']);
    if (until == null) return true;
    final g = data['graceDays'];
    final grace = g is num && g >= 0 && g <= 60 ? g.round() : defaultGraceDays;
    return now.isBefore(until.add(Duration(days: grace)));
  }

  static DateTime? _toDate(dynamic v) {
    if (v is Timestamp) return v.toDate();
    if (v is DateTime) return v;
    if (v is int) return DateTime.fromMillisecondsSinceEpoch(v);
    if (v is String) return DateTime.tryParse(v);
    return null;
  }

  static void _recompute() {
    if (!_loaded) return;
    serviceOn.value = isOn(exists: _exists, data: _data, projectId: _projectId(), now: DateTime.now());
  }

  /// Call once in main() after Firebase.initializeApp(). One live listener.
  static void start() {
    if (_sub != null) return;
    _sub = FirebaseFirestore.instance.collection('license').doc('current').snapshots().listen(
      (snap) {
        _exists = snap.exists;
        _data = snap.data();
        _loaded = true;
        _recompute();
      },
      onError: (Object e) => debugPrint('License read failed (keeping last state): $e'),
    );
    // The end date can pass while the app is open.
    _timer = Timer.periodic(const Duration(minutes: 5), (_) => _recompute());
  }

  @visibleForTesting
  static void stop() {
    _sub?.cancel();
    _sub = null;
    _timer?.cancel();
    _timer = null;
  }
}
