const fs = require('fs');
const path = require('path');

const filePath = path.join(process.cwd(), 'schoolgate_app/lib/screens/driver_home_screen.dart');
let content = fs.readFileSync(filePath, 'utf8');

// 1. Add dart:ui import
if (!content.includes("import 'dart:ui';")) {
  content = content.replace("import 'dart:math' as math;", "import 'dart:math' as math;\nimport 'dart:ui';");
}

// 2. Replace Scaffold in _DriverHomeScreenState
const scaffoldRegex = /return Scaffold\([\s\S]*?bottomNavigationBar: BottomNavigationBar\([\s\S]*?\),\n    \);/m;

const newScaffold = `return Scaffold(
      extendBody: true,
      appBar: AppBar(
        title: const Text('Driver Portal', style: TextStyle(fontWeight: FontWeight.w800, color: Color(0xFF1E293B))),
        centerTitle: false,
        backgroundColor: Colors.white.withOpacity(0.9),
        surfaceTintColor: Colors.transparent,
        flexibleSpace: ClipRRect(
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 10, sigmaY: 10),
            child: Container(color: Colors.transparent),
          ),
        ),
        elevation: 0,
        actions: [
          IconButton(
            icon: Icon(
              _isGpsActive ? Icons.my_location : Icons.location_disabled,
              color: _isGpsActive ? const Color(0xFF00C853) : Colors.red,
            ),
            onPressed: _toggleGpsTracking,
          ),
          IconButton(
            icon: const Icon(Icons.logout, color: Color(0xFF64748B)),
            onPressed: () async {
              final confirmed = await showDialog<bool>(
                context: context,
                builder: (context) => AlertDialog(
                  title: const Text('Logout'),
                  content: const Text('Are you sure you want to logout?'),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(context, false),
                      child: const Text('Cancel'),
                    ),
                    TextButton(
                      onPressed: () async {
                        Navigator.pop(context); // Close dialog
                        if (mounted) {
                          Navigator.of(context, rootNavigator: true).popUntil((route) => route.isFirst);
                          await _stopGpsTracking(showFeedback: false, persistPreference: true);
                          await context.read<AuthService>().logout();
                        }
                      },
                      child: const Text('Logout', style: TextStyle(color: Colors.red)),
                    ),
                  ],
                ),
              );

              if (confirmed == true && mounted) {
                await _stopGpsTracking(showFeedback: false, persistPreference: true);
                await context.read<AuthService>().logout();
              }
            },
          ),
        ],
      ),
      body: _buildPage(_selectedIndex),
      bottomNavigationBar: Container(
        margin: const EdgeInsets.only(left: 20, right: 20, bottom: 24),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(30),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withOpacity(0.1),
              blurRadius: 20,
              offset: const Offset(0, 10),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(30),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 15, sigmaY: 15),
            child: Container(
              color: Colors.white.withOpacity(0.85),
              child: BottomNavigationBar(
                backgroundColor: Colors.transparent,
                elevation: 0,
                selectedItemColor: const Color(0xFF0F172A),
                unselectedItemColor: const Color(0xFF94A3B8),
                showSelectedLabels: true,
                showUnselectedLabels: false,
                type: BottomNavigationBarType.fixed,
                currentIndex: _selectedIndex,
                onTap: (index) {
                  setState(() => _selectedIndex = index);
                },
                items: const [
                  BottomNavigationBarItem(
                    icon: Icon(Icons.map_rounded),
                    activeIcon: Icon(Icons.map_rounded, size: 28),
                    label: 'Route',
                  ),
                  BottomNavigationBarItem(
                    icon: Icon(Icons.people_alt_rounded),
                    activeIcon: Icon(Icons.people_alt_rounded, size: 28),
                    label: 'Students',
                  ),
                  BottomNavigationBarItem(
                    icon: Icon(Icons.person_rounded),
                    activeIcon: Icon(Icons.person_rounded, size: 28),
                    label: 'Profile',
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );`;

