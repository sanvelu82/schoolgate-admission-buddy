import 'dart:async';
import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';
import 'bus_intro_screen.dart';
import 'student_detail_screen.dart';

// ── Data models ────────────────────────────────────────────────────────────────

class _StudentData {
  final String id;
  final String name;
  final String className;
  final String section;
  final String rollNumber;
  final String attendanceStatus; // 'Present' / 'Absent' / 'Unknown'

  const _StudentData({
    required this.id,
    required this.name,
    required this.className,
    required this.section,
    required this.rollNumber,
    required this.attendanceStatus,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'className': className,
        'section': section,
        'rollNumber': rollNumber,
        'attendanceStatus': attendanceStatus,
      };

  factory _StudentData.fromJson(Map<String, dynamic> j) => _StudentData(
        id: j['id']?.toString() ?? '',
        name: j['name']?.toString() ?? 'Student',
        className: j['className']?.toString() ?? '',
        section: j['section']?.toString() ?? '',
        rollNumber: j['rollNumber']?.toString() ?? '',
        attendanceStatus: j['attendanceStatus']?.toString() ?? 'Unknown',
      );
}

class _ParentData {
  final String name;
  final String phone;
  final int coinBalance;
  final List<_StudentData> students;

  const _ParentData({
    required this.name,
    required this.phone,
    required this.coinBalance,
    required this.students,
  });

  Map<String, dynamic> toJson() => {
        'name': name,
        'phone': phone,
        'coinBalance': coinBalance,
        'students': students.map((s) => s.toJson()).toList(),
      };

  factory _ParentData.fromJson(Map<String, dynamic> j) => _ParentData(
        name: j['name']?.toString() ?? 'Parent',
        phone: j['phone']?.toString() ?? '',
        coinBalance: (j['coinBalance'] as num?)?.toInt() ?? 0,
        students: (j['students'] as List<dynamic>? ?? [])
            .map((s) => _StudentData.fromJson(Map<String, dynamic>.from(s as Map)))
            .toList(),
      );
}

// ── Screen ─────────────────────────────────────────────────────────────────────

class ParentHomeScreen extends StatefulWidget {
  const ParentHomeScreen({Key? key}) : super(key: key);

  @override
  State<ParentHomeScreen> createState() => _ParentHomeScreenState();
}

class _ParentHomeScreenState extends State<ParentHomeScreen> {
  int _currentIndex = 0;
  int _selectedStudentIndex = 0;
  
  _ParentData? _parentData;
  bool _loadingData = true;

  StreamSubscription<DocumentSnapshot>? _parentSub;
  StreamSubscription<QuerySnapshot>? _studentsSub;
  bool _isRealtimeSetup = false;

  static const Color primaryColor = Color(0xFFE91E63);
  static const Color lightText = Color(0xFF64748B);

  late ScrollController _scrollController;
  late PageController _studentPageController;

