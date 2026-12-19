import 'package:flutter/material.dart';
import '../services/school_profile.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';
import 'announcements_screen.dart';
import '../widgets/notification_bell.dart';
import 'bus_tracking_screen.dart';
import 'teacher/homework_tab.dart';
import 'teacher/announcements_tab.dart';
import 'teacher/complaints_tab.dart';
import 'teacher/student_list_tab.dart';
import 'teacher/exam_marks_tab.dart';
import '../theme/app_theme.dart';
import '../widgets/theme_mode_switch.dart';
import '../widgets/zest.dart';

class TeacherHomeScreen extends StatefulWidget {
  const TeacherHomeScreen({Key? key}) : super(key: key);

  @override
  State<TeacherHomeScreen> createState() => _TeacherHomeScreenState();
}

class _TeacherHomeScreenState extends State<TeacherHomeScreen> {
  AppPalette get p => context.palette;
  int _currentIndex = 0;
  
  // To handle sub-navigation inside Home tab
  Widget? _currentHomeView;
  String _currentHomeTitle = '';

  @override
  void initState() {
    super.initState();
    // Teachers and the principal receive school announcements on this device.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      context.read<AuthService>().ensureStaffPhoto();
      final staffId = context.read<AuthService>().currentUser?.id;
      if (staffId == null || staffId.isEmpty) return;
      context
          .read<NotificationService>()
          .syncStaffToken(staffDocId: staffId, firebaseService: context.read<FirebaseService>())
          .catchError((e) => debugPrint('TeacherHome: staff token sync failed: $e'));
    });
  }

  void _openHomeView(String title, Widget view) {
    setState(() {
      _currentHomeTitle = title;
      _currentHomeView = view;
    });
  }

  @override
  Widget build(BuildContext context) {
    final authService = context.watch<AuthService>();
    final user = authService.currentUser;
    final classes = user?.classes ?? [];

    final List<Widget> pages = [
      _buildHomeWrapper(user?.name ?? 'Teacher', classes),
      _buildBus(user?.needsTransport ?? false, user?.assignedBusId, user?.assignedBusNumber),
      _buildProfile(user?.name, user?.phoneNumber, authService),
    ];

    return PopScope(
      // Android back closes an open dashboard section before leaving the app.
      canPop: _currentIndex == 0 && _currentHomeView == null,
      onPopInvokedWithResult: (didPop, _) {
        if (didPop) return;
        setState(() {
          if (_currentHomeView != null) {
            _currentHomeView = null;
          } else {
            _currentIndex = 0;
          }
        });
      },
      child: Scaffold(
        backgroundColor: p.background,
        body: pages[_currentIndex],
        bottomNavigationBar: ZestBottomBar(
          currentIndex: _currentIndex,
          onTap: (index) {
            setState(() {
              _currentIndex = index;
              // Reset home view if navigating away or tapping home again
              if (index == 0) _currentHomeView = null;
            });
          },
          items: const [
            ZestNavItem(icon: Icons.home_outlined, activeIcon: Icons.home_rounded, label: 'Home'),
            ZestNavItem(icon: Icons.directions_bus_outlined, activeIcon: Icons.directions_bus_rounded, label: 'Bus'),
            ZestNavItem(icon: Icons.person_outline_rounded, activeIcon: Icons.person_rounded, label: 'Profile'),
          ],
        ),
      ),
    );
  }

  Widget _buildHomeWrapper(String name, List<String> classes) {
    if (_currentHomeView != null) {
      return Column(
        children: [
          ZestTopBar(
            title: _currentHomeTitle,
            onBack: () => setState(() => _currentHomeView = null),
          ),
          Expanded(
            child: MediaQuery.removePadding(
              context: context,
              removeTop: true,
              child: ZestFormTheme(child: _currentHomeView!),
            ),
          ),
        ],
      );
    }
    return _buildHome(name, classes);
  }

  Widget _buildHome(String name, List<String> classes) {
    final tiles = <Widget>[
      _buildDashboardCard(
        title: 'School Notices',
        caption: 'From the office',
        icon: Icons.notifications_active_rounded,
        color: p.accent,
        onTap: () => _openHomeView(
          'School Notices',
          AnnouncementsScreen(staffId: context.read<AuthService>().currentUser?.id, embedded: true),
        ),
      ),
      _buildDashboardCard(
        title: 'Homework',
        caption: 'Post for your class',
        icon: Icons.menu_book_rounded,
        color: p.info,
        onTap: () => _openHomeView('Homework', HomeworkTab(classes: classes)),
      ),
      _buildDashboardCard(
        title: 'Announcements',
        caption: 'Notify parents',
        icon: Icons.campaign_rounded,
        color: p.warning,
        onTap: () => _openHomeView('Announcements', AnnouncementsTab(classes: classes)),
      ),
      _buildDashboardCard(
        title: 'Complaints',
        caption: 'From parents',
        icon: Icons.report_problem_rounded,
        color: p.danger,
        onTap: () => _openHomeView('Complaints', ComplaintsTab(classes: classes)),
      ),
      _buildDashboardCard(
        title: 'Student List',
        caption: 'Your class roster',
        icon: Icons.people_alt_rounded,
        color: p.success,
        onTap: () => _openHomeView('Student List', const StudentListTab()),
      ),
    ];

    return Column(
      children: [
        ZestHeader(
          child: ZestGreetingHeader(
          photoUrl: context.read<AuthService>().currentUser?.photoUrl,
          name: name,
          subtitle: 'Teacher · ${SchoolProfileService.current.name}',
          actions: [
            const NotificationBell(),
            ZestCircleButton(icon: Icons.person_outline_rounded, onTap: () => setState(() => _currentIndex = 2)),
          ],
        ),
        ),
        Expanded(
          child: ListView(
            physics: const BouncingScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(kZestGutter, 2, kZestGutter, 24),
            children: [
        ZestHeroCard(
          title: 'Exam Marks',
          subtitle: classes.isEmpty ? 'Upload marks and notify parents' : 'Classes: ${classes.join(', ')}',
          icon: Icons.assessment_rounded,
          trailingIcon: Icons.open_in_new_rounded,
          onTap: () => _openHomeView('Exam Marks', const ExamMarksTab()),
        ),
        const SizedBox(height: 24),
        const ZestSectionTitle('Dashboard', action: 'Teacher tools'),
        const SizedBox(height: 14),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          // The charcoal header already covers the status bar.
          padding: EdgeInsets.zero,
          physics: const NeverScrollableScrollPhysics(),
          crossAxisSpacing: 10,
          mainAxisSpacing: 10,
          childAspectRatio: 2.05,
          children: tiles,
        ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildDashboardCard({required String title, required String caption, required IconData icon, required Color color, required VoidCallback onTap}) {
    return ZestCard(
      onTap: onTap,
      padding: const EdgeInsets.all(12),
      child: Row(
        children: [
          ZestRingIcon(icon: icon, color: p.accent, size: 42),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(caption.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w600, color: p.textTertiary, letterSpacing: 0.5)),
                const SizedBox(height: 3),
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.3)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildProfile(String? name, String? phone, AuthService authService) {
    return ZestProfileView(
      photoUrl: context.read<AuthService>().currentUser?.photoUrl,
      name: name ?? 'Teacher',
      role: 'Teacher',
      rows: [
        (Icons.person_rounded, 'Full name', name ?? 'Teacher'),
        (Icons.phone_rounded, 'Phone', phone ?? 'No Phone Number'),
      ],
      appearance: const ThemeModeSwitch(),
      onLogout: () async {
        await authService.logout();
      },
    );
  }

  Widget _buildBus(bool needsTransport, String? busId, String? busNumber) {
    if (!needsTransport) {
      return const ZestEmptyState(
        icon: Icons.directions_bus_rounded,
        title: 'No Transport Assigned',
        message: 'You are not registered for the school bus.',
      );
    }

    if (busId == null || busId.isEmpty) {
      return ZestEmptyState(
        icon: Icons.directions_bus_rounded,
        color: p.warning,
        title: 'Bus Unassigned',
        message: 'Your route stop has no bus assigned yet.',
      );
    }

    return Scaffold(
      body: BusTrackingScreen(targetStudentId: null, targetBusId: busId, targetBusNumber: busNumber),
    );
  }
}
