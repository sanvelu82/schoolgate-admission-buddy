import 'dart:async';
import 'dart:io';
import 'dart:math' as math;
import 'dart:ui';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart' as latlng;
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../widgets/polyline_decoder.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import 'driver_students_page.dart';

class DriverHomeScreen extends StatefulWidget {
  const DriverHomeScreen({Key? key}) : super(key: key);

  @override
  State<DriverHomeScreen> createState() => _DriverHomeScreenState();
}

class _DriverHomeScreenState extends State<DriverHomeScreen> {
  static const Duration _adaptiveCheckInterval = Duration(seconds: 1);
  static const Duration _continuousWriteInterval = Duration(seconds: 2);
  static const Duration _stalePositionThreshold = Duration(seconds: 4);
  static const Duration _fastMovingWriteInterval = Duration(seconds: 2);
  static const Duration _movingWriteInterval = Duration(seconds: 2);
  static const Duration _idleWriteInterval = Duration(seconds: 4);
  static const Duration _minimumGapBetweenWrites = Duration(seconds: 1);
  static const double _movingSpeedThresholdKmh = 5.0;
  static const double _fastMovingSpeedThresholdKmh = 30.0;
  static const double _distanceChangeThresholdMeters = 8.0;
  static const double _maxReasonableSpeedKmh = 150.0;
  static const double _gpsJumpMinDistanceMeters = 500.0;
  int _selectedIndex = 0;
  bool _isGpsActive = false;
  bool _isBusy = false;
  StreamSubscription<Position>? _positionSubscription;
  Timer? _heartbeatTimer;
  String? _busId;
  Position? _lastPosition;
  DateTime? _lastPositionAt;
  Position? _lastRealtimeSentPosition;
  String? _lastRealtimeError;
  DateTime? _lastRealtimeWriteAt;
  bool _isRealtimeWriteInFlight = false;
  
  StreamSubscription<DocumentSnapshot>? _busSubscription;
  bool _isLocationUploadBlocked = false;

