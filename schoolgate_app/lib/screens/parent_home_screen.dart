import 'dart:async';
import '../services/school_profile.dart';
import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';
import '../models/calendar_event.dart';
import '../models/school_announcement.dart';
import 'announcements_screen.dart';
import '../widgets/notification_bell.dart';
import '../widgets/photo_avatar.dart';
import 'academic_calendar_screen.dart';
import 'share_with_school_screen.dart';
import 'parent_id_screen.dart';
import '../models/parent_card.dart';
import '../services/pickup_code_service.dart';
import '../utils/photo.dart';
import '../models/parent_feedback.dart';
import 'bus_intro_screen.dart';
import 'bus_tracking_screen.dart';
import 'student_detail_screen.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';
import '../widgets/theme_mode_switch.dart';

// ── Data models ────────────────────────────────────────────────────────────────

class _StudentData {
  final String id;
  final String name;
  final String className;
  final String section;
  final String rollNumber;
  final String attendanceStatus; // 'Present' / 'Absent' / 'Unknown'
  final String? busId;
  final String? busNumber;
  final String? stopName;
  final String? photoUrl;

  const _StudentData({
    required this.id,
    required this.name,
    required this.className,
    required this.section,
    required this.rollNumber,
    required this.attendanceStatus,
    this.busId,
    this.busNumber,
    this.stopName,
    this.photoUrl,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'className': className,
        'section': section,
        'rollNumber': rollNumber,
        'attendanceStatus': attendanceStatus,
        'busId': busId,
        'busNumber': busNumber,
        'stopName': stopName,
        'photoUrl': photoUrl,
      };

  factory _StudentData.fromJson(Map<String, dynamic> j) => _StudentData(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? 'Student',
        className: j['className']?.toString() ?? '',
        section: j['section']?.toString() ?? '',
        rollNumber: j['rollNumber']?.toString() ?? '',
        attendanceStatus: j['attendanceStatus']?.toString() ?? 'Unknown',
        busId: j['busId']?.toString(),
        busNumber: j['busNumber']?.toString(),
        stopName: j['stopName']?.toString(),
        photoUrl: j['photoUrl']?.toString(),
      );
}

class _ParentData {
  final String name;
  final String phone;
  final int coinBalance;
  final List<_StudentData> students;
  /// The parent ID card, kept on the phone so it opens without internet.
  final ParentCard? card;

  const _ParentData({
    required this.name,
    required this.phone,
    required this.coinBalance,
    required this.students,
    this.card,
  });

  Map<String, dynamic> toJson() => {
        'name': name,
        'phone': phone,
        'coinBalance': coinBalance,
        'students': students.map((s) => s.toJson()).toList(),
        'card': card?.toJson(),
      };

  factory _ParentData.fromJson(Map<String, dynamic> j) => _ParentData(
        name: j['name']?.toString() ?? 'Parent',
        phone: j['phone']?.toString() ?? '',
        coinBalance: (j['coinBalance'] as num?)?.toInt() ?? 0,
        students: (j['students'] as List<dynamic>? ?? [])
            .map((s) => _StudentData.fromJson(Map<String, dynamic>.from(s as Map)))
            .toList(),
        card: ParentCard.fromJson(j['card']),
      );
}

// ── Screen ─────────────────────────────────────────────────────────────────────

class ParentHomeScreen extends StatefulWidget {
  const ParentHomeScreen({Key? key}) : super(key: key);

  @override
  State<ParentHomeScreen> createState() => _ParentHomeScreenState();
}

class _ParentHomeScreenState extends State<ParentHomeScreen> {
  AppPalette get p => context.palette;

  /// Text that sits on top of the (always light) map tiles.
  static const Color _mapInk = Color(0xFF1A1D1E);
  int _currentIndex = 0;
  int _selectedStudentIndex = 0;
  String _searchQuery = '';
  String? _trackingStudentId;
  String? _trackingBusNumber;
  String? _trackingStatusStudentId;
  String? _trackingStatus;
  final TextEditingController _searchController = TextEditingController();
  final GlobalKey _attendanceSectionKey = GlobalKey();

  _ParentData? _parentData;
  bool _loadingData = true;

  /// Announcements for this parent (own + whole school), newest first.
  Stream<List<SchoolAnnouncement>>? _announcementStream;
  String? _announcementParentId;
  DateTime? _announcementsSeen;

  void _refreshAnnouncementsSeen() {
    final id = _announcementParentId;
    if (id == null) return;
    announcementsLastSeen(id).then((t) {
      if (mounted) setState(() => _announcementsSeen = t);
    });
  }

  Stream<List<SchoolAnnouncement>> _announcementsFor(String parentId) {
    if (_announcementStream == null || _announcementParentId != parentId) {
      _announcementParentId = parentId;
      _announcementStream = watchAnnouncements(parentId: parentId);
      announcementsLastSeen(parentId).then((t) {
        if (mounted) setState(() => _announcementsSeen = t ?? DateTime.fromMillisecondsSinceEpoch(0));
      });
    }
    return _announcementStream!;
  }

  /// Academic calendar of the current year: one document, one read (+ changes).
  late final Stream<List<CalendarEvent>> _calendarStream =
      watchAcademicCalendar(academicYearFor(DateTime.now()));