  @override
  void initState() {
    super.initState();
    _scrollController = ScrollController();
    _studentPageController = PageController();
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
        _parentSub = firebaseService.parents.doc(parentDoc.id).snapshots().listen((_) {
           if (mounted) _refreshParentDataFromFirebase(parentId);
        });
      }
    });

    _studentsSub = firebaseService.students.where('parentId', isEqualTo: parentId).snapshots().listen((_) {
        if (mounted) _refreshParentDataFromFirebase(parentId);
    });
  }

  @override
  void dispose() {
    _scrollController.dispose();
    _studentPageController.dispose();
    _parentSub?.cancel();
    _studentsSub?.cancel();
    super.dispose();
  }

  Future<void> _syncParentNotificationToken() async {
    if (!mounted) return;
    final parentId = context.read<AuthService>().currentUser?.id;
    if (parentId == null) return;
    await context.read<NotificationService>().syncParentToken(
          parentId: parentId,
          firebaseService: context.read<FirebaseService>(),
        );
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

  Future<void> _refreshParentDataFromFirebase(String parentId) async {
    try {
      final firebaseService = context.read<FirebaseService>();

      final results = await Future.wait([
        firebaseService.findParentById(parentId),
        firebaseService.students
            .where('parentId', isEqualTo: parentId)
            .get(),
      ]);

      final parentDoc = results[0];
      final studentsSnap = results[1];

      final parentRaw = (parentDoc as dynamic)?.data() as Map<String, dynamic>? ?? {};
      final name = _firstStr(parentRaw, ['name', 'displayName', 'parentName']) ?? parentId;
      final phone = _firstStr(parentRaw, ['phone', 'mobile', 'phoneNumber']) ?? '';
      final coins = (parentRaw['coinBalance'] ?? parentRaw['coins'] ?? parentRaw['balance'] ?? 0);
      final coinBalance = (coins as num).toInt();

      final studentsQuery = studentsSnap as dynamic;
      final studentDocs = (studentsQuery?.docs ?? []) as List<dynamic>;
      final Map<String, _StudentData> uniqueStudents = {};

      for (var doc in studentDocs) {
        final d = doc.data() as Map<String, dynamic>? ?? {};
        uniqueStudents[doc.id] = _StudentData(
          id: doc.id as String,
          name: _firstStr(d, ['studentFullName', 'name', 'studentName', 'fullName', 'firstName', 'student_name']) ?? 'Student',
          className: _firstStr(d, ['className', 'class', 'grade', 'standard', 'classApplyingFor']) ?? '',
          section: _firstStr(d, ['section']) ?? '',
          rollNumber: _firstStr(d, ['registrationNumber', 'regNo', 'rollNumber', 'roll', 'admissionNumber']) ?? '',
          attendanceStatus: _firstStr(d, ['attendanceStatus', 'attendance', 'todayStatus']) ?? 'Unknown',
        );
      }

      final ids = parentRaw['studentIds'] ?? parentRaw['childrenIds'] ?? parentRaw['students'];
      if (ids is List && ids.isNotEmpty) {
        for (final sid in ids) {
          final strId = sid.toString();
          if (strId.isNotEmpty && !uniqueStudents.containsKey(strId)) {
            try {
              final sdoc = await firebaseService.students.doc(strId).get();
              if (sdoc.exists) {
                final d = sdoc.data() as Map<String, dynamic>? ?? {};
                uniqueStudents[sdoc.id] = _StudentData(
                  id: sdoc.id,
                  name: _firstStr(d, ['studentFullName', 'name', 'studentName', 'fullName', 'firstName', 'student_name']) ?? 'Student',
                  className: _firstStr(d, ['className', 'class', 'grade', 'standard', 'classApplyingFor']) ?? '',
                  section: _firstStr(d, ['section']) ?? '',
                  rollNumber: _firstStr(d, ['registrationNumber', 'regNo', 'rollNumber', 'roll', 'admissionNumber']) ?? '',
                  attendanceStatus: _firstStr(d, ['attendanceStatus', 'attendance', 'todayStatus']) ?? 'Unknown',
                );
              }
            } catch (_) {}
          }
        }
      }

      final students = uniqueStudents.values.toList();

      final fresh = _ParentData(
        name: name,
        phone: phone,
        coinBalance: coinBalance,
        students: students,
      );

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

  String? _firstStr(Map<String, dynamic> data, List<String> keys) {
    for (final key in keys) {
      final val = data[key]?.toString().trim();
      if (val != null && val.isNotEmpty) return val;
    }
    return null;
  }

  // ── Build ────────────────────────────────────────────────────────────────────

  @override
  Widget build(BuildContext context) {
    final parentName = _parentData?.name ?? 'Parent';
    final parentPhone = _parentData?.phone ?? '';
    
    final List<Widget> pages = [
      _buildHomeContent(),
      _buildProfileTab(parentName, parentPhone),
    ];

    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      body: SafeArea(
        top: _currentIndex == 0,
        child: pages[_currentIndex],
      ),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentIndex,
        onTap: (index) => setState(() => _currentIndex = index),
        type: BottomNavigationBarType.fixed,
        selectedItemColor: Colors.pink,
        unselectedItemColor: Colors.grey,
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.home), label: 'Home'),
          BottomNavigationBarItem(icon: Icon(Icons.person), label: 'Profile'),
        ],
      ),
    );
  }

  Widget _buildHomeContent() {
    final parentName = _parentData?.name ?? 'Parent';
    
    return Column(
      children: [
        // Premium Header
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 20.0),
          decoration: const BoxDecoration(
            gradient: LinearGradient(
              colors: [Color(0xFFE91E63), Color(0xFF9C27B0)],
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: BorderRadius.only(
              bottomLeft: Radius.circular(32),
              bottomRight: Radius.circular(32),
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        Container(
                          padding: const EdgeInsets.all(4),
                          decoration: const BoxDecoration(
                            color: Colors.white,
                            shape: BoxShape.circle,
                          ),
                          child: Image.asset('assets/logo.png', width: 42, height: 42),
                        ),
                        const SizedBox(width: 12),
                        const Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('SVV HI - TECH', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w900, letterSpacing: 0.3)),
                              Text('SRI VINAYAGA VIDYALAYA', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700), overflow: TextOverflow.ellipsis),
                              Text('PARENT PORTAL', style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: 1.2)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              Text('Welcome back, $parentName!', style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w500)),
            ],
          ),
        ),
        
        Expanded(
          child: ListView(
            controller: _scrollController,
            padding: const EdgeInsets.only(top: 20, bottom: 100),
            physics: const BouncingScrollPhysics(),
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Your Children', style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.black87)),
                    const SizedBox(height: 20),
                    _buildStudentCards(),
                  ],
                ),
              ),
              const SizedBox(height: 35),
              // ── ACTION GRID ─────────────────────────────────────────────────────
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Quick Actions',
                        style: TextStyle(
                            fontSize: 22, fontWeight: FontWeight.bold, color: Colors.black87)),
                    const SizedBox(height: 15),
                    GridView.count(
                      crossAxisCount: 2,
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      crossAxisSpacing: 16,
                      mainAxisSpacing: 16,
                      children: [
                        _buildActionCard(
                          label: 'Bus Tracking',
                          icon: Icons.directions_bus_filled_rounded,
                          color: Colors.blue,
                          onTap: () async {

                            final doc = await FirebaseFirestore.instance.collection('app_settings').doc('global').get();
                            final isEnabled = doc.data()?['parentTrackingEnabled'] ?? true;
                            if (!isEnabled) {
                              if (context.mounted) {
                                ScaffoldMessenger.of(context).showSnackBar(
                                  const SnackBar(content: Text('Tracking is currently disabled by the Transport Admin.')),
                                );
                              }
                              return;
                            }

                            final targetStudentId = (_parentData?.students.isNotEmpty == true && _selectedStudentIndex < _parentData!.students.length) 
                               ? _parentData!.students[_selectedStudentIndex].id 
                               : null;
                            Navigator.push(context,
                                MaterialPageRoute(builder: (_) => BusIntroScreen(targetStudentId: targetStudentId)));
                          },
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 30),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildStudentCards() {
    if (_loadingData && _parentData == null) {
      return Container(
        height: 100,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFE0E0E0)),
        ),
        child: const Center(child: CircularProgressIndicator(strokeWidth: 2)),
      );
    }

    final students = _parentData?.students ?? [];

    if (students.isEmpty) {
      return Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: const Color(0xFFE0E0E0)),
        ),
        child: const Center(
          child: Text('No students linked to this account.',
              style: TextStyle(color: lightText)),
        ),
      );
    }

    return Column(
      children: [
        SizedBox(
          height: 140,
          child: PageView.builder(
            controller: _studentPageController,
            itemCount: students.length,
            onPageChanged: (i) => setState(() => _selectedStudentIndex = i),
            itemBuilder: (_, i) => GestureDetector(
              onTap: () {
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => StudentDetailScreen(
                      studentId: students[i].id,
                      studentName: students[i].name,
                      className: students[i].className,
                      section: students[i].section,
                      rollNumber: students[i].rollNumber,
                      attendanceStatus: students[i].attendanceStatus,
                    ),
                  ),
                );
              },
              child: _buildStudentCard(students[i]),
            ),
          ),
        ),
        if (students.length > 1) ...[
          const SizedBox(height: 10),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: List.generate(
              students.length,
              (i) => AnimatedContainer(
                duration: const Duration(milliseconds: 250),
                margin: const EdgeInsets.symmetric(horizontal: 3),
                width: i == _selectedStudentIndex ? 18 : 7,
                height: 7,
                decoration: BoxDecoration(
                  color: i == _selectedStudentIndex
                      ? primaryColor
                      : Colors.grey.shade300,
                  borderRadius: BorderRadius.circular(4),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildStudentCard(_StudentData student) {
    final attendanceColor = student.attendanceStatus.toLowerCase() == 'present'
        ? Colors.green
        : student.attendanceStatus.toLowerCase() == 'absent'
            ? Colors.red
            : Colors.orange;

    return Container(
      margin: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.grey.withOpacity(0.1),
            spreadRadius: 2,
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      padding: const EdgeInsets.all(20),
      child: Row(
        children: [
          Container(
            width: 60,
            height: 60,
            decoration: BoxDecoration(
              color: Colors.pink.withOpacity(0.1),
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child: Text(
              student.name.isNotEmpty ? student.name[0].toUpperCase() : 'S',
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: Colors.pink),
            ),
          ),
          const SizedBox(width: 20),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Text(student.name,
                    style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.bold,
                        color: Colors.black87),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis),
                const SizedBox(height: 4),
                Text(
                  [
                    if (student.className.isNotEmpty) 'Class ${student.className}',
                    if (student.rollNumber.isNotEmpty) 'Reg No ${student.rollNumber}',
                  ].join(' • '),
                  style: const TextStyle(
                      fontSize: 13, color: Colors.grey),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: attendanceColor.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            student.attendanceStatus.toLowerCase() == 'present'
                                ? Icons.check_circle
                                : Icons.info,
                            size: 14,
                            color: attendanceColor,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            student.attendanceStatus.toUpperCase(),
                            style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.bold,
                                color: attendanceColor),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const Icon(Icons.chevron_right, color: Colors.grey),
        ],
      ),
    );
  }

  Widget _buildActionCard({required String label, required IconData icon, required Color color, required VoidCallback onTap}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(
              color: Colors.grey.withOpacity(0.1),
              spreadRadius: 2,
              blurRadius: 8,
              offset: const Offset(0, 2),
            ),
          ],
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: color.withOpacity(0.1),
                shape: BoxShape.circle,
              ),
              child: Icon(icon, size: 40, color: color),
            ),
            const SizedBox(height: 16),
            Text(label, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          ],
        ),
      ),
    );
  }

  Widget _buildProfileTab(String name, String phone) {
    return SingleChildScrollView(
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 40.0),
            decoration: const BoxDecoration(
              gradient: LinearGradient(
                colors: [Color(0xFFE91E63), Color(0xFF9C27B0)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
            ),
            child: Row(
              children: [
                CircleAvatar(
                  radius: 35,
                  backgroundColor: Colors.white,
                  child: Text(
                    name.isNotEmpty ? name[0].toUpperCase() : 'P',
                    style: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: Colors.pink),
                  ),
                ),
                const SizedBox(width: 20),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name, style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold)),
                      if (phone.isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(phone, style: const TextStyle(color: Colors.white70, fontSize: 16)),
                      ]
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          Padding(
            padding: const EdgeInsets.all(20.0),
            child: ElevatedButton.icon(
              style: ElevatedButton.styleFrom(
                backgroundColor: Colors.red.shade50,
                foregroundColor: Colors.red,
                elevation: 0,
                minimumSize: const Size(double.infinity, 56),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
              ),
              icon: const Icon(Icons.logout),
              label: const Text('Log Out', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              onPressed: () async {
                final parentId = context.read<AuthService>().currentUser?.id;
                if (parentId != null) {
                  // Clear FCM token from Firestore so push notifications
                  // stop immediately after logout — not just when token refreshes.
                  await context.read<NotificationService>().clearParentToken(
                    parentId: parentId,
                    firebaseService: context.read<FirebaseService>(),
                  );
                }
                await context.read<AuthService>().logout();
              },
            ),
          ),
        ],
      ),
    );
  }
}