  String _trackingPrefKey(String driverId) => 'driver_tracking_active_$driverId';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _bootstrapTrackingState());
  }

  @override
  void dispose() {
    _positionSubscription?.cancel();
    _heartbeatTimer?.cancel();
    _busSubscription?.cancel();
    super.dispose();
  }

  void _subscribeToBusAdminControl(String busId) {
    _busSubscription?.cancel();
    _busSubscription = FirebaseFirestore.instance.collection('buses').doc(busId).snapshots().listen((snapshot) {
      if (snapshot.exists && mounted) {
        setState(() {
          _isLocationUploadBlocked = snapshot.data()?['stopLocationUpload'] == true;
        });
      }
    });
  }

  Future<void> _resolveBusId() async {
    final auth = context.read<AuthService>();
    final firebase = context.read<FirebaseService>();
    final driverId = auth.currentUser?.id;
    if (driverId == null || driverId.isEmpty) {
      return;
    }

    final prefs = await SharedPreferences.getInstance();
    final cacheKey = 'driver_bus_id_$driverId';

    // 1. Load instantly from cache for offline support
    final cachedBusId = prefs.getString(cacheKey);
    if (cachedBusId != null && cachedBusId.isNotEmpty && mounted) {
      setState(() => _busId = cachedBusId);
      _subscribeToBusAdminControl(cachedBusId);
    }

    // 2. Sync with network
    try {
      final resolved = await firebase.resolveDriverBusId(driverId).timeout(const Duration(seconds: 8));
      if (!mounted) return;

      if (resolved != null && resolved.isNotEmpty) {
        await prefs.setString(cacheKey, resolved);
        if (_busId != resolved) {
          setState(() => _busId = resolved);
          _subscribeToBusAdminControl(resolved);
        }
      }
    } catch (e) {
      print('Offline or timeout resolving bus ID: $e');
    }
  }

  Future<void> _bootstrapTrackingState() async {
    await _resolveBusId();
    await _restoreTrackingIfEnabled();
  }

  Future<void> _setTrackingPreference(bool isEnabled) async {
    final driverId = context.read<AuthService>().currentUser?.id;
    if (driverId == null || driverId.isEmpty) {
      return;
    }
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_trackingPrefKey(driverId), isEnabled);
  }

  Future<bool> _shouldRestoreTracking() async {
    final driverId = context.read<AuthService>().currentUser?.id;
    if (driverId == null || driverId.isEmpty) {
      return false;
    }
    final prefs = await SharedPreferences.getInstance();
    return prefs.getBool(_trackingPrefKey(driverId)) ?? false;
  }

  Future<void> _restoreTrackingIfEnabled() async {
    if (!mounted || _isGpsActive) {
      return;
    }

    final shouldRestore = await _shouldRestoreTracking();
    if (!shouldRestore || !mounted) {
      return;
    }

    await _startGpsTracking(showFeedback: false, persistPreference: false);
  }

  
  Future<void> _notifyAdminTracking(bool started) async {
    try {
      final auth = context.read<AuthService>();
      final driverName = auth.currentUser?.name ?? 'Driver';
      
      await FirebaseFirestore.instance.collection('admin_notifications').add({
        'type': 'tracking_toggled',
        'busId': _busId,
        'driverName': driverName,
        'started': started,
        'timestamp': FieldValue.serverTimestamp(),
      });
    } catch (e) {
      print('Failed to notify admin: $e');
    }
  }

  Future<void> _toggleGpsTracking() async {
    if (_isBusy) {
      return;
    }
    if (_isGpsActive) {
      await _stopGpsTracking(showFeedback: true, persistPreference: true);
      return;
    }

    await _startGpsTracking(showFeedback: true, persistPreference: true);
  }

  Future<void> _stopGpsTracking({
    required bool showFeedback,
    required bool persistPreference,
  }) async {
    await _positionSubscription?.cancel();
    _heartbeatTimer?.cancel();
    _positionSubscription = null;
    if (persistPreference) {
      await _setTrackingPreference(false);
    }
    if (!mounted) {
      return;
    }
    _notifyAdminTracking(false);
    setState(() {
      _isGpsActive = false;
      _isBusy = false;
    });
    if (showFeedback) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('GPS tracking stopped.')),
      );
    }
  }

  Future<void> _startGpsTracking({
    required bool showFeedback,
    required bool persistPreference,
  }) async {
    final role = context.read<AuthService>().currentUser?.role;
    final normalizedRole = role?.trim().toLowerCase();
    if (normalizedRole != null && normalizedRole.isNotEmpty && normalizedRole != 'driver') {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('GPS tracking is allowed only for driver accounts.')),
        );
      }
      return;
    }

    setState(() => _isBusy = true);

    final hasPermission = await _ensureLocationPermission();
    if (!hasPermission) {
      if (!mounted) {
        return;
      }
      setState(() => _isBusy = false);
      return;
    }

    if (_busId == null || _busId!.trim().isEmpty || _busId!.trim().toLowerCase() == 'null') {
      await _resolveBusId();
    }
    if (!mounted) {
      return;
    }
    if (_busId == null || _busId!.trim().isEmpty || _busId!.trim().toLowerCase() == 'null') {
      setState(() => _isBusy = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('No bus assigned to this driver yet.')),
      );
      return;
    }

    final firebase = context.read<FirebaseService>();
    final LocationSettings locationSettings = Platform.isAndroid
        ? AndroidSettings(
            accuracy: LocationAccuracy.bestForNavigation,
            distanceFilter: 5, // Requires 5 meters of physical movement before updating
            intervalDuration: Duration(seconds: 1),
            foregroundNotificationConfig: ForegroundNotificationConfig(
              notificationTitle: 'GPS tracking active',
              notificationText: 'Sharing live bus location for parents',
              enableWakeLock: true,
            ),
          )
        : const LocationSettings(
            accuracy: LocationAccuracy.bestForNavigation,
            distanceFilter: 5,
          );

    // Push one immediate location so tracking starts even before stream updates arrive.
    try {
      final initialPosition = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.bestForNavigation,
      );
      _lastPosition = initialPosition;
      _lastPositionAt = DateTime.now();
      if (mounted) {
        setState(() {});
      }
      await _writeRealtimeLocationSafe(position: initialPosition, firebase: firebase);
    } catch (e) {
      if (mounted) {
        setState(() {
          _lastRealtimeError = 'Unable to get initial location: $e';
        });
      }
    }

    _notifyAdminTracking(true);

    _positionSubscription = Geolocator.getPositionStream(
      locationSettings: locationSettings,
    ).listen((position) async {
      _lastPosition = position;
      _lastPositionAt = DateTime.now();
      if (mounted) {
        setState(() {});
      }
      await _maybeWriteRealtimeLocation(position: position, firebase: firebase);
    }, onError: (Object error) {
      if (!mounted) {
        return;
      }
      setState(() {
        _lastRealtimeError = 'Location stream error: $error';
      });
    });

    // Check frequently, then decide whether to write based on speed and movement.
    _heartbeatTimer?.cancel();
    _heartbeatTimer = Timer.periodic(_adaptiveCheckInterval, (timer) async {
      if (!_isGpsActive) {
        timer.cancel();
        return;
      }

      Position? position = _lastPosition;
      final now = DateTime.now();
      final isPositionStale = _lastPositionAt == null || now.difference(_lastPositionAt!) >= _stalePositionThreshold;

      // If stream gets stale, do an active GPS poll to keep tracking continuous.
      if (position == null || isPositionStale) {
        try {
          final polled = await Geolocator.getCurrentPosition(
            desiredAccuracy: LocationAccuracy.bestForNavigation,
          );
          position = polled;
          _lastPosition = polled;
          _lastPositionAt = DateTime.now();
          if (mounted) {
            setState(() {});
          }
        } catch (e) {
          if (mounted) {
            setState(() {
              _lastRealtimeError = 'GPS poll failed: $e';
            });
          }
        }
      }

      if (position == null) {
        return;
      }

      // Always force a periodic realtime write so parents keep seeing updates.
      final sinceLastWrite = _lastRealtimeWriteAt == null
          ? _continuousWriteInterval
          : DateTime.now().difference(_lastRealtimeWriteAt!);
      if (sinceLastWrite >= _continuousWriteInterval) {
        await _writeRealtimeLocationSafe(position: position, firebase: firebase);
        return;
      }

      await _maybeWriteRealtimeLocation(position: position, firebase: firebase);
    });

    if (persistPreference) {
      await _setTrackingPreference(true);
    }

    setState(() {
      _isGpsActive = true;
      _isBusy = false;
    });
    if (showFeedback) {
      final flutterTts = FlutterTts();
      await flutterTts.speak("Greetings from SVV School. Welcome back. Fasten your seat belt. Have a safe drive. The children are waiting.");
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('GPS tracking started for bus ${_busId!}.')),
      );
    }
  }

  Duration _targetWriteIntervalFor(Position position) {
    final speedMps = position.speed.isFinite && position.speed > 0 ? position.speed : 0.0;
    final speedKmh = speedMps * 3.6;
    if (speedKmh >= _fastMovingSpeedThresholdKmh) {
      return _fastMovingWriteInterval;
    }
    if (speedKmh >= _movingSpeedThresholdKmh) {
      return _movingWriteInterval;
    }
    return _idleWriteInterval;
  }

  bool _hasSignificantMovement(Position position) {
    final previous = _lastRealtimeSentPosition;
    if (previous == null) {
      return true;
    }

    final distance = Geolocator.distanceBetween(
      previous.latitude,
      previous.longitude,
      position.latitude,
      position.longitude,
    );
    return distance >= _distanceChangeThresholdMeters;
  }

  Future<void> _maybeWriteRealtimeLocation({
    required Position position,
    required FirebaseService firebase,
  }) async {
    final now = DateTime.now();
    final targetInterval = _targetWriteIntervalFor(position);
    final sinceLastWrite = _lastRealtimeWriteAt == null
        ? targetInterval
        : now.difference(_lastRealtimeWriteAt!);

    if (sinceLastWrite < _minimumGapBetweenWrites) {
      return;
    }

    final shouldWriteByTime = sinceLastWrite >= targetInterval;
    final shouldWriteByMovement = _hasSignificantMovement(position);
    if (!shouldWriteByTime && !shouldWriteByMovement) {
      return;
    }

    await _writeRealtimeLocationSafe(position: position, firebase: firebase);
  }

  Future<void> _writeRealtimeLocationSafe({
    required Position position,
    required FirebaseService firebase,
  }) async {
    if (_isRealtimeWriteInFlight) {
      return;
    }
    _isRealtimeWriteInFlight = true;
    try {
      await _writeRealtimeLocation(position: position, firebase: firebase);
    } finally {
      _isRealtimeWriteInFlight = false;
    }
  }

  Future<void> _writeRealtimeLocation({
    required Position position,
    required FirebaseService firebase,
  }) async {
    final role = context.read<AuthService>().currentUser?.role;
    final normalizedRole = role?.trim().toLowerCase();
    if (normalizedRole != null && normalizedRole.isNotEmpty && normalizedRole != 'driver') {
      if (mounted) {
        setState(() {
          _lastRealtimeError = 'Realtime write skipped: current role is not driver ($role)';
        });
      }
      return;
    }

    final activeBusId = _busId?.trim();
    if (activeBusId == null || activeBusId.isEmpty || activeBusId.toLowerCase() == 'null') {
      return;
    }

    if (_isLocationUploadBlocked) {
      if (mounted) {
        setState(() {
          _lastRealtimeError = 'Location upload paused by Admin';
        });
      }
      return;
    }

    final previous = _lastRealtimeSentPosition;
    final previousAt = _lastRealtimeWriteAt;
    if (previous != null && previousAt != null) {
      final distanceMeters = Geolocator.distanceBetween(
        previous.latitude,
        previous.longitude,
        position.latitude,
        position.longitude,
      );

      final elapsedSeconds = DateTime.now().difference(previousAt).inMilliseconds / 1000.0;
      if (elapsedSeconds > 0.5) {
        final impliedSpeedKmh = (distanceMeters / elapsedSeconds) * 3.6;
        final looksLikeGpsJump =
            distanceMeters >= _gpsJumpMinDistanceMeters && impliedSpeedKmh > _maxReasonableSpeedKmh;
        if (looksLikeGpsJump) {
          if (mounted) {
            setState(() {
              _lastRealtimeError =
                  'Ignored unstable GPS point (jump ${(distanceMeters / 1000).toStringAsFixed(2)} km)';
            });
          }
          return;
        }
      }
    }

    try {
      await firebase.updateBusLocation(
        busId: activeBusId,
        latitude: position.latitude,
        longitude: position.longitude,
        heading: position.heading,
        speed: position.speed * 3.6,
      );
      debugPrint('Realtime write success: busId=$activeBusId lat=${position.latitude}, lng=${position.longitude}');
      if (mounted) {
        setState(() {
          _lastRealtimeSentPosition = position;
          _lastRealtimeError = null;
          _lastRealtimeWriteAt = DateTime.now();
        });
      }
    } catch (e) {
      debugPrint('Realtime write failed: $e');
      if (mounted) {
        setState(() {
          _lastRealtimeError = e.toString();
        });
      }
    }
  }

  Future<bool> _ensureLocationPermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) {
      if (!mounted) return false;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enable location services to continue.')),
      );
      return false;
    }

    // Check and request foreground location permission
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }

    if (permission == LocationPermission.deniedForever) {
      if (!mounted) return false;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Location permission denied permanently. Enable in app settings.')),
      );
      await Geolocator.openAppSettings();
      return false;
    }

    if (permission == LocationPermission.denied) {
      if (!mounted) return false;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Location permission denied.')),
      );
      return false;
    }

    // For Android, also check background location permission (required for continuous tracking)
    if (Platform.isAndroid) {
      var backgroundPermission = await Geolocator.checkPermission();
      // On Android 11+, we need to ensure background location is requested
      if (backgroundPermission == LocationPermission.whileInUse) {
        // Request background location if only "while in use" is granted
        debugPrint('Requesting background location permission...');
        final bgPermission = await Geolocator.requestPermission();
        debugPrint('Background permission result: $bgPermission');
      }
    }

    return true;
  }

  Widget _buildPremiumHeader(String driverName) {
    return Container(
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
                          Text('DRIVER PORTAL', style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: 1.2)),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              IconButton(
                icon: const Icon(Icons.logout, color: Colors.white),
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
          const SizedBox(height: 24),
          Text('Welcome back, $driverName!', style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w500)),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final driverName = context.read<AuthService>().currentUser?.name ?? 'Driver';

    final List<Widget> pages = [
      _buildRouteContent(driverName),
      _buildStudentsContent(driverName),
      _buildProfileContent(driverName),
    ];

    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      body: SafeArea(
        top: true,
        child: pages[_selectedIndex],
      ),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _selectedIndex,
        onTap: (index) => setState(() => _selectedIndex = index),
        type: BottomNavigationBarType.fixed,
        selectedItemColor: Colors.pink,
        unselectedItemColor: Colors.grey,
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.map_rounded), label: 'Route'),
          BottomNavigationBarItem(icon: Icon(Icons.people_alt_rounded), label: 'Students'),
          BottomNavigationBarItem(icon: Icon(Icons.person_rounded), label: 'Profile'),
        ],
      ),
    );
  }

  Widget _buildRouteContent(String driverName) {
    return Column(
      children: [
        _buildPremiumHeader(driverName),
        Expanded(
          child: DriverRoutePage(
            gpsActive: _isGpsActive,
            isBusy: _isBusy,
            busId: _busId,
            lastPosition: _lastPosition,
            lastRealtimeError: _lastRealtimeError,
            lastRealtimeWriteAt: _lastRealtimeWriteAt,
            onToggleGps: _toggleGpsTracking,
          ),
        ),
      ],
    );
  }

  Widget _buildStudentsContent(String driverName) {
    return Column(
      children: [
        _buildPremiumHeader(driverName),
        Expanded(
          child: DriverStudentsPage(
            busId: _busId,
            lastPosition: _lastPosition,
          ),
        ),
      ],
    );
  }

  Widget _buildProfileContent(String driverName) {
    return Column(
      children: [
        _buildPremiumHeader(driverName),
        Expanded(
          child: DriverProfilePage(
            onLogout: () async {
              // Stop GPS before logging out to prevent ghost tracking uploads.
              if (_isGpsActive) {
                await _stopGpsTracking(showFeedback: false, persistPreference: true);
              }
              if (mounted) {
                await context.read<AuthService>().logout();
              }
            },
          ),
        ),
      ],
    );
  }
}