content = content.replace(scaffoldRegex, newScaffold);

// 3. Replace DriverRoutePage UI elements
const routePageStackRegex = /children: \[\n\s*_DriverLiveMap\([\s\S]*?\]/m;

const newRoutePageStackChildren = `children: [
                _DriverLiveMap(
                  busId: busId,
                  lastPosition: lastPosition,
                ),
                Positioned(
                  top: 16,
                  left: 16,
                  right: 16,
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(24),
                    child: BackdropFilter(
                      filter: ImageFilter.blur(sigmaX: 12, sigmaY: 12),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                        decoration: BoxDecoration(
                          color: Colors.white.withOpacity(0.85),
                          borderRadius: BorderRadius.circular(24),
                          border: Border.all(color: Colors.white, width: 1.5),
                          boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 10, offset: Offset(0, 4))],
                        ),
                        child: Row(
                          children: [
                            Container(
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: gpsActive ? const Color(0xFFE8F5E9) : const Color(0xFFFFEBEE),
                                shape: BoxShape.circle,
                              ),
                              child: Icon(
                                gpsActive ? Icons.radar : Icons.location_disabled,
                                color: gpsActive ? const Color(0xFF00C853) : Colors.red,
                                size: 22,
                              ),
                            ),
                            const SizedBox(width: 16),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    gpsActive ? 'Live Tracking On' : 'Tracking Paused',
                                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17, color: Color(0xFF1E293B), letterSpacing: -0.5),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'Bus: \${busId?.toUpperCase() ?? 'Not assigned'}',
                                    style: const TextStyle(color: Color(0xFF64748B), fontSize: 14, fontWeight: FontWeight.w600),
                                  ),
                                ],
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(colors: [Color(0xFF0F172A), Color(0xFF1E293B)]),
                                borderRadius: BorderRadius.circular(20),
                                boxShadow: [BoxShadow(color: const Color(0xFF0F172A).withOpacity(0.3), blurRadius: 8, offset: const Offset(0, 4))],
                              ),
                              child: Row(
                                children: [
                                  Text(
                                    speedKmh.toStringAsFixed(0),
                                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 18),
                                  ),
                                  const SizedBox(width: 2),
                                  const Text(
                                    'km/h',
                                    style: TextStyle(color: Colors.white70, fontWeight: FontWeight.w600, fontSize: 11),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
                Positioned(
                  bottom: 120, // Give space for the floating bottom nav
                  left: 20,
                  right: 20,
                  child: InkWell(
                    onTap: isBusy ? null : onToggleGps,
                    borderRadius: BorderRadius.circular(24),
                    child: Container(
                      height: 64,
                      decoration: BoxDecoration(
                        gradient: LinearGradient(
                          colors: gpsActive 
                            ? [const Color(0xFFE53935), const Color(0xFFB71C1C)] 
                            : [const Color(0xFF00E676), const Color(0xFF00B0FF)],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(24),
                        boxShadow: [
                          BoxShadow(
                            color: (gpsActive ? Colors.red : Colors.blue).withOpacity(0.5),
                            blurRadius: 16,
                            offset: const Offset(0, 8),
                          )
                        ],
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          if (isBusy)
                            const SizedBox(
                              width: 24,
                              height: 24,
                              child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2.5),
                            )
                          else
                            Icon(gpsActive ? Icons.stop_circle_rounded : Icons.play_circle_fill_rounded, color: Colors.white, size: 30),
                          const SizedBox(width: 14),
                          Text(
                            gpsActive ? 'END TRIP' : 'START TRACKING',
                            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w900, fontSize: 18, letterSpacing: 1.2),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ]`;

content = content.replace(routePageStackRegex, newRoutePageStackChildren);

fs.writeFileSync(filePath, content, 'utf8');
console.log('Driver App UI successfully updated!');
