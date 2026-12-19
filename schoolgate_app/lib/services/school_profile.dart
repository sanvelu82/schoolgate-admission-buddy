import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The school's name and ID prefix, from Firestore `app_settings/school`
/// (edited on the website: School Settings → School Profile).
///
/// Same document and defaults as functions/src/schoolProfileLogic.ts.
/// Only SVV's own Firebase project falls back to the SVV values.
class SchoolProfile {
  final String name;
  final String shortName;
  final String tagline;
  final String appName;
  final String idPrefix;
  final String contactEmail;
  final String contactPhone;

  const SchoolProfile({
    required this.name,
    required this.shortName,
    required this.tagline,
    required this.appName,
    required this.idPrefix,
    required this.contactEmail,
    required this.contactPhone,
  });

  static const legacyProjectId = 'agenticai-recuitment';

  static const legacySvv = SchoolProfile(
    name: 'Sri Vinayaga Vidyalaya',
    shortName: 'SVV HI-TECH',
    tagline: 'Sri Vinayaga Vidyalaya School',
    appName: 'SVV eCampus',
    idPrefix: 'SVV',
    contactEmail: 'svvhitech2014@gmail.com',
    contactPhone: '+91 9942127827',
  );

  static const blank = SchoolProfile(
    name: 'Your School',
    shortName: 'YOUR SCHOOL',
    tagline: 'School Management',
    appName: 'School App',
    idPrefix: 'SCH',
    contactEmail: '',
    contactPhone: '',
  );

  static SchoolProfile defaultFor(String? projectId) => projectId == legacyProjectId ? legacySvv : blank;

  /// Parent ID and pickup passcode: SVV only. Same as hasPickup in schoolProfileLogic.ts.
  static bool hasPickup(String? projectId) => projectId == legacyProjectId;

  /// Stored map (any shape) → profile; missing or bad fields use [base].
  factory SchoolProfile.fromMap(Map<String, dynamic>? m, SchoolProfile base) {
    if (m == null) return base;
    String s(String key, String fallback) {
      final v = m[key];
      return v is String && v.trim().isNotEmpty ? v.trim() : fallback;
    }

    String opt(String key, String fallback) {
      final v = m[key];
      return v is String ? v.trim() : fallback;
    }

    final prefix = (m['idPrefix'] is String ? m['idPrefix'] as String : '').toUpperCase().replaceAll(RegExp(r'[^A-Z0-9]'), '');
    return SchoolProfile(
      name: s('name', base.name),
      shortName: s('shortName', base.shortName),
      tagline: s('tagline', base.tagline),
      appName: s('appName', base.appName),
      idPrefix: RegExp(r'^[A-Z0-9]{2,6}$').hasMatch(prefix) ? prefix : base.idPrefix,
      contactEmail: opt('contactEmail', base.contactEmail),
      contactPhone: opt('contactPhone', base.contactPhone),
    );
  }

  Map<String, dynamic> toMap() => {
        'name': name,
        'shortName': shortName,
        'tagline': tagline,
        'appName': appName,
        'idPrefix': idPrefix,
        'contactEmail': contactEmail,
        'contactPhone': contactPhone,
      };

  /// Example staff login ID for hints, e.g. SVVF01.
  String get exampleStaffId => '${idPrefix}F01';
}

/// Holds the current profile. [init] is fast (phone cache only); the
/// Firestore copy is fetched in the background once per app start.
class SchoolProfileService {
  static const _prefsKey = 'school_profile_v1';

  static final ValueNotifier<SchoolProfile> notifier = ValueNotifier(SchoolProfile.blank);

  static SchoolProfile get current => notifier.value;

  static bool get hasPickup => SchoolProfile.hasPickup(_projectId());

  static String? _projectId() {
    try {
      return Firebase.app().options.projectId;
    } catch (_) {
      return null;
    }
  }

  /// Call once in main() after Firebase.initializeApp().
  static Future<void> init() async {
    final base = SchoolProfile.defaultFor(_projectId());
    notifier.value = base;
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(_prefsKey);
      if (raw != null) {
        notifier.value = SchoolProfile.fromMap(jsonDecode(raw) as Map<String, dynamic>, base);
      }
    } catch (e) {
      debugPrint('School profile cache unreadable: $e');
    }
    // Don't block start-up on the network.
    refresh();
  }

  /// One Firestore read; keeps the last known profile if offline.
  static Future<void> refresh() async {
    final base = SchoolProfile.defaultFor(_projectId());
    try {
      final snap = await FirebaseFirestore.instance.collection('app_settings').doc('school').get();
      final profile = SchoolProfile.fromMap(snap.data(), base);
      notifier.value = profile;
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefsKey, jsonEncode(profile.toMap()));
    } catch (e) {
      debugPrint('School profile fetch failed (using cached): $e');
    }
  }
}
