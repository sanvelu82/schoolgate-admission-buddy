import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import 'bus_tracking_screen.dart';
import 'teacher/homework_tab.dart';
import 'teacher/announcements_tab.dart';
import 'teacher/complaints_tab.dart';
import 'teacher/student_list_tab.dart';
import 'teacher/exam_marks_tab.dart';

class TeacherHomeScreen extends StatefulWidget {
  const TeacherHomeScreen({Key? key}) : super(key: key);

  @override
  State<TeacherHomeScreen> createState() => _TeacherHomeScreenState();
}

class _TeacherHomeScreenState extends State<TeacherHomeScreen> {
  int _currentIndex = 0;
  
  // To handle sub-navigation inside Home tab
  Widget? _currentHomeView;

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

    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      appBar: _currentIndex == 0 
          ? null 
          : AppBar(
              title: const Text('SVV HI - TECH', style: TextStyle(fontWeight: FontWeight.bold, color: Colors.black)),
              backgroundColor: Colors.white,
              elevation: 0,
            ),
      body: SafeArea(
        top: _currentIndex == 0,
        child: pages[_currentIndex],
      ),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _currentIndex,
        onTap: (index) {
          setState(() {
            _currentIndex = index;
            // Reset home view if navigating away or tapping home again
            if (index == 0) _currentHomeView = null;
          });
        },
        type: BottomNavigationBarType.fixed,
        selectedItemColor: Colors.pink,
        unselectedItemColor: Colors.grey,
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.home), label: 'Home'),
          BottomNavigationBarItem(icon: Icon(Icons.directions_bus), label: 'Bus'),
          BottomNavigationBarItem(icon: Icon(Icons.person), label: 'Profile'),
        ],
      ),
    );
  }

  Widget _buildHomeWrapper(String name, List<String> classes) {
    if (_currentHomeView != null) {
      return _currentHomeView!;
    }
    return _buildHome(name, classes);
  }

  Widget _buildHome(String name, List<String> classes) {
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
              if (_currentHomeView != null)
                GestureDetector(
                  onTap: () => setState(() => _currentHomeView = null),
                  child: const Padding(
                    padding: EdgeInsets.only(bottom: 16.0),
                    child: Icon(Icons.arrow_back, color: Colors.white),
                  ),
                ),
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
                              Text('TEACHER PORTAL', style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: 1.2)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: Colors.white,
                    child: Text(
                      name.isNotEmpty ? name[0].toUpperCase() : 'T',
                      style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Colors.pink),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              Text('Welcome back, $name!', style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w500)),
            ],
          ),
        ),
        
        // Dashboard Content
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20.0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Dashboard', style: TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.black87)),
                const SizedBox(height: 20),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            crossAxisSpacing: 16,
            mainAxisSpacing: 16,
            children: [
              _buildDashboardCard(
                title: 'Homework',
                icon: Icons.book,
                color: Colors.blue,
                onTap: () => setState(() => _currentHomeView = HomeworkTab(classes: classes)),
              ),
              _buildDashboardCard(
                title: 'Announcements',
                icon: Icons.campaign,
                color: Colors.orange,
                onTap: () => setState(() => _currentHomeView = AnnouncementsTab(classes: classes)),
              ),
              _buildDashboardCard(
                title: 'Complaints',
                icon: Icons.report_problem,
                color: Colors.red,
                onTap: () => setState(() => _currentHomeView = ComplaintsTab(classes: classes)),
              ),
              _buildDashboardCard(
                title: 'Student List',
                icon: Icons.people,
                color: Colors.teal,
                onTap: () => setState(() => _currentHomeView = const StudentListTab()),
              ),
              _buildDashboardCard(
                title: 'Exam Marks',
                icon: Icons.assessment,
                color: Colors.deepPurple,
                onTap: () => setState(() => _currentHomeView = const ExamMarksTab()),
              ),
              ],
            ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildDashboardCard({required String title, required IconData icon, required Color color, required VoidCallback onTap}) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(color: Colors.grey.withOpacity(0.1), spreadRadius: 2, blurRadius: 8, offset: const Offset(0, 2)),
          ],
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(color: color.withOpacity(0.1), shape: BoxShape.circle),
              child: Icon(icon, size: 40, color: color),
            ),
            const SizedBox(height: 16),
            Text(title, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
          ],
        ),
      ),
    );
  }

  Widget _buildProfile(String? name, String? phone, AuthService authService) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            const CircleAvatar(
              radius: 50,
              backgroundColor: Colors.pink,
              child: Icon(Icons.person, size: 60, color: Colors.white),
            ),
            const SizedBox(height: 24),
            Text(name ?? 'Teacher', style: const TextStyle(fontSize: 28, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Text(phone ?? 'No Phone Number', style: const TextStyle(fontSize: 16, color: Colors.grey)),
            const SizedBox(height: 48),
            SizedBox(
              width: double.infinity,
              height: 50,
              child: ElevatedButton.icon(
                onPressed: () async {
                  await authService.logout();
                },
                icon: const Icon(Icons.logout),
                label: const Text('Log Out', style: TextStyle(fontSize: 18)),
                style: ElevatedButton.styleFrom(backgroundColor: Colors.red, foregroundColor: Colors.white),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBus(bool needsTransport, String? busId, String? busNumber) {
    if (!needsTransport) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: const [
            Icon(Icons.directions_bus, size: 64, color: Colors.grey),
            SizedBox(height: 16),
            Text('No Transport Assigned', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
            SizedBox(height: 8),
            Text('You are not registered for the school bus.', style: TextStyle(color: Colors.grey)),
          ],
        ),
      );
    }

    if (busId == null || busId.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: const [
            Icon(Icons.directions_bus, size: 64, color: Colors.orange),
            SizedBox(height: 16),
            Text('Bus Unassigned', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
            SizedBox(height: 8),
            Text('Your route stop has no bus assigned yet.', style: TextStyle(color: Colors.grey)),
          ],
        ),
      );
    }

    return Scaffold(
      body: BusTrackingScreen(targetStudentId: null, targetBusId: busId), 
    );
  }
}