class DriverRoutePage extends StatelessWidget {
  final bool gpsActive;
  final bool isBusy;
  final String? busId;
  final Position? lastPosition;
  final String? lastRealtimeError;
  final DateTime? lastRealtimeWriteAt;
  final Future<void> Function() onToggleGps;

  const DriverRoutePage({
    Key? key,
    required this.gpsActive,
    required this.isBusy,
    required this.busId,
    required this.lastPosition,
    required this.lastRealtimeError,
    required this.lastRealtimeWriteAt,
    required this.onToggleGps,
  }) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final rawSpeedKmh = (lastPosition?.speed ?? 0) * 3.6;
    final speedKmh = rawSpeedKmh.isFinite ? rawSpeedKmh.clamp(0, 220).toDouble() : 0.0;

    return Padding(
      padding: const EdgeInsets.all(0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Expanded(
            child: Stack(
              children: [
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
                                color: gpsActive ? const Color(0xFFFCE4EC) : const Color(0xFFFFEBEE),
                                shape: BoxShape.circle,
                              ),
                              child: Icon(
                                gpsActive ? Icons.radar : Icons.location_disabled,
                                color: gpsActive ? const Color(0xFFE91E63) : Colors.red,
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
                                    'Bus: ${busId?.toUpperCase() ?? 'Not assigned'}',
                                    style: const TextStyle(color: Color(0xFF64748B), fontSize: 14, fontWeight: FontWeight.w600),
                                  ),
                                  if (lastRealtimeError != null && lastRealtimeError!.isNotEmpty) ...[
                                    const SizedBox(height: 2),
                                    Text(
                                      lastRealtimeError!,
                                      style: const TextStyle(color: Colors.red, fontSize: 12, fontWeight: FontWeight.w500),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                              decoration: BoxDecoration(
                                gradient: const LinearGradient(colors: [Color(0xFFE91E63), Color(0xFFC2185B)]),
                                borderRadius: BorderRadius.circular(20),
                                boxShadow: [BoxShadow(color: const Color(0xFFE91E63).withOpacity(0.3), blurRadius: 8, offset: const Offset(0, 4))],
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
                            : [const Color(0xFFFF416C), const Color(0xFFFF4B2B)],
                          begin: Alignment.topLeft,
                          end: Alignment.bottomRight,
                        ),
                        borderRadius: BorderRadius.circular(24),
                        boxShadow: [
                          BoxShadow(
                            color: (gpsActive ? Colors.red : const Color(0xFFFF416C)).withOpacity(0.5),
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
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _DriverLiveMap extends StatefulWidget {
  final String? busId;
  final Position? lastPosition;

  const _DriverLiveMap({
    required this.busId,
    required this.lastPosition,
  });

  @override
  State<_DriverLiveMap> createState() => _DriverLiveMapState();
}

class _DriverLiveMapState extends State<_DriverLiveMap> {
  final MapController _mapController = MapController();
  final List<StreamSubscription<DocumentSnapshot>> _routeSubscriptions = [];
  
  Map<String, List<Polyline>> _activePolylinesMap = {};
  Map<String, List<Marker>> _activeStopsMap = {};
  
  List<Polyline> _routePolylines = const <Polyline>[];
  List<Marker> _stopMarkers = const <Marker>[];
  
  bool _loadingRoute = true;
  String _routeStatus = 'Loading route...';
  bool _isMapReady = false;
  bool _followDriver = true;

  static const List<Color> _routeColors = [
    Color(0xFF2563EB), // Blue
    Color(0xFF16A34A), // Green
    Color(0xFF9333EA), // Purple
    Color(0xFFE11D48), // Rose/Red
    Color(0xFFD97706), // Amber
  ];

  @override
  void initState() {
    super.initState();
    _startRouteSync();
  }

  @override
  void didUpdateWidget(covariant _DriverLiveMap oldWidget) {
    super.didUpdateWidget(oldWidget);

    if (oldWidget.busId != widget.busId) {
      _cancelSubscriptions();
      _activePolylinesMap.clear();
      _activeStopsMap.clear();
      _routePolylines = const <Polyline>[];
      _stopMarkers = const <Marker>[];
      _loadingRoute = true;
      _routeStatus = 'Loading route...';
      _startRouteSync();
    }

    if (_isMapReady && _followDriver && widget.lastPosition != null) {
      _moveToDriver();
    }
  }

  void _cancelSubscriptions() {
    for (var sub in _routeSubscriptions) {
      sub.cancel();
    }
    _routeSubscriptions.clear();
  }

  void _moveToDriver({double minZoom = 15}) {
    final pos = widget.lastPosition;
    if (!_isMapReady || pos == null) {
      return;
    }

    _mapController.move(
      latlng.LatLng(pos.latitude, pos.longitude),
      math.max(_mapController.camera.zoom, minZoom),
    );
  }

  @override
  void dispose() {
    _cancelSubscriptions();
    super.dispose();
  }

  Future<void> _startRouteSync() async {
    final activeBusId = widget.busId?.trim();
    if (activeBusId == null || activeBusId.isEmpty) {
      if (!mounted) return;
      setState(() {
        _loadingRoute = false;
        _routeStatus = 'No bus assigned.';
      });
      return;
    }

    final firebase = context.read<FirebaseService>();
    final routeIds = await firebase.resolveRouteIdsForBusCachedFirst(activeBusId);
    
    if (!mounted) return;

    if (routeIds.isEmpty) {
      setState(() {
        _loadingRoute = false;
        _routeStatus = 'No route linked to this bus.';
      });
      return;
    }

    for (int i = 0; i < routeIds.length; i++) {
      final routeId = routeIds[i];
      final cachedRouteData = await firebase.getRouteDataCachedFirst(routeId);
      if (cachedRouteData != null && mounted) {
        final encodedPolyline = cachedRouteData['encodedPolyline']?.toString() ?? '';
        final cachedPolylines = _buildStyledPolylines(encodedPolyline, i);
        final cachedStopMarkers = await _loadStopMarkers(
          routeId: routeId,
          routeData: cachedRouteData,
          firebase: firebase,
        );
        if (mounted) {
          _activePolylinesMap[routeId] = cachedPolylines;
          _activeStopsMap[routeId] = cachedStopMarkers;
          _refreshCombinedRouteState();
        }
      }

      final sub = firebase.streamStudentRoute(routeId).listen((snapshot) async {
        final data = snapshot.data() as Map<String, dynamic>?;
        final encodedPolyline = data?['encodedPolyline']?.toString() ?? '';
        final polylines = _buildStyledPolylines(encodedPolyline, i);
        final stopMarkers = await _loadStopMarkers(routeId: routeId, routeData: data, firebase: firebase);

        if (!mounted) return;

        _activePolylinesMap[routeId] = polylines;
        _activeStopsMap[routeId] = stopMarkers;
        _refreshCombinedRouteState();
      }, onError: (_) {
        if (!mounted) return;
        setState(() {
          _routeStatus = 'Failed to sync route $routeId stream.';
        });
      });
      _routeSubscriptions.add(sub);
    }
  }

  void _refreshCombinedRouteState() {
    if (!mounted) return;
    
    final allPolylines = <Polyline>[];
    for (final polylines in _activePolylinesMap.values) {
      allPolylines.addAll(polylines);
    }
    
    final allStops = <Marker>[];
    for (final stops in _activeStopsMap.values) {
      allStops.addAll(stops);
    }
    
    setState(() {
      _routePolylines = allPolylines;
      _stopMarkers = allStops;
      _loadingRoute = false;
      _routeStatus = allPolylines.isEmpty
          ? 'Route connected, but encoded polyline is missing.'
          : 'Route loaded (${allStops.length} stops).';
    });
  }

  Future<List<Marker>> _loadStopMarkers({
    required String routeId,
    required Map<String, dynamic>? routeData,
    required FirebaseService firebase,
  }) async {
    final stopIds = routeData?['stopIds'] as List<dynamic>?;
    if (stopIds == null || stopIds.isEmpty) {
      return const <Marker>[];
    }

    final markers = <Marker>[];
    for (var i = 0; i < stopIds.length; i++) {
      final stopId = stopIds[i].toString();
      try {
        final data = await firebase.getStopCachedFirst(stopId);
        if (data == null) continue;
        
        final lat = _toDouble(data['lat'] ?? data['latitude']);
        final lng = _toDouble(data['lng'] ?? data['longitude'] ?? data['lon']);
        if (lat == null || lng == null) continue;
        
        final name = data['name']?.toString() ?? data['stopName']?.toString() ?? 'Stop ${i + 1}';
        
        markers.add(
          Marker(
            point: latlng.LatLng(lat, lng),
            rotate: true,
            width: 140,
            height: 60,
            alignment: Alignment.topCenter,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                  decoration: BoxDecoration(
                    color: Colors.black87,
                    borderRadius: BorderRadius.circular(8),
                    boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 4, offset: Offset(0, 2))],
                  ),
                  child: Text(
                    name,
                    style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                const SizedBox(height: 4),
                Container(
                  width: 12,
                  height: 12,
                  decoration: BoxDecoration(
                    color: Colors.white,
                    border: Border.all(color: Colors.black87, width: 2),
                    shape: BoxShape.circle,
                  ),
                ),
              ],
            ),
          ),
        );
      } catch (_) {
        // Ignore malformed stop docs.
      }
    }

    return markers;
  }

  double _segmentLengthDegrees(latlng.LatLng a, latlng.LatLng b) {
    final dx = b.longitude - a.longitude;
    final dy = b.latitude - a.latitude;
    return math.sqrt(dx * dx + dy * dy);
  }

  double _degToRad(double deg) {
    return deg * (math.pi / 180.0);
  }

  double _bearingDegrees(latlng.LatLng from, latlng.LatLng to) {
    final lat1 = _degToRad(from.latitude);
    final lat2 = _degToRad(to.latitude);
    final dLon = _degToRad(to.longitude - from.longitude);

    final y = math.sin(dLon) * math.cos(lat2);
    final x = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(dLon);
    final bearing = math.atan2(y, x) * (180 / math.pi);

    return (bearing + 360) % 360;
  }

  double _turnAngleDegrees(double fromBearing, double toBearing) {
    final diff = (toBearing - fromBearing + 540) % 360 - 180;
    return diff.abs();
  }

  List<List<latlng.LatLng>> _buildTurnHighlightSegments(List<latlng.LatLng> points) {
    if (points.length < 3) return const <List<latlng.LatLng>>[];
    final segments = <List<latlng.LatLng>>[];
    for (var i = 1; i < points.length - 1; i++) {
      final prev = points[i - 1];
      final curr = points[i];
      final next = points[i + 1];
      if (_segmentLengthDegrees(prev, curr) < 0.00005 || _segmentLengthDegrees(curr, next) < 0.00005) continue;
      final inBearing = _bearingDegrees(prev, curr);
      final outBearing = _bearingDegrees(curr, next);
      final turnAngle = _turnAngleDegrees(inBearing, outBearing);
      if (turnAngle >= 22) segments.add([curr, next]);
    }
    return segments;
  }

  List<Marker> _buildTurnPointMarkers(List<latlng.LatLng> points) {
    if (points.length < 3) return const <Marker>[];
    final markers = <Marker>[];
    for (var i = 1; i < points.length - 1; i++) {
      final prev = points[i - 1];
      final curr = points[i];
      final next = points[i + 1];
      if (_segmentLengthDegrees(prev, curr) < 0.00005 || _segmentLengthDegrees(curr, next) < 0.00005) continue;
      final inBearing = _bearingDegrees(prev, curr);
      final outBearing = _bearingDegrees(curr, next);
      final turnAngle = _turnAngleDegrees(inBearing, outBearing);
      if (turnAngle < 22) continue;
      markers.add(
        Marker(
          point: curr,
          width: 12,
          height: 12,
          child: IgnorePointer(
            child: Container(
              decoration: BoxDecoration(
                color: const Color(0xFFF59E0B),
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white, width: 2),
              ),
            ),
          ),
        ),
      );
    }
    return markers;
  }

  List<Polyline> _buildStyledPolylines(String encodedPolyline, [int colorIndex = 0]) {
    if (encodedPolyline.isEmpty) {
      return const <Polyline>[];
    }

    final points = decodePolyline(encodedPolyline);
    if (points.isEmpty) {
      return const <Polyline>[];
    }

    final baseColor = _routeColors[colorIndex % _routeColors.length];
    final glowColor = baseColor.withValues(alpha: 0.6);
    final turnSegments = _buildTurnHighlightSegments(points);

    return [
      Polyline(points: points, color: Colors.white, strokeWidth: 13, borderStrokeWidth: 0),
      Polyline(points: points, color: baseColor, strokeWidth: 9, borderStrokeWidth: 0),
      Polyline(points: points, color: glowColor, strokeWidth: 5, borderStrokeWidth: 0),
      ...turnSegments.map(
        (segment) => Polyline(
          points: segment,
          color: const Color(0xEBF59E0B),
          strokeWidth: 11,
          borderStrokeWidth: 0,
        ),
      ),
    ];
  }

  double? _toDouble(dynamic value) {
    if (value == null) {
      return null;
    }
    if (value is num) {
      return value.toDouble();
    }
    return double.tryParse(value.toString());
  }

  @override
  Widget build(BuildContext context) {
    final fallbackCenter = const latlng.LatLng(13.0827, 80.2707);
    final driverPosition = widget.lastPosition;
    final center = driverPosition == null
        ? fallbackCenter
        : latlng.LatLng(driverPosition.latitude, driverPosition.longitude);
    final headingDeg = (driverPosition?.heading ?? 0).isFinite ? (driverPosition?.heading ?? 0) : 0;

    final routeTurnMarkers = <Marker>[];
    for (final poly in _routePolylines) {
      if (poly.strokeWidth == 13) {
        routeTurnMarkers.addAll(_buildTurnPointMarkers(poly.points));
      }
    }

    final markers = <Marker>[
      ...routeTurnMarkers,
      if (driverPosition != null)
        Marker(
          point: latlng.LatLng(driverPosition.latitude, driverPosition.longitude),
          rotate: true,
          width: 66,
          height: 66,
          child: Stack(
            alignment: Alignment.center,
            children: [
              Container(
                width: 52,
                height: 52,
                decoration: const BoxDecoration(
                  color: Color(0xAAFFFFFF),
                  shape: BoxShape.circle,
                ),
              ),
              Transform.rotate(
                angle: headingDeg * (math.pi / 180),
                child: Container(
                  width: 42,
                  height: 42,
                  decoration: const BoxDecoration(
                    color: Colors.white,
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(
                        color: Color(0x33000000),
                        blurRadius: 8,
                        offset: Offset(0, 2),
                      ),
                    ],
                  ),
                  child: const Icon(
                    Icons.navigation,
                    color: Color(0xFF2563EB),
                    size: 28,
                  ),
                ),
              ),
            ],
          ),
        ),
      ..._stopMarkers,
    ];

    return ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: Stack(
        children: [
          FlutterMap(
            mapController: _mapController,
            options: MapOptions(
              initialCenter: center,
              initialZoom: 15,
              onPositionChanged: (position, hasGesture) {
                if (hasGesture && _followDriver && mounted) {
                  setState(() => _followDriver = false);
                }
              },
              onMapReady: () {
                _isMapReady = true;
                _moveToDriver();
              },
            ),
            children: [
              TileLayer(
                urlTemplate: 'https://a.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
                retinaMode: true,
                userAgentPackageName: 'com.schoolgate.app',
              ),
              PolylineLayer(polylines: _routePolylines),
              MarkerLayer(markers: markers),
            ],
          ),
          Positioned(
            left: 10,
            right: 10,
            bottom: 10,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: Colors.white.withOpacity(0.92),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Row(
                children: [
                  if (_loadingRoute)
                    const SizedBox(
                      width: 16,
                      height: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  else
                    const Icon(Icons.alt_route, size: 16, color: Color(0xFF2563EB)),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      _routeStatus,
                      style: const TextStyle(fontSize: 12),
                    ),
                  ),
                ],
              ),
            ),
          ),
          Positioned(
            right: 12,
            bottom: 72,
            child: Material(
              color: Colors.white,
              elevation: 3,
              shape: const CircleBorder(),
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: () {
                  setState(() => _followDriver = true);
                  _moveToDriver(minZoom: 16);
                },
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Icon(
                    Icons.my_location,
                    color: _followDriver ? const Color(0xFF2563EB) : Colors.black87,
                    size: 22,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}


class DriverProfilePage extends StatelessWidget {
  final Future<void> Function()? onLogout;
  const DriverProfilePage({Key? key, this.onLogout}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    final authService = context.read<AuthService>();
    final user = authService.currentUser;
    final name = user?.name ?? 'Driver';
    final email = user?.email ?? '';

    return SingleChildScrollView(
      physics: const BouncingScrollPhysics(),
      padding: const EdgeInsets.all(20),
      child: Column(
        children: [
          const SizedBox(height: 10),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.symmetric(vertical: 30),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(20),
              boxShadow: [
                BoxShadow(
                  color: Colors.grey.withOpacity(0.1),
                  spreadRadius: 2,
                  blurRadius: 10,
                  offset: const Offset(0, 3),
                ),
              ],
            ),
            child: Column(
              children: [
                CircleAvatar(
                  radius: 45,
                  backgroundColor: const Color(0xFFFCE4EC),
                  child: Text(
                    name.isNotEmpty ? name[0].toUpperCase() : 'D',
                    style: const TextStyle(fontSize: 36, fontWeight: FontWeight.bold, color: Color(0xFFE91E63)),
                  ),
                ),
                const SizedBox(height: 14),
                Text(name, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Color(0xFF1E293B))),
                if (email.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(email, style: const TextStyle(color: Color(0xFF64748B), fontSize: 14)),
                ],
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  decoration: BoxDecoration(
                    color: const Color(0xFFFCE4EC),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: const Text('Bus Driver', style: TextStyle(color: Color(0xFFE91E63), fontSize: 13, fontWeight: FontWeight.w700)),
                ),
              ],
            ),
          ),
          const SizedBox(height: 20),
          _buildInfoTile(Icons.person_rounded, 'Full Name', name),
          if (email.isNotEmpty) _buildInfoTile(Icons.email_rounded, 'Email', email),
          _buildInfoTile(Icons.badge_rounded, 'Role', 'Bus Driver'),
          const SizedBox(height: 24),
          ElevatedButton.icon(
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
              // onLogout stops GPS first (if active), then calls AuthService.logout().
              if (onLogout != null) {
                await onLogout!();
              } else {
                await context.read<AuthService>().logout();
              }
            },
          ),
          const SizedBox(height: 40),
        ],
      ),
    );
  }

  Widget _buildInfoTile(IconData icon, String label, String value) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(16),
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
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: const Color(0xFFFCE4EC),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(icon, color: const Color(0xFFE91E63), size: 22),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: const TextStyle(color: Color(0xFF64748B), fontSize: 12, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(value, style: const TextStyle(color: Color(0xFF1E293B), fontSize: 16, fontWeight: FontWeight.w700)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