  StreamSubscription<DocumentSnapshot>? _parentSub;
  StreamSubscription<QuerySnapshot>? _studentsSub;
  bool _isRealtimeSetup = false;

  // Coalesces bursts of snapshot events into a single Firebase refresh.
  Timer? _refreshDebounce;
  Future<void>? _activeRefresh;
  bool _refreshQueued = false;
  bool _openingTracking = false;
  bool _loggingOut = false;

  late ScrollController _scrollController;

  @override
  void initState() {
    super.initState();
    announcementsSeenChanged.addListener(_refreshAnnouncementsSeen);
    _scrollController = ScrollController();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _loadParentData();
      _syncParentNotificationToken();
      _setupRealtimeListeners();
    });
  }

  void _setupRealtimeListeners() {
    if (_isRealtimeSetup) return;
    final parentId = context.read<AuthService>().currentUser?.id;
    if (parentId == null || parentId.isEmpty) return;
    final firebaseService = context.read<FirebaseService>();

    _isRealtimeSetup = true;

    firebaseService.findParentById(parentId).then((parentDoc) {
      if (parentDoc != null && mounted) {
        _parentSub = firebaseService.parents.doc(parentDoc.id).snapshots().listen(
          (_) => _scheduleRefresh(parentId),
          onError: (e) => debugPrint('ParentHome: parent listener error: $e'),
        );
      }
    }).catchError((e) {
      debugPrint('ParentHome: parent lookup failed: $e');
    });

    _studentsSub = firebaseService.students.where('parentId', isEqualTo: parentId).snapshots().listen(
      (_) => _scheduleRefresh(parentId),
      onError: (e) => debugPrint('ParentHome: students listener error: $e'),
    );
  }

  void _scheduleRefresh(String parentId) {
    if (!mounted) return;
    _refreshDebounce?.cancel();
    _refreshDebounce = Timer(const Duration(milliseconds: 400), () {
      if (mounted) _refreshParentDataFromFirebase(parentId);
    });
  }

  @override
  void dispose() {
    announcementsSeenChanged.removeListener(_refreshAnnouncementsSeen);
    _scrollController.dispose();
    _searchController.dispose();
    _refreshDebounce?.cancel();
    _parentSub?.cancel();
    _studentsSub?.cancel();
    super.dispose();
  }

  Future<void> _syncParentNotificationToken() async {
    if (!mounted) return;
    final parentId = context.read<AuthService>().currentUser?.id;
    if (parentId == null) return;
    final notificationService = context.read<NotificationService>();
    final firebaseService = context.read<FirebaseService>();
    try {
      await notificationService.syncParentToken(
        parentId: parentId,
        firebaseService: firebaseService,
      );
    } catch (e) {
      // Offline / FCM unavailable — must not surface as an uncaught error.
      debugPrint('ParentHome: token sync failed: $e');
    }
  }

  // ── Data loading ────────────────────────────────────────────────────────────

  Future<void> _loadParentData() async {
    final parentId = context.read<AuthService>().currentUser?.id;
    if (parentId == null || parentId.isEmpty) {
      if (mounted) setState(() => _loadingData = false);
      return;
    }

    final cacheKey = 'parent_home_data_$parentId';
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(cacheKey);
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw);
        if (decoded is Map<String, dynamic> && mounted) {
          setState(() {
            _parentData = _ParentData.fromJson(decoded);
            _loadingData = false;
          });
        }
      }
    } catch (_) {}

    _refreshParentDataFromFirebase(parentId);
  }

  /// Runs at most one Firebase refresh at a time; calls made while one is in
  /// flight are folded into a single follow-up refresh.
  Future<void> _refreshParentDataFromFirebase(String parentId) {
    final active = _activeRefresh;
    if (active != null) {
      _refreshQueued = true;
      return active;
    }
    final run = _fetchParentDataFromFirebase(parentId).whenComplete(() {
      _activeRefresh = null;
      if (_refreshQueued && mounted) {
        _refreshQueued = false;
        _refreshParentDataFromFirebase(parentId);
      }
    });
    _activeRefresh = run;
    return run;
  }

  Future<void> _fetchParentDataFromFirebase(String parentId) async {
    if (!mounted) return;
    try {
      final firebaseService = context.read<FirebaseService>();

      final results = await Future.wait([
        firebaseService.findParentById(parentId),
        firebaseService.students.where('parentId', isEqualTo: parentId).get(),
      ]);

      final parentDoc = results[0];
      final studentsSnap = results[1];

      final parentRaw = (parentDoc as dynamic)?.data() as Map<String, dynamic>? ?? {};
      final name = _firstStr(parentRaw, ['name', 'displayName', 'parentName']) ?? parentId;
      final phone = _firstStr(parentRaw, ['phone', 'mobile', 'phoneNumber']) ?? '';
      final coins = (parentRaw['coinBalance'] ?? parentRaw['coins'] ?? parentRaw['balance'] ?? 0);
      // Coins may be stored as a number or a string; never let a bad value
      // abort the whole refresh.
      final coinBalance = coins is num ? coins.toInt() : (num.tryParse(coins.toString())?.toInt() ?? 0);

      final studentsQuery = studentsSnap as dynamic;
      final studentDocs = (studentsQuery?.docs ?? []) as List<dynamic>;
      final Map<String, _StudentData> uniqueStudents = {};
      final studentRecords = <Map<String, dynamic>>[]; // for the parent ID card

      for (var doc in studentDocs) {
        final d = doc.data() as Map<String, dynamic>? ?? {};
        studentRecords.add(d);
        uniqueStudents[doc.id] = _StudentData(
          id: doc.id as String,
          name: _firstStr(d, ['studentFullName', 'name', 'studentName', 'fullName', 'firstName', 'student_name']) ?? 'Student',
          className: _firstStr(d, ['className', 'class', 'grade', 'standard', 'classApplyingFor']) ?? '',
          section: _firstStr(d, ['section']) ?? '',
          rollNumber: _firstStr(d, ['registrationNumber', 'regNo', 'rollNumber', 'roll', 'admissionNumber']) ?? '',
          attendanceStatus: _firstStr(d, ['attendanceStatus', 'attendance', 'todayStatus']) ?? 'Unknown',
          busId: _firstStr(d, ['busId', 'assignedBusId', 'bus_id', 'busNumber']),
          busNumber: _firstStr(d, ['busNumber', 'assignedBusNumber', 'bus_number']),
          stopName: _firstStr(d, ['pickupLocation', 'stopName', 'busStop', 'assignedStop', 'location']),
          photoUrl: _firstStr(d, ['studentPhoto', 'photoUrl', 'photo']),
        );
      }

      // Parent records have existed in several shapes: `studentIds` is usually
      // a list of document IDs, while older `students` fields can contain
      // student maps. Never stringify a map into an ID ("{id: ...}").
      final ids = <String>{
        ..._studentIds(parentRaw['studentIds']),
        ..._studentIds(parentRaw['childrenIds']),
        ..._studentIds(parentRaw['students']),
        ..._studentIds(parentRaw['studentId']),
        ..._studentIds(parentRaw['assignedStudentId']),
      };
      final missingIds = ids.where((id) => id.isNotEmpty && !uniqueStudents.containsKey(id)).toList();
      if (missingIds.isNotEmpty) {
        // Fetch linked students in parallel instead of one-by-one.
        final linkedDocs = await Future.wait(missingIds.map((strId) async {
          try {
            return await firebaseService.students.doc(strId).get();
          } catch (_) {
            return null;
          }
        }));
        for (final sdoc in linkedDocs) {
            try {
              if (sdoc != null && sdoc.exists) {
                final d = sdoc.data() as Map<String, dynamic>? ?? {};
                studentRecords.add(d);
                uniqueStudents[sdoc.id] = _StudentData(
                  id: sdoc.id,
                  name: _firstStr(d, ['studentFullName', 'name', 'studentName', 'fullName', 'firstName', 'student_name']) ?? 'Student',
                  className: _firstStr(d, ['className', 'class', 'grade', 'standard', 'classApplyingFor']) ?? '',
                  section: _firstStr(d, ['section']) ?? '',
                  rollNumber: _firstStr(d, ['registrationNumber', 'regNo', 'rollNumber', 'roll', 'admissionNumber']) ?? '',
                  attendanceStatus: _firstStr(d, ['attendanceStatus', 'attendance', 'todayStatus']) ?? 'Unknown',
                  busId: _firstStr(d, ['busId', 'assignedBusId', 'bus_id', 'busNumber']),
                  busNumber: _firstStr(d, ['busNumber', 'assignedBusNumber', 'bus_number']),
                  stopName: _firstStr(d, ['pickupLocation', 'stopName', 'busStop', 'assignedStop', 'location']),
                  photoUrl: _firstStr(d, ['studentPhoto', 'photoUrl', 'photo']),
                );
              }
            } catch (_) {}
        }
      }

      final students = uniqueStudents.values.toList();

      final fresh = _ParentData(
        name: name,
        phone: phone,
        coinBalance: coinBalance,
        students: students,
        card: ParentCard.fromStudents(studentRecords, ownNumber: _firstStr(parentRaw, ['parentIdNumber']), now: DateTime.now()),
      );
      if (SchoolProfileService.hasPickup) _keepCardPhotos(fresh.card);

      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString('parent_home_data_$parentId', jsonEncode(fresh.toJson()));
      } catch (_) {}

      if (mounted) {
        setState(() {
          _parentData = fresh;
          _loadingData = false;
        });
      }
    } catch (e) {
      debugPrint('ParentHome: Firebase refresh failed: $e');
      if (mounted) setState(() => _loadingData = false);
    }
  }

  /// Keeps the photos of the ID card on the phone, so they show without internet
  /// even if the card was never opened before.
  void _keepCardPhotos(ParentCard? card) {
    for (final person in card?.people ?? const <ParentCardPerson>[]) {
      if (!person.photoUrl.startsWith('http')) continue;
      unawaited(PhotoCache.instance.getSingleFile(cardPhotoUrl(person.photoUrl)).then((_) {}, onError: (_) {}));
    }
  }

  String? _firstStr(Map<String, dynamic> data, List<String> keys) {
    for (final key in keys) {
      final val = data[key]?.toString().trim();
      if (val != null && val.isNotEmpty) return val;
    }
    return null;
  }

  Set<String> _studentIds(Object? value) {
    final ids = <String>{};
    void add(Object? item) {
      if (item is String || item is num) {
        final id = item.toString().trim();
        if (id.isNotEmpty) ids.add(id);
      } else if (item is Map) {
        // Embedded student references may use either Firestore docId or id.
        final id = item['id'] ?? item['studentId'] ?? item['studentDocId'];
        if (id is String || id is num) {
          final normalized = id.toString().trim();
          if (normalized.isNotEmpty) ids.add(normalized);
        }
      }
    }

    if (value is Iterable) {
      for (final item in value) {
        add(item);
      }
    } else {
      add(value);
    }
    return ids;
  }

  Future<void> _handleTrackNavigation() async {
    if (_openingTracking) return; // ignore double taps
    _openingTracking = true;
    try {
      await _openTracking();
    } finally {
      _openingTracking = false;
    }
  }

  Future<void> _openTracking() async {
    HapticFeedback.lightImpact();
    bool isEnabled = true;
    try {
      final doc = await FirebaseFirestore.instance.collection('app_settings').doc('global').get();
      isEnabled = doc.data()?['parentTrackingEnabled'] != false;
    } catch (e) {
      // Offline: keep the same default as a missing setting (enabled).
      debugPrint('ParentHome: tracking setting fetch failed: $e');
    }
    if (!isEnabled) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Tracking is currently disabled by the Transport Admin.')),
        );
      }
      return;
    }

    final students = _parentData?.students ?? [];
    final targetStudentId = (students.isNotEmpty && _selectedStudentIndex < students.length)
        ? students[_selectedStudentIndex].id
        : null;

    if (mounted) {
      await Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => BusIntroScreen(targetStudentId: targetStudentId),
        ),
      );
    }
  }


  // ── Build ────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final parentName = _parentData?.name ?? 'Parent';
    final parentPhone = _parentData?.phone ?? '';

    return PopScope(
      // Android back on Profile returns to Home instead of closing the app.
      canPop: _currentIndex == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _currentIndex != 0) {
          setState(() => _currentIndex = 0);
        }
      },
      child: Scaffold(
        backgroundColor: p.background,
        body: _currentIndex == 3
            ? _buildProfileTab(parentName, parentPhone)
            : _buildHomeContent(parentName),
        bottomNavigationBar: _buildBottomNav(),
      ),
    );
  }

  Widget _buildHomeContent(String parentName) {
    final students = _parentData?.students ?? [];
    // If the student list shrinks, fall back to the first child.
    final selectedIndex = _selectedStudentIndex < students.length ? _selectedStudentIndex : 0;
    final activeStudent = students.isNotEmpty ? students[selectedIndex] : null;

    final filteredStudents = _searchQuery.isEmpty
        ? students
        : students.where((s) {
            final q = _searchQuery;
            return s.name.toLowerCase().contains(q) ||
                s.className.toLowerCase().contains(q) ||
                s.rollNumber.toLowerCase().contains(q) ||
                (s.stopName?.toLowerCase().contains(q) ?? false) ||
                (s.busNumber?.toLowerCase().contains(q) ?? false) ||
                (s.busId?.toLowerCase().contains(q) ?? false);
          }).toList();

    return Column(
      children: [
        ZestHeader(
          child: Column(
            children: [
              Builder(builder: (_) => _buildTopBar(parentName)),
              const SizedBox(height: 16),
              Builder(builder: (headerContext) => _buildSearchBar(headerContext.palette)),
            ],
          ),
        ),
        Expanded(
          child: RefreshIndicator(
      color: p.accent,
      backgroundColor: p.surface,
      onRefresh: () async {
        final parentId = context.read<AuthService>().currentUser?.id;
        if (parentId != null) await _refreshParentDataFromFirebase(parentId);
      },
      child: ListView(
        controller: _scrollController,
        padding: const EdgeInsets.fromLTRB(18, 2, 18, 24),
        // AlwaysScrollable so pull-to-refresh works even when content is short.
        physics: const AlwaysScrollableScrollPhysics(parent: BouncingScrollPhysics()),
        keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
        children: [
          // ── 3. CURRENT TRACKING CARD ────────────────────────────────────────
          if (students.length > 1) ...[
            _buildStudentSelector(students, selectedIndex),
            const SizedBox(height: 12),
          ],
          _buildCurrentTrackingCard(activeStudent),
          const SizedBox(height: 16),
          if (SchoolProfileService.hasPickup) _buildParentIdCard(students),
          _buildAnnouncementsCard(),
          _buildCalendarCard(students),
          _buildShareCard(students),
          const SizedBox(height: 24),

          // ── 4. STUDENT ATTENDANCE SECTION ──────────────────────────────────
          Row(
            key: _attendanceSectionKey,
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Text(
                'Student Attendance',
                style: TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                  color: p.textPrimary,
                  letterSpacing: -0.3,
                ),
              ),
              if (students.length > 1)
                Text(
                  '${students.length} Students',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    color: p.textSecondary,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 14),

          // List of Student Attendance Cards
          if (_loadingData && _parentData == null)
            const ZestSkeleton(height: 150, radius: 24)
          else if (filteredStudents.isEmpty)
            Container(
              padding: const EdgeInsets.all(28),
              decoration: BoxDecoration(
                color: p.surface,
                borderRadius: BorderRadius.circular(20),
                boxShadow: [
                  BoxShadow(
                    color: p.shadow,
                    blurRadius: 16,
                    offset: const Offset(0, 4),
                  ),
                ],
              ),
              child: Center(
                child: Text(
                  _searchQuery.isNotEmpty ? 'No student matching "$_searchQuery"' : 'No students registered to this account.',
                  style: TextStyle(color: p.textSecondary, fontSize: 14, fontWeight: FontWeight.w500),
                ),
              ),
            )
          else
            for (final e in filteredStudents.asMap().entries)
              ZestFadeIn(index: e.key, child: ZestPressable(child: _buildStudentAttendanceCard(e.value))),
        ],
      ),
          ),
        ),
      ],
    );
  }

  // ── Parent ID: the card to show at the office, and the pickup passcode ───

  Widget _buildParentIdCard(List<_StudentData> students) {
    final parentId = context.read<AuthService>().currentUser?.id;
    if (parentId == null || parentId.isEmpty || _parentData == null) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: ZestCard(
        padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
        radius: 24,
        onTap: () {
          HapticFeedback.selectionClick();
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => ParentIdScreen(
                parentId: parentId,
                card: _parentData?.card,
                children: {for (final s in students) s.id: s.name},
              ),
            ),
          );
        },
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(color: p.accent, borderRadius: BorderRadius.circular(14)),
              child: Icon(Icons.badge_rounded, color: p.onAccent, size: 23),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Parent ID & pickup passcode',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: p.textPrimary, letterSpacing: -0.3)),
                  const SizedBox(height: 2),
                  Text('Show this at the school office', style: TextStyle(fontSize: 12.5, color: p.textSecondary)),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: p.accent),
          ],
        ),
      ),
    );
  }

  // ── Announcements card: latest messages from the school ─────────────────

  Widget _buildAnnouncementsCard() {
    final parentId = context.read<AuthService>().currentUser?.id;
    if (parentId == null || parentId.isEmpty) return const SizedBox.shrink();
    return StreamBuilder<List<SchoolAnnouncement>>(
      stream: _announcementsFor(parentId),
      builder: (context, snap) {
        final list = snap.data ?? const <SchoolAnnouncement>[];
        if (list.isEmpty) return const SizedBox.shrink(); // nothing sent yet
        final seen = _announcementsSeen;
        final unread = seen == null ? 0 : list.where((a) => a.createdAt.isAfter(seen)).length;

        Future<void> open() async {
          HapticFeedback.selectionClick();
          await Navigator.push(context, MaterialPageRoute(builder: (_) => AnnouncementsScreen(parentId: parentId)));
          final t = await announcementsLastSeen(parentId);
          if (mounted) setState(() => _announcementsSeen = t);
        }

        return Padding(
          padding: const EdgeInsets.only(bottom: 16),
          child: ZestCard(
            padding: const EdgeInsets.fromLTRB(16, 14, 12, 12),
            radius: 24,
            onTap: open,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(Icons.campaign_rounded, size: 21, color: p.accent),
                    const SizedBox(width: 8),
                    Text('Announcements',
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: p.textPrimary, letterSpacing: -0.2)),
                    if (unread > 0) ...[
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        decoration: BoxDecoration(color: p.accent, borderRadius: BorderRadius.circular(12)),
                        child: Text('$unread new',
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: p.onAccent)),
                      ),
                    ],
                    const Spacer(),
                    Text('View all', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: p.accent)),
                    Icon(Icons.chevron_right_rounded, size: 20, color: p.accent),
                  ],
                ),
                const SizedBox(height: 8),
                ...list.take(2).map((a) {
                  final isNew = seen != null && a.createdAt.isAfter(seen);
                  return Padding(
                    padding: const EdgeInsets.only(top: 6),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Container(
                          width: 38,
                          height: 38,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(color: a.info.color.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(12)),
                          child: Text(a.info.emoji, style: const TextStyle(fontSize: 18)),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(a.title,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(
                                      fontSize: 14.5,
                                      fontWeight: isNew ? FontWeight.w800 : FontWeight.w600,
                                      color: p.textPrimary)),
                              Text(a.message,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(fontSize: 12.5, color: p.textSecondary, height: 1.3)),
                            ],
                          ),
                        ),
                        if (isNew)
                          Padding(
                            padding: const EdgeInsets.only(left: 6, top: 4),
                            child: Container(width: 8, height: 8, decoration: BoxDecoration(color: p.accent, shape: BoxShape.circle)),
                          ),
                      ],
                    ),
                  );
                }),
              ],
            ),
          ),
        );
      },
    );
  }

  // ── Share with School: parent feedback / requests to the office ─────────

  Widget _buildShareCard(List<_StudentData> students) {
    final user = context.read<AuthService>().currentUser;
    final parentId = user?.id;
    if (parentId == null || parentId.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: ZestCard(
        padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
        radius: 24,
        onTap: () {
          HapticFeedback.selectionClick();
          Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => ShareWithSchoolScreen(
                parentId: parentId,
                parentName: _parentData?.name ?? user?.name ?? 'Parent',
                parentPhone: (_parentData?.phone.isNotEmpty ?? false) ? _parentData!.phone : (user?.phoneNumber ?? ''),
                children: [
                  for (final s in students)
                    FeedbackChild(id: s.id, name: s.name, className: s.className, section: s.section, busNumber: s.busNumber),
                ],
              ),
            ),
          );
        },
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(color: p.accentSoft, borderRadius: BorderRadius.circular(14)),
              child: Icon(Icons.forum_rounded, color: p.accent, size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Share with School',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: p.textPrimary, letterSpacing: -0.2)),
                  const SizedBox(height: 2),
                  Text('Feedback, a request or an idea for the office',
                      style: TextStyle(fontSize: 12.5, color: p.textSecondary)),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: p.accent),
          ],
        ),
      ),
    );
  }

  // ── School calendar card: next events for this family's classes ─────────

  Widget _buildCalendarCard(List<_StudentData> students) {
    final classes = students.map((s) => s.className.trim()).where((c) => c.isNotEmpty).toSet().toList();
    return StreamBuilder<List<CalendarEvent>>(
      stream: _calendarStream,
      builder: (context, snap) {
        final all = (snap.data ?? []).where((e) => e.isForAny(classes)).toList();
        if (all.isEmpty) return const SizedBox.shrink(); // nothing published yet
        final today = dayKey(DateTime.now());
        final upcoming = all.where((e) => e.end.compareTo(today) >= 0).take(2).toList();

        void open() {
          HapticFeedback.selectionClick();
          Navigator.push(context, MaterialPageRoute(builder: (_) => AcademicCalendarScreen(childClasses: classes)));
        }

        return ZestCard(
          padding: const EdgeInsets.fromLTRB(16, 14, 12, 12),
          radius: 24,
          onTap: open,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.calendar_month_rounded, size: 20, color: p.accent),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text('School Calendar',
                        style: TextStyle(fontSize: 16, fontWeight: FontWeight.w800, color: p.textPrimary, letterSpacing: -0.2)),
                  ),
                  Text('View all', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: p.accent)),
                  Icon(Icons.chevron_right_rounded, size: 20, color: p.accent),
                ],
              ),
              const SizedBox(height: 10),
              if (upcoming.isEmpty)
                Text('No upcoming events this year.', style: TextStyle(fontSize: 13, color: p.textSecondary))
              else
                ...upcoming.map((e) => _calendarRow(e, today)),
            ],
          ),
        );
      },
    );
  }

  Widget _calendarRow(CalendarEvent e, String today) {
    final days = parseDay(e.start).difference(parseDay(today)).inDays;
    final when = e.occursOn(today)
        ? 'Today'
        : days == 1
            ? 'Tomorrow'
            : '${days}d';
    final date = parseDay(e.start);
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    final label = '${weekdays[date.weekday - 1]}, ${date.day} ${months[date.month - 1]}'
        '${e.isMultiDay ? ' · ${e.days} days' : ''}${e.time != null ? ' · ${e.time12}' : ''}';
    return Padding(
      padding: const EdgeInsets.only(top: 6),
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: e.info.color.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(12)),
            child: Text(e.info.emoji, style: const TextStyle(fontSize: 18)),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(e.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: p.textPrimary)),
                Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, color: p.textSecondary)),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(color: e.info.color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(20)),
            child: Text(when, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w800, color: e.info.color)),
          ),
        ],
      ),
    );
  }

  // ── Child selector (only shown for parents with 2+ students) ──────────────

  Widget _buildStudentSelector(List<_StudentData> students, int selectedIndex) {
    return SizedBox(
      height: 38,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        physics: const BouncingScrollPhysics(),
        itemCount: students.length,
        separatorBuilder: (_, __) => const SizedBox(width: 8),
        itemBuilder: (context, i) {
          final selected = i == selectedIndex;
          final firstName = students[i].name.trim().split(RegExp(r'\s+')).first;
          return GestureDetector(
            onTap: () {
              if (selected) return;
              HapticFeedback.selectionClick();
              setState(() => _selectedStudentIndex = i);
            },
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 180),
              padding: const EdgeInsets.symmetric(horizontal: 16),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: selected ? p.accent : p.surface,
                borderRadius: BorderRadius.circular(19),
                boxShadow: [
                  BoxShadow(
                    color: p.shadow,
                    blurRadius: 8,
                    offset: const Offset(0, 2),
                  ),
                ],
              ),
              child: Text(
                firstName.isEmpty ? 'Student' : firstName,
                style: TextStyle(
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  color: selected ? p.onAccent : p.textPrimary,
                ),
              ),
            ),
          );
        },
      ),
    );
  }

  // ── 1. Top Bar Component ─────────────────────────────────────────────────────

  Widget _buildTopBar(String parentName) {
    return ZestGreetingHeader(
      name: parentName,
      subtitle: SchoolProfileService.current.name,
      actions: [
        const NotificationBell(),
      ],
    );
  }

  // ── 2. Search Bar Component ──────────────────────────────────────────────────

  Widget _buildSearchBar(AppPalette hp) {
    return Container(
      height: 50,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(color: hp.surface, borderRadius: BorderRadius.circular(18)),
      child: Row(
        children: [
          Icon(Icons.search_rounded, color: hp.textSecondary, size: 22),
          const SizedBox(width: 10),
          Expanded(
            child: TextField(
              controller: _searchController,
              onChanged: (val) => setState(() => _searchQuery = val.trim().toLowerCase()),
              style: TextStyle(fontSize: 14, color: hp.textPrimary, fontWeight: FontWeight.w500),
              cursorColor: hp.accent,
              decoration: InputDecoration(
                hintText: 'Search student or bus...',
                hintStyle: TextStyle(color: hp.textTertiary, fontSize: 14),
                border: InputBorder.none,
                isDense: true,
              ),
            ),
          ),
          if (_searchQuery.isNotEmpty)
            GestureDetector(
              onTap: () {
                _searchController.clear();
                setState(() => _searchQuery = '');
              },
              child: Icon(Icons.close_rounded, size: 18, color: hp.textTertiary),
            ),
        ],
      ),
    );
  }

  // ── 3. Active Bus Route Card Component ───────────────────────────────────────

  Widget _buildCurrentTrackingCard(_StudentData? student) {
    final busLabel = _trackingStudentId == student?.id && _trackingBusNumber != null
        ? _trackingBusNumber
        : (student?.busNumber?.isNotEmpty == true ? student!.busNumber : student?.busId) ?? 'Loading';
    return Container(
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(28)),
      child: Column(
        children: [
          SizedBox(
            height: 196,
            width: double.infinity,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(22),
              child: student == null
                  ? const Center(child: Text('Select a student to view bus tracking'))
                  : BusTrackingScreen(
                      key: ValueKey('home-tracking-${student.id}'),
                      targetStudentId: student.id,
                      compactMapOnly: true,
                      onLocationStatus: (status) {
                        if (!mounted) return;
                        setState(() {
                          _trackingStatusStudentId = student.id;
                          _trackingStatus = status;
                        });
                      },
                      onBusNumberResolved: (number) {
                        if (!mounted) return;
                        setState(() {
                          _trackingStudentId = student.id;
                          _trackingBusNumber = number;
                        });
                      },
                    ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 12, 6, 6),
            child: Row(
              children: [
                ZestRingIcon(icon: Icons.directions_bus_rounded, color: p.accent, size: 48),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Bus No. $busLabel',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.2)),
                      const SizedBox(height: 2),
                      Text(
                          _trackingStatusStudentId == student?.id && _trackingStatus != null
                              ? _trackingStatus!
                              : 'Bus location',
                          maxLines: 2,
                          style: TextStyle(fontSize: 13, color: p.textSecondary)),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
                ZestPillButton(label: 'Track', icon: Icons.near_me_rounded, height: 48, expand: false, onPressed: _handleTrackNavigation),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ── 4. Student Attendance Cards Component ───────────────────────────────────

  Widget _buildStudentAttendanceCard(_StudentData student) {
    final isPresent = student.attendanceStatus.toLowerCase() == 'present';
    final isAbsent = student.attendanceStatus.toLowerCase() == 'absent';
    final showAttendanceStatus = isPresent || isAbsent;
    final stopName = student.stopName?.trim();
    final classDetails = [
      if (student.className.trim().isNotEmpty) 'Class ${student.className.trim()}',
      if (student.section.trim().isNotEmpty) 'Section ${student.section.trim()}',
    ].join(' • ');

    return GestureDetector(
      onTap: () {
        HapticFeedback.selectionClick();
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => StudentDetailScreen(
              studentId: student.id,
              studentName: student.name,
              className: student.className,
              section: student.section,
              rollNumber: student.rollNumber,
              attendanceStatus: student.attendanceStatus,
              photoUrl: student.photoUrl,
            ),
          ),
        );
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 14),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(24)),
        child: Column(
          children: [
            Row(
              children: [
                PhotoAvatar(name: student.name, photoUrl: student.photoUrl, size: 64, radius: 20),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        student.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.2),
                      ),
                      if (classDetails.isNotEmpty) ...[
                        const SizedBox(height: 3),
                        Text(classDetails, style: TextStyle(fontSize: 13, color: p.textSecondary)),
                      ],
                      if (student.rollNumber.isNotEmpty) ...[
                        const SizedBox(height: 2),
                        Text('Roll No: ${student.rollNumber}', style: TextStyle(fontSize: 12, color: p.textTertiary)),
                      ],
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: p.textTertiary),
              ],
            ),
            if (showAttendanceStatus || (stopName != null && stopName.isNotEmpty)) ...[
              const SizedBox(height: 12),
              const ZestDashedDivider(),
              const SizedBox(height: 12),
              Row(
                children: [
                  if (stopName != null && stopName.isNotEmpty) ...[
                    Icon(Icons.location_on_rounded, size: 16, color: p.accent),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(stopName, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: p.textSecondary)),
                    ),
                  ] else
                    const Spacer(),
                  // Show a badge only when attendance has been recorded.
                  if (showAttendanceStatus)
                    ZestChip(
                      label: isPresent ? 'Present today' : 'Absent',
                      icon: isPresent ? Icons.check_circle_rounded : Icons.cancel_rounded,
                      color: isPresent ? p.success : p.danger,
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  // ── 5. Bottom Navigation Bar ─────────────────────────────────────────────────

  Widget _buildBottomNav() {
    return ZestBottomBar(
      currentIndex: _currentIndex,
      onTap: _onNavTap,
      items: const [
        ZestNavItem(icon: Icons.home_outlined, activeIcon: Icons.home_rounded, label: 'Home'),
        ZestNavItem(icon: Icons.place_outlined, activeIcon: Icons.place_rounded, label: 'Track'),
        ZestNavItem(icon: Icons.fact_check_outlined, activeIcon: Icons.fact_check_rounded, label: 'Attendance'),
        ZestNavItem(icon: Icons.person_outline_rounded, activeIcon: Icons.person_rounded, label: 'Profile'),
      ],
    );
  }

  void _onNavTap(int index) {
    if (index == 1) {
      _handleTrackNavigation();
      return;
    }
    if (index == 0) {
      setState(() => _currentIndex = 0);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_scrollController.hasClients) {
          _scrollController.animateTo(
            0,
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
          );
        }
      });
      return;
    }
    if (index == 2) {
      setState(() => _currentIndex = 2);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final sectionContext = _attendanceSectionKey.currentContext;
        if (sectionContext != null && mounted) {
          Scrollable.ensureVisible(
            sectionContext,
            alignment: 0.05,
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
          );
        }
      });
      return;
    }
    setState(() => _currentIndex = index);
  }

  // ── 6. Profile & Logout Tab ──────────────────────────────────────────────────

  Widget _buildProfileTab(String name, String phone) {
    return ZestProfileView(
      name: name,
      role: 'Parent / Guardian',
      rows: [
        if (phone.isNotEmpty) (Icons.phone_rounded, 'Phone', phone),
        (Icons.school_rounded, 'Institution', SchoolProfileService.current.name),
        (Icons.monetization_on_rounded, 'Coin Balance', '${_parentData?.coinBalance ?? 0} Coins'),
      ],
      appearance: const ThemeModeSwitch(),
      onLogout: _loggingOut ? null : _confirmAndLogout,
    );
  }

  Future<void> _confirmAndLogout() async {
    HapticFeedback.lightImpact();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text('Log out?', style: TextStyle(fontWeight: FontWeight.bold)),
        content: const Text('You will stop receiving bus notifications on this device until you sign in again.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, false),
            child: Text('Cancel', style: TextStyle(color: p.textPrimary)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: Text('Log Out', style: TextStyle(color: p.danger, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() => _loggingOut = true);
    final authService = context.read<AuthService>();
    final notificationService = context.read<NotificationService>();
    final firebaseService = context.read<FirebaseService>();
    final parentId = authService.currentUser?.id;
    if (parentId != null) {
      try {
        await notificationService
            .clearParentToken(parentId: parentId, firebaseService: firebaseService)
            .timeout(const Duration(seconds: 6));
      } catch (e) {
        // Offline / timeout must not block logout.
        debugPrint('ParentHome: clearing token failed: $e');
      }
      await PickupCodeService().forget(parentId);
    }
    await authService.logout();
    if (mounted) setState(() => _loggingOut = false);
  }
}

// ── Slide to Track Button ──────────────────────────────────────────────────────

class _SlideToTrackButton extends StatefulWidget {
  final VoidCallback onTrack;

  const _SlideToTrackButton({Key? key, required this.onTrack}) : super(key: key);

  @override
  State<_SlideToTrackButton> createState() => _SlideToTrackButtonState();
}

class _SlideToTrackButtonState extends State<_SlideToTrackButton> {
  AppPalette get p => context.palette;
  double _dragPosition = 0.0;
  static const double _trackHeight = 44.0;
  static const double _thumbSize = 36.0;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        final maxDrag = constraints.maxWidth - _thumbSize - 8.0;

        return GestureDetector(
          onTap: () {
            HapticFeedback.mediumImpact();
            widget.onTrack();
          },
          child: Container(
            height: _trackHeight,
            padding: const EdgeInsets.symmetric(horizontal: 4),
            decoration: BoxDecoration(
              color: p.textPrimary.withOpacity(0.92),
              borderRadius: BorderRadius.circular(_trackHeight / 2),
            ),
            child: Stack(
              alignment: Alignment.centerLeft,
              children: [
                Center(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text(
                        'Slide to track bus',
                        style: TextStyle(
                          color: Colors.white70,
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.2,
                        ),
                      ),
                      const SizedBox(width: 4),
                      Icon(Icons.chevron_right, size: 16, color: Colors.white.withOpacity(0.4)),
                      Icon(Icons.chevron_right, size: 16, color: Colors.white.withOpacity(0.7)),
                    ],
                  ),
                ),
                Positioned(
                  left: 4 + _dragPosition,
                  child: GestureDetector(
                    onHorizontalDragUpdate: (details) {
                      setState(() {
                        _dragPosition = (_dragPosition + details.delta.dx).clamp(0.0, maxDrag);
                      });
                    },
                    onHorizontalDragEnd: (details) {
                      if (_dragPosition >= maxDrag * 0.65) {
                        HapticFeedback.mediumImpact();
                        widget.onTrack();
                      }
                      setState(() {
                        _dragPosition = 0.0;
                      });
                    },
                    child: Container(
                      width: _thumbSize,
                      height: _thumbSize,
                      decoration: BoxDecoration(
                        color: p.accent,
                        shape: BoxShape.circle,
                        boxShadow: [
                          BoxShadow(
                            color: p.shadow,
                            blurRadius: 4,
                            offset: const Offset(0, 1),
                          ),
                        ],
                      ),
                      child: Icon(
                        Icons.directions_bus_filled_rounded,
                        color: p.textPrimary,
                        size: 19,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
