import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';

class DriverHomeScreen extends StatefulWidget {
  const DriverHomeScreen({Key? key}) : super(key: key);

  @override
  State<DriverHomeScreen> createState() => _DriverHomeScreenState();
}

class _DriverHomeScreenState extends State<DriverHomeScreen> {
  int _selectedIndex = 0;
  bool _isGpsActive = false;
  bool _isBusy = false;
  StreamSubscription<Position>? _positionSubscription;
  String? _busId;
  Position? _lastPosition;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _resolveBusId());
  }

  @override
  void dispose() {
    _positionSubscription?.cancel();
    super.dispose();
  }

  Future<void> _resolveBusId() async {
    final auth = context.read<AuthService>();
    final firebase = context.read<FirebaseService>();
    final driverId = auth.currentUser?.id;
    if (driverId == null || driverId.isEmpty) {
      return;
    }

    final resolved = await firebase.resolveDriverBusId(driverId);
    if (!mounted) {
      return;
    }
    setState(() => _busId = resolved);
  }

  Future<void> _toggleGpsTracking() async {
    if (_isBusy) {
      return;
    }
    setState(() => _isBusy = true);

    if (_isGpsActive) {
      await _positionSubscription?.cancel();
      _positionSubscription = null;
      if (!mounted) {
        return;
      }
      setState(() {
        _isGpsActive = false;
        _isBusy = false;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('GPS tracking stopped.')),
      );
      return;
    }

    final hasPermission = await _ensureLocationPermission();
    if (!hasPermission) {
      if (!mounted) {
        return;
      }
      setState(() => _isBusy = false);
      return;
    }

    if (_busId == null || _busId!.isEmpty) {
      await _resolveBusId();
    }
    if (!mounted) {
      return;
    }
    if (_busId == null || _busId!.isEmpty) {
      setState(() => _isBusy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No bus assigned to this driver yet.')),
      );
      return;
    }

    final firebase = context.read<FirebaseService>();
    final locationSettings = const LocationSettings(
      accuracy: LocationAccuracy.high,
      distanceFilter: 10,
    );

    _positionSubscription = Geolocator.getPositionStream(
      locationSettings: locationSettings,
    ).listen((position) async {
      _lastPosition = position;
      if (mounted) {
        setState(() {});
      }
      await firebase.updateBusLocation(
        busId: _busId!,
        latitude: position.latitude,
        longitude: position.longitude,
        heading: position.heading,
        speed: position.speed * 3.6,
      );
    });

    setState(() {
      _isGpsActive = true;
      _isBusy = false;
    });
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('GPS tracking started for bus ${_busId!}.')),
    );
  }

  Future<bool> _ensureLocationPermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enable location services to continue.')),
      );
      return false;
    }

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }

    if (permission == LocationPermission.denied ||
        permission == LocationPermission.deniedForever) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Location permission denied.')),
      );
      return false;
    }

    return true;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Schoolgate Driver'),
        actions: [
          IconButton(
            icon: Icon(
              _isGpsActive ? Icons.gps_fixed : Icons.gps_off,
              color: _isGpsActive ? Colors.green : Colors.red,
            ),
            onPressed: _toggleGpsTracking,
          ),
          IconButton(
            icon: const Icon(Icons.logout),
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
                      onPressed: () => Navigator.pop(context, true),
                      child: const Text('Logout'),
                    ),
                  ],
                ),
              );

              if (confirmed == true && mounted) {
                await context.read<AuthService>().logout();
              }
            },
          ),
        ],
      ),
      body: _buildPage(_selectedIndex),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _selectedIndex,
        onTap: (index) {
          setState(() => _selectedIndex = index);
        },
        items: const [
          BottomNavigationBarItem(
            icon: Icon(Icons.map),
            label: 'Route',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.people),
            label: 'Students',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.person),
            label: 'Profile',
          ),
        ],
      ),
    );
  }

  Widget _buildPage(int index) {
    switch (index) {
      case 0:
        return DriverRoutePage(
          gpsActive: _isGpsActive,
          busId: _busId,
          lastPosition: _lastPosition,
        );
      case 1:
        return const DriverStudentsPage();
      case 2:
        return const DriverProfilePage();
      default:
        return DriverRoutePage(
          gpsActive: _isGpsActive,
          busId: _busId,
          lastPosition: _lastPosition,
        );
    }
  }
}

class DriverRoutePage extends StatelessWidget {
  final bool gpsActive;
  final String? busId;
  final Position? lastPosition;

  const DriverRoutePage({
    Key? key,
    required this.gpsActive,
    required this.busId,
    required this.lastPosition,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.map, size: 48, color: Colors.blue.shade200),
          const SizedBox(height: 16),
          const Text('Route Map'),
          const SizedBox(height: 8),
          Text(
            gpsActive ? 'GPS Tracking Active' : 'Enable GPS to track route',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: 24),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: gpsActive ? Colors.green.shade50 : Colors.red.shade50,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Column(
              children: [
                Text(
                  gpsActive ? 'Recording Location' : 'Tap GPS icon to start',
                  style: TextStyle(
                    color: gpsActive ? Colors.green : Colors.red,
                  ),
                ),
                const SizedBox(height: 8),
                Text('Bus ID: ${busId ?? 'Not assigned'}'),
                const SizedBox(height: 4),
                Text(
                  lastPosition == null
                      ? 'Location: Waiting for GPS fix'
                      : 'Location: ${lastPosition!.latitude.toStringAsFixed(5)}, '
                          '${lastPosition!.longitude.toStringAsFixed(5)}',
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class DriverStudentsPage extends StatelessWidget {
  const DriverStudentsPage({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.people, size: 48, color: Colors.purple.shade200),
          const SizedBox(height: 16),
          const Text('Today\'s Students'),
          const SizedBox(height: 8),
          Text(
            'Manage pickups and drop-offs',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}

class DriverProfilePage extends StatelessWidget {
  const DriverProfilePage({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final authService = context.read<AuthService>();
    final user = authService.currentUser;

    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const CircleAvatar(
            radius: 48,
            child: Icon(Icons.person, size: 48),
          ),
          const SizedBox(height: 16),
          Text(user?.name ?? 'Driver'),
          const SizedBox(height: 8),
          Text(
            user?.email ?? 'driver@example.com',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}
