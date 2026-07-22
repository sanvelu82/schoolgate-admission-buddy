import '../widgets/polyline_decoder.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'parent_home_screen.dart';
import 'package:firebase_database/firebase_database.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:intl/intl.dart';
import 'package:latlong2/latlong.dart' as latlng;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';

class BusTrackingScreen extends StatefulWidget {
  final String? targetStudentId;
  final String? targetBusId;
  const BusTrackingScreen({Key? key, this.targetStudentId, this.targetBusId}) : super(key: key);

  @override
  State<BusTrackingScreen> createState() => _BusTrackingScreenState();
}

class _BusTrackingScreenState extends State<BusTrackingScreen> {
  final TextEditingController _busIdController = TextEditingController();
  String? _activeBusId;
  String? _resolvedBusNumber; // Human-readable bus number (e.g. "Bus 12")
  String? _resolvedDriverName;
  String? _resolvedDriverPhone;
  String? _targetStopId;
  bool _loadingBusId = false;
  bool _showManualBusPicker = false;
  StreamSubscription<DocumentSnapshot>? _studentOrParentSub;

  @override
  void initState() {
    super.initState();
    if (widget.targetBusId != null && widget.targetBusId!.isNotEmpty) {
      _activeBusId = widget.targetBusId;
      _loadingBusId = false;
      _showManualBusPicker = false;
    } else {
      WidgetsBinding.instance.addPostFrameCallback((_) => _loadDefaultBusId());
    }
    
    // Listen for instant stop updates from the portal
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final authService = context.read<AuthService>();
      final firebaseService = context.read<FirebaseService>();
      final parentId = authService.currentUser?.id;
      
      if (widget.targetStudentId != null && widget.targetStudentId!.isNotEmpty) {
        _studentOrParentSub = firebaseService.students.doc(widget.targetStudentId).snapshots().listen((snap) {
          if (snap.exists && mounted) {
            final data = snap.data() as Map<String, dynamic>;
            final newStop = data['stopId']?.toString() ?? data['assignedStopId']?.toString();
            if (newStop != null && newStop != _targetStopId) {
              setState(() => _targetStopId = newStop);
            }
          }
        });
      } else if (parentId != null && parentId.isNotEmpty) {
        final role = authService.currentUser?.role;
        if (role == 'teacher' || role == 'staff') {
          _studentOrParentSub = firebaseService.staff.doc(parentId).snapshots().listen((snap) {
            if (snap.exists && mounted) {
              final data = snap.data() as Map<String, dynamic>;
              final newStop = data['stopId']?.toString() ?? data['assignedStopId']?.toString();
              if (newStop != null && newStop != _targetStopId) {
                setState(() => _targetStopId = newStop);
              }
            }
          });
        } else {
          _studentOrParentSub = firebaseService.parents.doc(parentId).snapshots().listen((snap) {
            if (snap.exists && mounted) {
              final data = snap.data() as Map<String, dynamic>;
              final newStop = data['stopId']?.toString() ?? data['assignedStopId']?.toString();
              if (newStop != null && newStop != _targetStopId) {
                setState(() => _targetStopId = newStop);
              }
            }
          });
        }
      }
    });
  }

  @override
  void dispose() {
    _studentOrParentSub?.cancel();
    _busIdController.dispose();
    super.dispose();
  }

  Future<void> _loadDefaultBusId() async {
    if (!mounted) return;

    final authService = context.read<AuthService>();
    final parentId = authService.currentUser?.id;
    if (parentId == null || parentId.isEmpty) return;

    final studentPrefix = widget.targetStudentId != null ? '${widget.targetStudentId}_' : '';
    final cacheKey = 'parent_bus_id_$studentPrefix$parentId';
    final cacheNumKey = 'parent_bus_number_$studentPrefix$parentId';
    final cacheDriverNameKey = 'parent_driver_name_$studentPrefix$parentId';
    final cacheDriverPhoneKey = 'parent_driver_phone_$studentPrefix$parentId';

    // ── STEP 1: Load from local cache INSTANTLY (no network) ──────────────
    try {
      final prefs = await SharedPreferences.getInstance();
      final cachedBusId = prefs.getString(cacheKey);
      final cachedBusNumber = prefs.getString(cacheNumKey);
      final cachedDriverName = prefs.getString(cacheDriverNameKey);
      final cachedDriverPhone = prefs.getString(cacheDriverPhoneKey);
      if (cachedBusId != null && cachedBusId.isNotEmpty && mounted) {
        setState(() {
          _activeBusId = cachedBusId;
          _resolvedBusNumber = cachedBusNumber ?? cachedBusId;
          _resolvedDriverName = cachedDriverName;
          _resolvedDriverPhone = cachedDriverPhone;
          _loadingBusId = false;
          _showManualBusPicker = false;
        });
        // Refresh in background without blocking UI
        _refreshBusIdFromFirebase(parentId, prefs, cacheKey, cacheNumKey, cacheDriverNameKey, cacheDriverPhoneKey);
        return;
      }
    } catch (_) {}

    // ── STEP 2: First-ever launch — fetch from Firebase (shows spinner) ───
    setState(() => _loadingBusId = true);
    final result = await _fetchBusIdFromFirebase(parentId);
    if (!mounted) return;

    if (result != null) {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(cacheKey, result.$1);
      await prefs.setString(cacheNumKey, result.$2);
      await prefs.setString(cacheDriverNameKey, result.$3);
      await prefs.setString(cacheDriverPhoneKey, result.$4);
      setState(() {
        _activeBusId = result.$1;
        _resolvedBusNumber = result.$2;
        _resolvedDriverName = result.$3;
        _resolvedDriverPhone = result.$4;
        _loadingBusId = false;
        _showManualBusPicker = false;
      });
    } else {
      setState(() {
        _loadingBusId = false;
        _showManualBusPicker = true;
      });
    }
  }

  /// Silent background refresh — updates cache without blocking the UI
  Future<void> _refreshBusIdFromFirebase(
    String parentId,
    SharedPreferences prefs,
    String cacheKey,
    String cacheNumKey,
    String cacheDriverNameKey,
    String cacheDriverPhoneKey,
  ) async {
    try {
      final result = await _fetchBusIdFromFirebase(parentId);
      if (result == null || !mounted) return;
      await prefs.setString(cacheKey, result.$1);
      await prefs.setString(cacheNumKey, result.$2);
      await prefs.setString(cacheDriverNameKey, result.$3);
      await prefs.setString(cacheDriverPhoneKey, result.$4);
      // Only call setState if bus actually changed
      if (_activeBusId != result.$1 || _resolvedDriverName != result.$3) {
        setState(() {
          _activeBusId = result.$1;
          _resolvedBusNumber = result.$2;
          _resolvedDriverName = result.$3;
          _resolvedDriverPhone = result.$4;
        });
      }
    } catch (_) {}
  }

  /// Returns (busId, busNumber, driverName, driverPhone) or null if not found
  Future<(String, String, String, String)?> _fetchBusIdFromFirebase(String parentId) async {
    try {
      final firebaseService = context.read<FirebaseService>();
      // Run bus resolution + realtime key lookup in parallel
      final resolvedBusId = await firebaseService.resolveParentBusId(parentId, targetStudentId: widget.targetStudentId);
      
      if (widget.targetStudentId != null) {
        final studentDoc = await firebaseService.students.doc(widget.targetStudentId).get();
        if (studentDoc.exists) {
           final sData = studentDoc.data() as Map<String, dynamic>;
           _targetStopId = sData['stopId']?.toString() ?? sData['assignedStopId']?.toString();
        }
      } else {
        final parentDataDoc = await firebaseService.parents.doc(parentId).get();
        if (parentDataDoc.exists) {
           final parentData = parentDataDoc.data() as Map<String, dynamic>;
           _targetStopId = parentData['stopId']?.toString() ?? parentData['assignedStopId']?.toString();
        } else {
           // If not a parent, check if they are staff/teacher and have an assigned stop
           final staffDataDoc = await firebaseService.staff.doc(parentId).get();
           if (staffDataDoc.exists) {
             final staffData = staffDataDoc.data() as Map<String, dynamic>;
             _targetStopId = staffData['stopId']?.toString() ?? staffData['assignedStopId']?.toString();
           }
        }
      }

      if (resolvedBusId == null || resolvedBusId.isEmpty) return null;

      final results = await Future.wait([
        firebaseService.resolveLiveBusStreamKey(resolvedBusId),
        firebaseService.buses.doc(resolvedBusId).get(),
      ]);

      final realtimeBusId = results[0] as String?;
      final busDoc = results[1] as dynamic;
      final busData = busDoc?.data() as Map<String, dynamic>?;

      final activeBusId = (realtimeBusId != null && realtimeBusId.isNotEmpty)
          ? realtimeBusId
          : resolvedBusId;

      final busNumber = busData?['busNumber']?.toString() ??
          busData?['number']?.toString() ??
          busData?['vehicleNumber']?.toString() ??
          activeBusId;

      String driverName = 'Unknown Driver';
      String driverPhone = '';
      try {
        // The bus doc has a 'driver' field containing the driver's phone number
        final driverPhoneFromBus = busData?['driver']?.toString() ?? busData?['driverId']?.toString() ?? '';
        print('DEBUG DRIVER: driverPhoneFromBus=$driverPhoneFromBus, busId=$activeBusId');

        // Strategy 1: Search staff by busId
        final driverQuery = await firebaseService.staff
            .where('role', isEqualTo: 'driver')
            .where('busId', isEqualTo: activeBusId)
            .limit(1)
            .get();
        if (driverQuery.docs.isNotEmpty) {
          final d = driverQuery.docs.first.data() as Map<String, dynamic>;
          driverName = d['name']?.toString() ?? d['displayName']?.toString() ?? 'Driver';
          driverPhone = d['phone']?.toString() ?? d['mobile']?.toString() ?? '';
          print('DEBUG DRIVER: Found by staff.busId: $driverName');
        }

        // Strategy 2: Search staff by phone number (the 'driver' field is a phone number)
        if (driverName == 'Unknown Driver' && driverPhoneFromBus.isNotEmpty) {
          driverPhone = driverPhoneFromBus;
          // Try exact match
          var staffByPhone = await firebaseService.staff.where('phone', isEqualTo: driverPhoneFromBus).limit(1).get();
          if (staffByPhone.docs.isEmpty) {
            staffByPhone = await firebaseService.staff.where('mobile', isEqualTo: driverPhoneFromBus).limit(1).get();
          }
          if (staffByPhone.docs.isEmpty) {
            staffByPhone = await firebaseService.staff.where('phoneNumber', isEqualTo: driverPhoneFromBus).limit(1).get();
          }
          if (staffByPhone.docs.isNotEmpty) {
            final d = staffByPhone.docs.first.data() as Map<String, dynamic>;
            driverName = d['name']?.toString() ?? d['displayName']?.toString() ?? 'Driver';
            print('DEBUG DRIVER: Found by staff.phone: $driverName');
          }
        }

        // Strategy 3: Search drivers collection by phone
        if (driverName == 'Unknown Driver' && driverPhoneFromBus.isNotEmpty) {
          var driversByPhone = await firebaseService.drivers.where('phone', isEqualTo: driverPhoneFromBus).limit(1).get();
          if (driversByPhone.docs.isEmpty) {
            driversByPhone = await firebaseService.drivers.where('mobile', isEqualTo: driverPhoneFromBus).limit(1).get();
          }
          // Also try doc ID lookup
          if (driversByPhone.docs.isEmpty) {
            final dDoc = await firebaseService.drivers.doc(driverPhoneFromBus).get();
            if (dDoc.exists) {
              final d = dDoc.data() as Map<String, dynamic>;
              driverName = d['name']?.toString() ?? d['displayName']?.toString() ?? 'Driver';
              print('DEBUG DRIVER: Found by drivers.doc($driverPhoneFromBus): $driverName');
            }
          } else {
            final d = driversByPhone.docs.first.data() as Map<String, dynamic>;
            driverName = d['name']?.toString() ?? d['displayName']?.toString() ?? 'Driver';
            print('DEBUG DRIVER: Found by drivers.phone: $driverName');
          }
        }

        // Strategy 4: Scan ALL staff docs and match phone by last 10 digits
        if (driverName == 'Unknown Driver' && driverPhoneFromBus.length >= 10) {
          final last10 = driverPhoneFromBus.substring(driverPhoneFromBus.length - 10);
          final allStaff = await firebaseService.staff.get();
          for (final doc in allStaff.docs) {
            final d = doc.data() as Map<String, dynamic>;
            final phone = d['phone']?.toString() ?? d['mobile']?.toString() ?? '';
            if (phone.isNotEmpty && phone.length >= 10 && phone.substring(phone.length - 10) == last10) {
              driverName = d['name']?.toString() ?? d['displayName']?.toString() ?? 'Driver';
              print('DEBUG DRIVER: Found by last10 match in staff: $driverName');
              break;
            }
          }
        }

        // Strategy 5: Use driverName directly from bus doc if available
        if (driverName == 'Unknown Driver') {
          driverName = busData?['driverName']?.toString() ?? 'Unknown Driver';
          if (driverPhone.isEmpty) driverPhone = busData?['driverPhone']?.toString() ?? driverPhoneFromBus;
        }

        print('DEBUG DRIVER: Final result: name=$driverName, phone=$driverPhone');
      } catch (e) {
        print('DEBUG DRIVER ERROR: $e');
      }

      return (activeBusId, busNumber, driverName, driverPhone);
    } catch (_) {
      return null;
    }
  }

  Future<void> _trackSelectedBus() async {
    final value = _busIdController.text.trim();
    if (value.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a Bus ID to start tracking.')),
      );
      return;
    }

    setState(() => _loadingBusId = true);
    final firebaseService = context.read<FirebaseService>();
    print('DEBUG: _trackSelectedBus input value=$value');
    
    final normalizedBusId = await firebaseService.resolveLiveBusStreamKey(value);
    print('DEBUG: _trackSelectedBus normalized result=$normalizedBusId');
    
    if (!mounted) {
      return;
    }

    if (normalizedBusId == null) {
      setState(() => _loadingBusId = false);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Bus not found. Check Bus ID/Number and try again.')),
      );
      return;
    }

    _busIdController.text = normalizedBusId;
    setState(() {
      _activeBusId = normalizedBusId;
      _loadingBusId = false;
      _showManualBusPicker = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: _activeBusId == null
        ? Center(
            child: _loadingBusId 
              ? const CircularProgressIndicator() 
              : Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Text('Could not auto-assign parent bus.', style: TextStyle(fontWeight: FontWeight.bold)),
                      const SizedBox(height: 10),
                      TextField(
                        controller: _busIdController,
                        decoration: const InputDecoration(labelText: 'Manual Bus ID', border: OutlineInputBorder()),
                      ),
                      const SizedBox(height: 10),
                      ElevatedButton(onPressed: _trackSelectedBus, child: const Text('Track Bus')),
                    ],
                  ),
                ),
          )
        : _LiveBusMap(
            busId: _activeBusId!,
            busNumber: _resolvedBusNumber,
            driverName: _resolvedDriverName,
            driverPhone: _resolvedDriverPhone,
            parentId: context.read<AuthService>().currentUser?.id,
            targetStopId: _targetStopId,
          ),
    );
  }
}

class _LiveBusMap extends StatefulWidget {
  final String busId;
  final String? busNumber; // Human-readable display number (e.g. "Bus 12")
  final String? driverName;
  final String? driverPhone;
  final String? parentId;
  final String? targetStopId;

  const _LiveBusMap({
    required this.busId,
    this.busNumber,
    this.driverName,
    this.driverPhone,
    required this.parentId,
    this.targetStopId,
  });

  @override
  State<_LiveBusMap> createState() => _LiveBusMapState();
}

class _LiveBusMapState extends State<_LiveBusMap> {
  static final Map<String, _RoutePolylineCacheEntry> _routePolylineCache = {};
  static const Duration _motionTick = Duration(milliseconds: 16);
  static const double _stopAlertDistanceKm = 0.12;
  static const bool _trackingDebug = false;
  List<StreamSubscription<DocumentSnapshot>> _routeSubscriptions = [];
  Map<String, List<Polyline>> _activePolylinesMap = {};
  Map<String, List<_RouteStopView>> _activeStopsMap = {};
  Map<String, String> _activeRouteSignatures = {};
  MapController? _mapController;
  bool _isMapReady = false;
  Future<Map<String, dynamic>>? _trackingContextFuture;
  double _mapRotation = 0; // Track map rotation in state
  Map<String, dynamic>? _cachedBusLocationData;
  latlng.LatLng? _lastBusLocation;
  latlng.LatLng? _displayBusLocation;
  latlng.LatLng? _targetBusLocation;
  String? _lastIngestedPacketKey;
  DateTime? _lastIngestedPacketAt;
  DateTime? _lastRawBusUpdateAt;
  double _velocityLatPerSec = 0;
  double _velocityLngPerSec = 0;
  double _lastKnownSpeedKmh = 0;
  double _derivedHeading = 0;
  bool _isFollowMode = true;
  Timer? _recenterTimer;
  Timer? _busMarkerAnimationTimer;
  List<Polyline> _routePolylines = const <Polyline>[];
  List<_RouteStopView> _routeStops = const <_RouteStopView>[];
  bool _routePolylinesLoading = true;
  String? _activeRouteSignature;
  String _routeStatus = 'Loading route...';
  _RouteStopView? _selectedStop;
  double? _lastAlignedRouteProgressKm;
  latlng.LatLng? _lastAlignedRoutePoint;
  String? _streamBusId;
  bool _isResolvingStreamFallback = false;
  
  // Strict deduplication: track location fingerprint to prevent double-move
  String? _lastProcessedLocationFingerprint;
  int _packetIngestCount = 0; // Debug counter
  double _reverseHoldKm = 0;
  DateTime? _reverseHoldSince;
  int _progressDirection = 0; // 1 = forward, -1 = reverse, 0 = unknown
  double _progressDirectionScore = 0;
  Set<String> get _alertStopIds {
    if (widget.targetStopId != null && widget.targetStopId!.isNotEmpty) {
      return {widget.targetStopId!};
    }
    // If no target stop is set, ONLY teachers should receive alerts for all stops.
    // Parents without an assigned stop, and Transport Admins, get NO alerts.
    final role = context.read<AuthService>().currentUser?.role;
    if (role == 'teacher') {
      return _routeStops.map((s) => s.stopId).toSet();
    }
    return {};
  }
  final Set<String> _alertedStopIds = <String>{};
  final Map<String, double> _stopProgressKmCache = <String, double>{};
  double? _lastAlertCheckProgressKm;

  @override
  void initState() {
    super.initState();
    _streamBusId = widget.busId;
    _trackingContextFuture = _createTrackingContextFuture();
    // Run cache load in parallel — route sync starts after cache is primed
    Future.wait([
      _loadCachedBusLocation(),
    ]).then((_) {
      if (mounted) _initRoutePolylineSync();
    });
  }

  @override
  void didUpdateWidget(covariant _LiveBusMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.targetStopId != widget.targetStopId) {
      if (oldWidget.targetStopId != null) {
        _alertedStopIds.remove(oldWidget.targetStopId);
      }
    }
    if (oldWidget.busId != widget.busId || oldWidget.parentId != widget.parentId) {
      for (final sub in _routeSubscriptions) {
        sub.cancel();
      }
      _routeSubscriptions.clear();
      _routePolylines = const <Polyline>[];
      _routeStops = const <_RouteStopView>[];
      _activePolylinesMap.clear();
      _activeStopsMap.clear();
      _activeRouteSignatures.clear();
      _routePolylinesLoading = true;
      _activeRouteSignature = null;
      _isMapReady = false;
      _cachedBusLocationData = null;
      _lastBusLocation = null;
      _targetBusLocation = null;
      _lastIngestedPacketKey = null;
      _lastIngestedPacketAt = null;
      _lastProcessedLocationFingerprint = null; // Reset strict dedup on bus change
      _packetIngestCount = 0;
      _streamBusId = widget.busId;
      _isResolvingStreamFallback = false;
      _reverseHoldKm = 0;
      _reverseHoldSince = null;
      _progressDirection = 0;
      _progressDirectionScore = 0;
      _alertedStopIds.clear();
      _stopProgressKmCache.clear();
      _lastAlertCheckProgressKm = null;
      if (_trackingDebug) {
        print('WIDGET UPDATE: Bus changed, resetting all state');
      }
      _lastAlignedRouteProgressKm = null;
      _lastAlignedRoutePoint = null;
      _trackingContextFuture = _createTrackingContextFuture();
      _loadCachedBusLocation();
      _syncAlertSelectionsWithRouteStops();
      _initRoutePolylineSync();
    }
  }

  Future<void> _tryResolveStreamBusKeyFallback(FirebaseService firebaseService) async {
    if (_isResolvingStreamFallback) {
      return;
    }
    _isResolvingStreamFallback = true;
    try {
      final fallback = await firebaseService.resolveLiveBusStreamKey(_streamBusId ?? widget.busId);
      if (!mounted || fallback == null || fallback.isEmpty) {
        return;
      }
      if (fallback != (_streamBusId ?? widget.busId)) {
        setState(() {
          _streamBusId = fallback;
        });
      }
    } finally {
      _isResolvingStreamFallback = false;
    }
  }

  Future<Map<String, dynamic>> _createTrackingContextFuture() {
    final firebaseService = context.read<FirebaseService>();
    if (widget.parentId == null) {
      return Future.value(<String, dynamic>{});
    }
    return firebaseService.getParentTrackingContext(
      parentId: widget.parentId!,
      busId: widget.busId,
    );
  }

  Future<void> _loadCachedBusLocation() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString('bus_location_cache_${widget.busId}');
      if (raw == null || raw.isEmpty) {
        return;
      }
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic> && mounted) {
        setState(() => _cachedBusLocationData = decoded);
      }
    } catch (_) {
      // Ignore malformed cache and continue with live data.
    }
  }

  Future<void> _saveCachedBusLocation(Map<String, dynamic> data) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString('bus_location_cache_${widget.busId}', jsonEncode(data));
    } catch (_) {
      // Ignore write failures to avoid blocking map rendering.
    }
  }

  Future<void> _loadCachedRoute(String routeId, int routeIndex) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString('route_cache_$routeId');
      if (raw == null || raw.isEmpty) {
        return;
      }

      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) {
        return;
      }

      final encodedPolyline = decoded['encodedPolyline']?.toString() ?? '';
      final signature = decoded['signature']?.toString();
      final stopsRaw = decoded['stops'];
      final parsedStops = <_RouteStopView>[];

      if (stopsRaw is List) {
        for (final item in stopsRaw) {
          if (item is! Map) {
            continue;
          }
          final map = Map<String, dynamic>.from(item as Map);
          final lat = _toDouble(map['latitude']);
          final lng = _toDouble(map['longitude']);
          if (lat == null || lng == null) {
            continue;
          }
          parsedStops.add(
            _RouteStopView(
              stopId: map['stopId']?.toString() ?? 'stop_${(map['index'] as num?)?.toInt() ?? parsedStops.length}',
              index: (map['index'] as num?)?.toInt() ?? parsedStops.length,
              name: map['name']?.toString() ?? 'Stop',
              time: map['time']?.toString(),
              location: latlng.LatLng(lat, lng),
            ),
          );
        }
      }

      final polylines = _buildStyledPolylines(encodedPolyline, routeIndex);
      if (!mounted) {
        return;
      }
      
      _activePolylinesMap[routeId] = polylines;
      _activeStopsMap[routeId] = parsedStops;
      _activeRouteSignatures[routeId] = signature ?? '';
      
    } catch (_) {
      // Ignore malformed cache.
    }
  }

  Future<void> _saveCachedRoute({
    required String routeId,
    required String signature,
    required String encodedPolyline,
    required List<_RouteStopView> stops,
  }) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final payload = <String, dynamic>{
        'signature': signature,
        'encodedPolyline': encodedPolyline,
        'savedAt': DateTime.now().toIso8601String(),
        'stops': stops
            .map(
              (s) => <String, dynamic>{
                'index': s.index,
                'stopId': s.stopId,
                'name': s.name,
                'time': s.time,
                'latitude': s.location.latitude,
                'longitude': s.location.longitude,
              },
            )
            .toList(),
      };
      await prefs.setString('route_cache_$routeId', jsonEncode(payload));
    } catch (_) {
      // Ignore write failures.
    }
  }

  /// All route stops are automatically alert stops — no selection needed.
  void _syncAlertSelectionsWithRouteStops() {
    // Remove alerted stop IDs that are no longer in the route
    _alertedStopIds.removeWhere((id) => !_routeStops.any((s) => s.stopId == id));
    _stopProgressKmCache.removeWhere((id, _) => !_routeStops.any((s) => s.stopId == id));
  }

  @override
  void dispose() {
    for (final sub in _routeSubscriptions) {
      sub.cancel();
    }
    _routeSubscriptions.clear();
    _recenterTimer?.cancel();
    _busMarkerAnimationTimer?.cancel();
    super.dispose();
  }

  void _ingestBusLocation({
    required latlng.LatLng nextLocation,
    required double speedKmh,
  }) {
    final now = DateTime.now();
    final previousUpdateAt = _lastRawBusUpdateAt;
    final previousTarget = _targetBusLocation;
    _lastRawBusUpdateAt = now;
    _lastKnownSpeedKmh = speedKmh.isFinite ? speedKmh : 0;

    final distFromPrevTarget = previousTarget != null
        ? _distanceKm(previousTarget.latitude, previousTarget.longitude, 
                      nextLocation.latitude, nextLocation.longitude)
        : null;
    
        if (_trackingDebug) {
      print('INGEST: nextLoc=(${nextLocation.latitude.toStringAsFixed(6)}, ${nextLocation.longitude.toStringAsFixed(6)}), '
        'distFromPrev=${distFromPrevTarget?.toStringAsFixed(4) ?? "null"} km, '
        'speedKmh=${speedKmh.toStringAsFixed(1)}');
        }

    if (previousTarget != null && previousUpdateAt != null) {
      final dtSec = now.difference(previousUpdateAt).inMilliseconds / 1000.0;
      if (dtSec > 0.2) {
        final rawLatPerSec = (nextLocation.latitude - previousTarget.latitude) / dtSec;
        final rawLngPerSec = (nextLocation.longitude - previousTarget.longitude) / dtSec;
        _velocityLatPerSec = _velocityLatPerSec * 0.35 + rawLatPerSec * 0.65;
        _velocityLngPerSec = _velocityLngPerSec * 0.35 + rawLngPerSec * 0.65;
        if (_trackingDebug) {
          print('Velocity updated: lat=${_velocityLatPerSec.toStringAsFixed(6)}, lng=${_velocityLngPerSec.toStringAsFixed(6)}');
        }
      }
    }

    _targetBusLocation = nextLocation;
    if (_trackingDebug) {
      print('Target updated to (${nextLocation.latitude.toStringAsFixed(6)}, ${nextLocation.longitude.toStringAsFixed(6)})');
    }

    final current = _displayBusLocation;
    if (current == null) {
      if (_trackingDebug) {
        print('Current display is null, setting to target');
      }
      if (mounted) {
        setState(() => _displayBusLocation = nextLocation);
      }
      _ensureMotionLoop();
      return;
    }

    final distanceKm = _distanceKm(
      current.latitude,
      current.longitude,
      nextLocation.latitude,
      nextLocation.longitude,
    );
    if (_trackingDebug) {
      print('Distance from display to target: ${distanceKm.toStringAsFixed(6)} km, motionActive=${_busMarkerAnimationTimer?.isActive ?? false}');
    }

    if (distanceKm < 0.00003) {
      if (_trackingDebug) {
        print('Distance too small, jumping directly to target');
      }
      if (mounted) {
        setState(() => _displayBusLocation = nextLocation);
      }
      return;
    }

    if (_trackingDebug) {
      print('Starting motion loop from (${current.latitude.toStringAsFixed(6)}, ${current.longitude.toStringAsFixed(6)}) to (${nextLocation.latitude.toStringAsFixed(6)}, ${nextLocation.longitude.toStringAsFixed(6)})');
    }
    _ensureMotionLoop();
  }

  void _ensureMotionLoop() {
    final alreadyRunning = _busMarkerAnimationTimer?.isActive ?? false;
    if (alreadyRunning) {
      if (_trackingDebug) {
        print('Motion loop already running, skipping restart');
      }
      return;
    }

    if (_trackingDebug) {
      print('Starting motion loop timer');
    }
    _busMarkerAnimationTimer = Timer.periodic(_motionTick, (timer) {
      final display = _displayBusLocation;
      final target = _targetBusLocation;
      if (!mounted || display == null || target == null) {
        return;
      }

      final predicted = _predictedTargetLocation(baseTarget: target);
      final distanceKm = _distanceKm(
        display.latitude,
        display.longitude,
        predicted.latitude,
        predicted.longitude,
      );

      if (distanceKm < 0.00001) {
        final lastUpdateAt = _lastRawBusUpdateAt;
        final idleSec = lastUpdateAt == null
            ? 99.0
            : DateTime.now().difference(lastUpdateAt).inMilliseconds / 1000.0;

        if (idleSec > 1.2) {
          if (mounted) {
            setState(() => _displayBusLocation = target);
          }
          timer.cancel();
        }
        return;
      }

      final alpha = distanceKm > 0.08
          ? 0.45
          : distanceKm > 0.02
              ? 0.30
              : 0.18;

      final lat = display.latitude + (predicted.latitude - display.latitude) * alpha;
      final lng = display.longitude + (predicted.longitude - display.longitude) * alpha;
      final nextDisplay = latlng.LatLng(lat, lng);

      setState(() => _displayBusLocation = nextDisplay);
      _maybeFollowBus(nextDisplay);
    });
  }

  latlng.LatLng _predictedTargetLocation({required latlng.LatLng baseTarget}) {
    final lastUpdateAt = _lastRawBusUpdateAt;
    if (lastUpdateAt == null || _lastKnownSpeedKmh < 2) {
      return baseTarget;
    }

    final ageSec = DateTime.now().difference(lastUpdateAt).inMilliseconds / 1000.0;
    if (ageSec <= 0 || ageSec > 2.2) {
      return baseTarget;
    }

    final horizonSec = ageSec.clamp(0.0, 1.8);
    final predicted = latlng.LatLng(
      baseTarget.latitude + _velocityLatPerSec * horizonSec,
      baseTarget.longitude + _velocityLngPerSec * horizonSec,
    );

    final extrapolatedKm = _distanceKm(
      baseTarget.latitude,
      baseTarget.longitude,
      predicted.latitude,
      predicted.longitude,
    );
    if (extrapolatedKm <= 0.035) {
      return predicted;
    }

    final clampRatio = 0.035 / extrapolatedKm;
    return latlng.LatLng(
      baseTarget.latitude + (predicted.latitude - baseTarget.latitude) * clampRatio,
      baseTarget.longitude + (predicted.longitude - baseTarget.longitude) * clampRatio,
    );
  }

  Future<void> _initRoutePolylineSync() async {
    final busId = widget.busId;
    final firebaseService = context.read<FirebaseService>();
    final routeIds = await firebaseService.resolveRouteIdsForBusCachedFirst(busId);
    
    print('DEBUG: _initRoutePolylineSync - busId=$busId, resolved routeIds=$routeIds');
    
    for (final sub in _routeSubscriptions) {
      sub.cancel();
    }
    _routeSubscriptions.clear();
    
    if (routeIds.isEmpty) {
      if (!mounted) {
        return;
      }
      setState(() {
        _routePolylines = const <Polyline>[];
        _routeStops = const <_RouteStopView>[];
        _activePolylinesMap.clear();
        _activeStopsMap.clear();
        _activeRouteSignatures.clear();
        _routePolylinesLoading = false;
        _routeStatus = 'No route linked to this bus yet.';
      });
      return;
    }

    for (int i = 0; i < routeIds.length; i++) {
      final routeId = routeIds[i];
      final cached = _routePolylineCache[routeId];
      if (cached != null) {
        _activePolylinesMap[routeId] = cached.polylines;
        _activeStopsMap[routeId] = cached.stops;
        _activeRouteSignatures[routeId] = cached.signature;
      } else {
        await _loadCachedRoute(routeId, i);
      }
    }
    
    _refreshCombinedRouteState();

    print('DEBUG: Setting up stream listener for routeIds=$routeIds');
    
    for (final routeId in routeIds) {
      final sub = firebaseService.streamStudentRoute(routeId).listen((snapshot) async {
        print('DEBUG: Route snapshot received for routeId=$routeId');
        
        if (!snapshot.exists) {
          if (!mounted) return;
          _activePolylinesMap.remove(routeId);
          _activeStopsMap.remove(routeId);
          _activeRouteSignatures.remove(routeId);
          _refreshCombinedRouteState();
          return;
        }

        final routeData = snapshot.data() as Map<String, dynamic>?;
        final signature = _routeSignature(routeData);
        if (_activeRouteSignatures[routeId] == signature && _activePolylinesMap.containsKey(routeId)) {
          return;
        }

        final encodedPolyline = routeData?['encodedPolyline']?.toString() ?? '';
        final routeIndex = routeIds.indexOf(routeId);
        final polylines = _buildStyledPolylines(encodedPolyline, routeIndex >= 0 ? routeIndex : 0);
        final stops = await _buildRouteStops(routeId, routeData, firebaseService);
        
        _routePolylineCache[routeId] = _RoutePolylineCacheEntry(
          signature: signature,
          polylines: polylines,
          stops: stops,
        );

        unawaited(
          _saveCachedRoute(
            routeId: routeId,
            signature: signature,
            encodedPolyline: encodedPolyline,
            stops: stops,
          ),
        );

        if (!mounted) return;
        
        _activePolylinesMap[routeId] = polylines;
        _activeStopsMap[routeId] = stops;
        _activeRouteSignatures[routeId] = signature;
        _refreshCombinedRouteState();
        
      }, onError: (e) {
        print('DEBUG: Route stream error: $e for routeId=$routeId');
        if (!mounted) return;
        setState(() {
          _routeStatus = 'Route stream error for $routeId. Check routes data.';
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
    
    final allStops = <_RouteStopView>[];
    final seenStopIds = <String>{};
    for (final stops in _activeStopsMap.values) {
      for (final stop in stops) {
        if (!seenStopIds.contains(stop.stopId)) {
          allStops.add(stop);
          seenStopIds.add(stop.stopId);
        }
      }
    }
    
    setState(() {
      _routePolylines = allPolylines;
      _routeStops = allStops;
      _syncAlertSelectionsWithRouteStops();
      _routePolylinesLoading = false;
      _routeStatus = allPolylines.isEmpty 
          ? 'Route loaded, but no polylines.' 
          : 'Showing routes with ${allStops.length} stops.';
    });
  }

  Future<List<_RouteStopView>> _buildRouteStops(
    String routeId,
    Map<String, dynamic>? routeData,
    FirebaseService firebaseService,
  ) async {
    if (routeData == null) {
      print('DEBUG: routeData is null');
      return <_RouteStopView>[];
    }

    // Get the stopIds array from the route document
    final stopIds = routeData['stopIds'] as List<dynamic>?;
    print('DEBUG: routeId=$routeId, stopIds=$stopIds');
    
    if (stopIds == null || stopIds.isEmpty) {
      print('DEBUG: stopIds is null or empty. Route data fields: ${routeData.keys.toList()}');
      return <_RouteStopView>[];
    }

    try {
      final parsedStops = <_RouteStopView>[];
      print('DEBUG: Starting to load ${stopIds.length} stops (cache-first)');

      // For each stopId in the route, load from local cache first and fallback to Firebase.
      for (var i = 0; i < stopIds.length; i++) {
        final stopId = stopIds[i].toString();
        final data = await firebaseService.getStopCachedFirst(stopId);
        if (data == null) {
          print('DEBUG: Stop $stopId not available in cache or Firebase');
          continue;
        }
        final lat = _toDouble(data['lat'] ?? data['latitude']);
        final lng = _toDouble(data['lng'] ?? data['longitude'] ?? data['lon']);
        
        print('DEBUG: Stop $stopId: name=${data['name']}, lat=$lat, lng=$lng');
        
        if (lat == null || lng == null) {
          print('DEBUG: Stop $stopId has missing coordinates');
          continue;
        }

        final stopName = data['name']?.toString() ?? data['stopName']?.toString() ?? 'Stop ${i + 1}';
        final tripType = routeData['tripType']?.toString() ?? 'morning';
        String? time;
        if (tripType == 'evening') {
          time = data['eveningTime']?.toString() ?? data['morningTime']?.toString();
        } else {
          time = data['morningTime']?.toString() ?? data['eveningTime']?.toString();
        }

        print('DEBUG: Stop $stopId added with time=$time');
        
        parsedStops.add(
          _RouteStopView(
            stopId: stopId,
            index: i,
            name: stopName,
            time: time,
            location: latlng.LatLng(lat, lng),
          ),
        );
      }

      print('DEBUG: Parsed ${parsedStops.length} stops total');
      return parsedStops;
    } catch (e) {
      print('DEBUG: Error building route stops: $e');
      return <_RouteStopView>[];
    }
  }

  Color _stopColor(int index, int total) {
    if (index == 0) {
      return const Color(0xFF16A34A);
    }
    if (index == total - 1) {
      return const Color(0xFFDC2626);
    }
    return const Color(0xFF2563EB);
  }

  Future<String?> _resolveRouteIdForBus(String busId, FirebaseService firebaseService) async {
    print('DEBUG: _resolveRouteIdForBus cache-first for busId=$busId');
    return firebaseService.resolveRouteIdForBusCachedFirst(busId);
  }

  String _routeSignature(Map<String, dynamic>? routeData) {
    if (routeData == null) {
      return '';
    }
    final encoded = routeData['encodedPolyline']?.toString() ?? '';
    final updatedAt = routeData['updatedAt']?.toString() ?? '';
    final metricsUpdatedAt = routeData['metricsUpdatedAt']?.toString() ?? '';
    final pointCount = routeData['geometryPointCount']?.toString() ?? '';
    return '$updatedAt|$metricsUpdatedAt|$pointCount|$encoded';
  }

  static const List<Color> _routeColors = [
    Color(0xFF2563EB), // Blue
    Color(0xFF10B981), // Green
    Color(0xFF8B5CF6), // Purple
    Color(0xFFF59E0B), // Yellow
    Color(0xFFEF4444), // Red
  ];

  List<Polyline> _buildStyledPolylines(String encodedPolyline, [int colorIndex = 0]) {
    if (encodedPolyline.isEmpty) {
      return const <Polyline>[];
    }

    final points = decodePolyline(encodedPolyline);
    if (points.isEmpty) {
      return const <Polyline>[];
    }

    final baseColor = _routeColors[colorIndex % _routeColors.length];
    final glowColor = baseColor.withOpacity(0.6);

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

  List<Polyline> _buildNavigationPolylines({
    required List<latlng.LatLng> routePoints,
  }) {
    if (routePoints.length < 2) {
      return const <Polyline>[];
    }

    final turnSegments = _buildTurnHighlightSegments(routePoints);

    return [
      // White casing gives the route a navigation-style lift from the map background.
      Polyline(points: routePoints, color: Colors.white.withOpacity(0.92), strokeWidth: 13, borderStrokeWidth: 0),
      // Default route stays blue.
      Polyline(points: routePoints, color: const Color(0xF22563EB), strokeWidth: 9, borderStrokeWidth: 0),
      // Route glow (same palette used in Admin Manage Routes map).
      Polyline(points: routePoints, color: const Color(0xE660A5FA), strokeWidth: 5, borderStrokeWidth: 0),
      // Turn/junction branch segments are emphasized in amber.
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

  List<List<latlng.LatLng>> _buildTurnHighlightSegments(List<latlng.LatLng> points) {
    if (points.length < 3) {
      return const <List<latlng.LatLng>>[];
    }

    final segments = <List<latlng.LatLng>>[];
    for (var i = 1; i < points.length - 1; i++) {
      final prev = points[i - 1];
      final curr = points[i];
      final next = points[i + 1];
      if (_segmentLengthDegrees(prev, curr) < 0.00005 || _segmentLengthDegrees(curr, next) < 0.00005) {
        continue;
      }

      final inBearing = _bearingDegrees(prev, curr);
      final outBearing = _bearingDegrees(curr, next);
      final turnAngle = _turnAngleDegrees(inBearing, outBearing);
      if (turnAngle >= 22) {
        segments.add([curr, next]);
      }
    }

    return segments;
  }

  List<Marker> _buildTurnPointMarkers(List<latlng.LatLng> points) {
    if (points.length < 3) {
      return const <Marker>[];
    }

    final markers = <Marker>[];
    for (var i = 1; i < points.length - 1; i++) {
      final prev = points[i - 1];
      final curr = points[i];
      final next = points[i + 1];
      if (_segmentLengthDegrees(prev, curr) < 0.00005 || _segmentLengthDegrees(curr, next) < 0.00005) {
        continue;
      }
      final inBearing = _bearingDegrees(prev, curr);
      final outBearing = _bearingDegrees(curr, next);
      final turnAngle = _turnAngleDegrees(inBearing, outBearing);
      if (turnAngle < 22) {
        continue;
      }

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

  void _evaluateStopAlerts({
    required latlng.LatLng busLocation,
    required List<latlng.LatLng> routePoints,
  }) {
    if (_alertStopIds.isEmpty || _routeStops.isEmpty) {
      return;
    }

    for (final stop in _routeStops) {
      if (!_alertStopIds.contains(stop.stopId)) {
        continue;
      }

      final distanceToStopKm = _distanceKm(
        busLocation.latitude,
        busLocation.longitude,
        stop.location.latitude,
        stop.location.longitude,
      );
      final isNearStop = distanceToStopKm <= 0.15; // 150 meters
      final isFarFromStop = distanceToStopKm > 2.0; // 2000 meters — re-arm threshold

      if (isNearStop && !_alertedStopIds.contains(stop.stopId)) {
        // Bus just arrived at this stop — fire alert
        _alertedStopIds.add(stop.stopId);
        print('ALERT: Bus arrived at stop ${stop.name} (${(distanceToStopKm * 1000).round()}m)');
        _showStopArrivalAlert(stop, (distanceToStopKm * 1000).round());
      } else if (isFarFromStop && _alertedStopIds.contains(stop.stopId)) {
        // Bus has left this stop — re-arm so next arrival triggers again
        _alertedStopIds.remove(stop.stopId);
        print('ALERT RE-ARM: Bus left stop ${stop.name} (${(distanceToStopKm * 1000).round()}m away)');
      }
    }
  }

  void _showStopArrivalAlert(_RouteStopView stop, int distanceMeters) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) {
        return;
      }

      unawaited(
        context.read<NotificationService>().showStopArrivalAlert(
          stopName: stop.name,
          distanceMeters: distanceMeters,
        ),
      );

      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('Bus reached [${stop.index + 1}] ${stop.name} (${distanceMeters}m).'),
          duration: const Duration(seconds: 4),
        ),
      );
    });
  }

  double _segmentLengthDegrees(latlng.LatLng a, latlng.LatLng b) {
    final dx = b.longitude - a.longitude;
    final dy = b.latitude - a.latitude;
    return sqrt(dx * dx + dy * dy);
  }

  latlng.LatLng _snapPointToRoute(
    latlng.LatLng point,
    List<latlng.LatLng> routePoints, {
    double maxSnapDistanceKm = 0.03,
  }) {
    if (routePoints.length < 2) {
      return point;
    }

    latlng.LatLng? bestPoint;
    var bestDistanceKm = double.infinity;

    for (var i = 0; i < routePoints.length - 1; i++) {
      final projected = _projectPointToSegment(point, routePoints[i], routePoints[i + 1]);
      final d = _distanceKm(
        point.latitude,
        point.longitude,
        projected.latitude,
        projected.longitude,
      );
      if (d < bestDistanceKm) {
        bestDistanceKm = d;
        bestPoint = projected;
      }
    }

    if (bestPoint != null && bestDistanceKm <= maxSnapDistanceKm) {
      return bestPoint;
    }
    return point;
  }

  _RouteProjectionResult? _projectPointToRouteWithProgress(
    latlng.LatLng point,
    List<latlng.LatLng> routePoints,
  ) {
    if (routePoints.length < 2) {
      return null;
    }

    var bestDistanceKm = double.infinity;
    latlng.LatLng? bestPoint;
    double bestProgressKm = 0;
    var traversedKm = 0.0;

    for (var i = 0; i < routePoints.length - 1; i++) {
      final segmentStart = routePoints[i];
      final segmentEnd = routePoints[i + 1];
      final segmentLenKm = _distanceKm(
        segmentStart.latitude,
        segmentStart.longitude,
        segmentEnd.latitude,
        segmentEnd.longitude,
      );
      if (segmentLenKm <= 0) {
        continue;
      }

      final projected = _projectPointToSegment(point, segmentStart, segmentEnd);
      final distanceToSegmentKm = _distanceKm(
        point.latitude,
        point.longitude,
        projected.latitude,
        projected.longitude,
      );

      if (distanceToSegmentKm < bestDistanceKm) {
        final localProgressRatio = (_segmentLengthDegrees(segmentStart, projected) /
                _segmentLengthDegrees(segmentStart, segmentEnd))
            .clamp(0.0, 1.0);
        bestDistanceKm = distanceToSegmentKm;
        bestPoint = projected;
        bestProgressKm = traversedKm + segmentLenKm * localProgressRatio;
      }

      traversedKm += segmentLenKm;
    }

    if (bestPoint == null) {
      return null;
    }

    return _RouteProjectionResult(
      point: bestPoint,
      distanceKm: bestDistanceKm,
      progressKm: bestProgressKm,
    );
  }

  latlng.LatLng _smoothAlignToRoute(
    latlng.LatLng rawPoint,
    List<Polyline> allPolylines,
  ) {
    if (allPolylines.isEmpty) {
      return rawPoint;
    }

    _RouteProjectionResult? bestProjection;

    for (final poly in allPolylines) {
      if (poly.points.isEmpty) continue;
      final projection = _projectPointToRouteWithProgress(rawPoint, poly.points);
      if (projection == null) continue;

      if (bestProjection == null || projection.distanceKm < bestProjection.distanceKm) {
        bestProjection = projection;
      }
    }

    if (bestProjection == null) {
      return rawPoint;
    }

    final snapped = bestProjection.point;
    final snapDistanceKm = bestProjection.distanceKm;
    final projectedProgressKm = bestProjection.progressKm;

    // Free movement by default. Only align to route when bus is within ~200m.
    if (snapDistanceKm > 0.2) {
      _lastAlignedRoutePoint = rawPoint;
      _lastAlignedRouteProgressKm = projectedProgressKm;
      return rawPoint;
    }

    // Very close to route: snap tightly.
    if (snapDistanceKm <= 0.1) {
      _lastAlignedRoutePoint = snapped;
      _lastAlignedRouteProgressKm = projectedProgressKm;
      return snapped;
    }

    // Between 100m and 200m: soft blend toward route.
    final t = ((0.2 - snapDistanceKm) / (0.2 - 0.1)).clamp(0.0, 1.0);
    final blend = Curves.easeOut.transform(t);
    final blended = latlng.LatLng(
      rawPoint.latitude + (snapped.latitude - rawPoint.latitude) * blend,
      rawPoint.longitude + (snapped.longitude - rawPoint.longitude) * blend,
    );
    _lastAlignedRoutePoint = blended;
    _lastAlignedRouteProgressKm = projectedProgressKm;
    return blended;
  }

  DateTime? _parsePacketTimestamp(dynamic rawTimestamp) {
    if (rawTimestamp == null) {
      return null;
    }
    if (rawTimestamp is int) {
      return DateTime.fromMillisecondsSinceEpoch(rawTimestamp, isUtc: true).toLocal();
    }
    if (rawTimestamp is num) {
      return DateTime.fromMillisecondsSinceEpoch(rawTimestamp.toInt(), isUtc: true).toLocal();
    }
    final value = rawTimestamp.toString().trim();
    if (value.isEmpty) {
      return null;
    }
    return DateTime.tryParse(value)?.toLocal();
  }

  latlng.LatLng _projectPointToSegment(
    latlng.LatLng point,
    latlng.LatLng segmentStart,
    latlng.LatLng segmentEnd,
  ) {
    final x1 = segmentStart.longitude;
    final y1 = segmentStart.latitude;
    final x2 = segmentEnd.longitude;
    final y2 = segmentEnd.latitude;
    final px = point.longitude;
    final py = point.latitude;

    final dx = x2 - x1;
    final dy = y2 - y1;
    final lenSq = dx * dx + dy * dy;
    if (lenSq == 0) {
      return segmentStart;
    }

    final t = (((px - x1) * dx + (py - y1) * dy) / lenSq).clamp(0.0, 1.0);
    final projX = x1 + t * dx;
    final projY = y1 + t * dy;
    return latlng.LatLng(projY, projX);
  }

  double _resolveDriverHeading({
    required Map<String, dynamic> locationData,
    required latlng.LatLng currentLocation,
  }) {
    final reportedHeading = _toDouble(locationData['heading']);
    final previousHeading = _derivedHeading;

    if (reportedHeading != null && reportedHeading.abs() > 0.1) {
      _derivedHeading = _smoothHeading(previousHeading, reportedHeading, factor: 0.45);
      _lastBusLocation = currentLocation;
      return _derivedHeading;
    }

    final previous = _lastBusLocation;
    if (previous != null) {
      final distanceMovedKm = _distanceKm(
        previous.latitude,
        previous.longitude,
        currentLocation.latitude,
        currentLocation.longitude,
      );
      // Recompute bearing only after meaningful movement (~5m).
      if (distanceMovedKm >= 0.005) {
        final computedHeading = _bearingDegrees(previous, currentLocation);
        _derivedHeading = _smoothHeading(previousHeading, computedHeading, factor: 0.35);
      }
    }

    _lastBusLocation = currentLocation;
    return _derivedHeading;
  }

  double _smoothHeading(double from, double to, {required double factor}) {
    final delta = ((to - from + 540) % 360) - 180;
    return (from + delta * factor + 360) % 360;
  }

  void _animateRecenterTo(latlng.LatLng target, {double? zoom, bool enableFollow = true, double? heading}) {
    if (!_isMapReady || _mapController == null) return;
    _recenterTimer?.cancel();

    final start = _mapController!.camera.center;
    final startZoom = _mapController!.camera.zoom;
    final startRotation = _mapController!.camera.rotation;
    final targetZoom = zoom ?? max(startZoom, 16.0);
    // Target rotation = negative heading so map "rotates under" bus
    final targetRotation = heading != null ? -heading : 0.0;
    const steps = 18;
    var tick = 0;

    _recenterTimer = Timer.periodic(const Duration(milliseconds: 16), (timer) {
      tick += 1;
      final t = (tick / steps).clamp(0.0, 1.0);
      final eased = Curves.easeOutCubic.transform(t);

      final lat = start.latitude + (target.latitude - start.latitude) * eased;
      final lng = start.longitude + (target.longitude - start.longitude) * eased;
      final z = startZoom + (targetZoom - startZoom) * eased;
      // Smooth shortest-path rotation
      final rotDelta = ((targetRotation - startRotation + 540) % 360) - 180;
      final rot = startRotation + rotDelta * eased;

      _mapController!.move(latlng.LatLng(lat, lng), z);
      _mapController!.rotate(rot);

      if (tick >= steps) {
        timer.cancel();
        if (mounted && enableFollow) {
          setState(() {
            _isFollowMode = true;
            _mapRotation = targetRotation;
          });
        }
      }
    });
  }

  void _maybeFollowBus(latlng.LatLng busLatLng) {
    if (!_isMapReady || _mapController == null || !_isFollowMode) return;
    final currentCenter = _mapController!.camera.center;
    final driftKm = _distanceKm(
      currentCenter.latitude, currentCenter.longitude,
      busLatLng.latitude, busLatLng.longitude,
    );

    // Smoothly follow bus position
    if (driftKm > 0.008) {
      _animateRecenterTo(
        busLatLng,
        zoom: max(_mapController!.camera.zoom, 16.0),
        enableFollow: true,
        heading: _derivedHeading,
      );
    } else if (_isFollowMode) {
      // Even if position hasn't drifted far, keep rotation locked to heading
      final currentRot = _mapController!.camera.rotation;
      final targetRot = -_derivedHeading;
      final rotDiff = ((targetRot - currentRot + 540) % 360) - 180;
      if (rotDiff.abs() > 1.5) {
        final smoothRot = currentRot + rotDiff * 0.25;
        _mapController!.rotate(smoothRot);
        if (mounted) setState(() => _mapRotation = smoothRot);
      }
    }
  }

  int _nearestRoutePointIndex(List<latlng.LatLng> points, latlng.LatLng busLocation) {
    var bestIndex = 0;
    var bestDistance = double.infinity;

    for (var i = 0; i < points.length; i++) {
      final p = points[i];
      final d = _distanceKm(
        p.latitude,
        p.longitude,
        busLocation.latitude,
        busLocation.longitude,
      );
      if (d < bestDistance) {
        bestDistance = d;
        bestIndex = i;
      }
    }

    return bestIndex;
  }

  int _nextTurnIndex(List<latlng.LatLng> points, int startIndex) {
    if (points.length < 3) {
      return points.length - 1;
    }

    final lastIndex = points.length - 1;
    final safeStart = startIndex.clamp(0, lastIndex - 1);
    final capIndex = min(lastIndex, safeStart + 24);
    var previousBearing = _bearingDegrees(points[safeStart], points[safeStart + 1]);

    for (var i = safeStart + 1; i < capIndex; i++) {
      final nextBearing = _bearingDegrees(points[i], points[i + 1]);
      final turnAngle = _turnAngleDegrees(previousBearing, nextBearing);
      if (turnAngle >= 30) {
        return i + 1;
      }
      previousBearing = nextBearing;
    }

    return capIndex;
  }

  double _bearingDegrees(latlng.LatLng from, latlng.LatLng to) {
    final lat1 = _degToRad(from.latitude);
    final lat2 = _degToRad(to.latitude);
    final dLon = _degToRad(to.longitude - from.longitude);

    final y = sin(dLon) * cos(lat2);
    final x = cos(lat1) * sin(lat2) - sin(lat1) * cos(lat2) * cos(dLon);
    final bearing = atan2(y, x) * (180 / pi);

    return (bearing + 360) % 360;
  }

  double _turnAngleDegrees(double fromBearing, double toBearing) {
    final diff = (toBearing - fromBearing + 540) % 360 - 180;
    return diff.abs();
  }

  void _fitMapToShowAllStops(List<latlng.LatLng> stops) {
    if (_mapController == null || !_isMapReady || stops.isEmpty) {
      print('DEBUG _fitMapToShowAllStops: mapController=null: ${_mapController == null}, stops.isEmpty=${stops.isEmpty}');
      return;
    }
    try {
      final bounds = LatLngBounds.fromPoints(stops);
      if (mounted) {
        _mapController!.move(bounds.center, 15);
        print('DEBUG _fitMapToShowAllStops: Successfully moved map to bounds');
      }
    } catch (e) {
      print('DEBUG _fitMapToShowAllStops: Error - $e');
    }
  }

  void _showStopDetails(_RouteStopView stop) {
    showDialog(
      context: context,
      builder: (BuildContext context) {
        return AlertDialog(
          title: Text('Stop ${stop.index + 1}: ${stop.name}'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (stop.time != null && stop.time!.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Row(
                    children: [
                      const Icon(Icons.schedule, size: 16, color: Colors.grey),
                      const SizedBox(width: 8),
                      Text('Time: ${stop.time}'),
                    ],
                  ),
                ),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(
                  children: [
                    const Icon(Icons.location_on, size: 16, color: Colors.blue),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '${stop.location.latitude.toStringAsFixed(4)}, ${stop.location.longitude.toStringAsFixed(4)}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: Colors.grey.shade100,
                  borderRadius: BorderRadius.circular(4),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Stop Information:',
                      style: TextStyle(fontWeight: FontWeight.bold, fontSize: 12),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Index: ${stop.index + 1}',
                      style: const TextStyle(fontSize: 12),
                    ),
                    Text(
                      'Name: ${stop.name}',
                      style: const TextStyle(fontSize: 12),
                    ),
                  ],
                ),
              ),
            ],
          ),
          actions: [
            ElevatedButton.icon(
              icon: const Icon(Icons.navigation),
              label: const Text('Navigate'),
              onPressed: () {
                Navigator.pop(context);
              },
            ),
            TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Close'),
            ),
          ],
        );
      },
    );
  }

  void _showInfoBottomSheet(
    BuildContext context,
    String busId,
    double? speed,
    _EtaResult etaResult,
    String routeStatus,
    int stopsCount,
    String? scheduledTime,
    String? stopName,
    String timestamp,
  ) {
    showModalBottomSheet(
      context: context,
      builder: (context) {
        return Container(
          padding: const EdgeInsets.all(16),
          decoration: const BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                // Drag handle
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    margin: const EdgeInsets.only(bottom: 16),
                    decoration: BoxDecoration(
                      color: Colors.grey.shade300,
                      borderRadius: BorderRadius.circular(2),
                    ),
                  ),
                ),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text('Bus: $busId', style: const TextStyle(fontWeight: FontWeight.bold)),
                    Text('Speed: ${speed?.toStringAsFixed(1) ?? '--'} km/h'),
                  ],
                ),
                const SizedBox(height: 12),
                Text('ETA: ${etaResult.etaLabel}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                const SizedBox(height: 4),
                Text('Mode: ${etaResult.modeLabel}', style: TextStyle(color: Colors.grey.shade600)),
                const SizedBox(height: 12),
                Text('Route: $routeStatus'),
                if (stopsCount > 0) const SizedBox(height: 8),
                if (stopsCount > 0) Text('Stops: $stopsCount'),
                if (scheduledTime != null && scheduledTime.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text('Scheduled: $scheduledTime'),
                ],
                if (stopName != null && stopName.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text('Next Stop: $stopName'),
                ],
                const SizedBox(height: 12),
                Text('Updated: $timestamp', style: TextStyle(fontSize: 12, color: Colors.grey.shade600)),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final firebaseService = context.read<FirebaseService>();

    return FutureBuilder<Map<String, dynamic>>(
      future: _trackingContextFuture,
      builder: (context, trackingContextSnapshot) {
        if (trackingContextSnapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final trackingContext = trackingContextSnapshot.data ?? <String, dynamic>{};
        final stopLat = _toDouble(trackingContext['stopLatitude']);
        final stopLng = _toDouble(trackingContext['stopLongitude']);
        final stopName = trackingContext['stopName']?.toString();
        final scheduledTime = trackingContext['scheduledStopTime']?.toString();
        final stopLatLng = (stopLat != null && stopLng != null)
            ? latlng.LatLng(stopLat, stopLng)
            : null;

        return StreamBuilder<DataSnapshot>(
          stream: firebaseService.streamBusLocation(_streamBusId ?? widget.busId),
          builder: (context, snapshot) {
            print('DEBUG: Stream state=${snapshot.connectionState}, hasData=${snapshot.hasData}, hasError=${snapshot.hasError}, busId=${_streamBusId ?? widget.busId}');
            
            if (snapshot.hasError) {
              print('DEBUG: Stream error: ${snapshot.error}');
              return const Center(child: Text('Failed to load live bus location.'));
            }
            if (snapshot.connectionState == ConnectionState.waiting) {
              if (_cachedBusLocationData != null) {
                print('DEBUG: Using cached bus location while stream waits');
              } else {
                return const Center(child: CircularProgressIndicator());
              }
            }

            final raw = snapshot.data?.value;
            print('DEBUG: Raw snapshot value: $raw, type=${raw.runtimeType}');

            Map<String, dynamic> data;
            if (raw is Map) {
              data = Map<String, dynamic>.from(raw as Map);
              _cachedBusLocationData = data;
              unawaited(_saveCachedBusLocation(data));
            } else if (_cachedBusLocationData != null) {
              final cached = Map<String, dynamic>.from(_cachedBusLocationData!);
              final cachedAt = _parsePacketTimestamp(cached['timestamp']);
              final cacheAgeSec = cachedAt == null
                  ? double.infinity
                  : DateTime.now().difference(cachedAt).inMilliseconds / 1000.0;
              if (cacheAgeSec <= 120) {
                print('DEBUG: Falling back to recent cached bus location');
                data = cached;
              } else {
                print('DEBUG: Cached bus location is stale (${cacheAgeSec.toStringAsFixed(1)}s old), ignoring');
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  _tryResolveStreamBusKeyFallback(firebaseService);
                });
                return const Center(child: Text('Waiting for fresh live location...'));
              }
            } else {
              print('DEBUG: Raw is null/not Map and no cache exists');
              WidgetsBinding.instance.addPostFrameCallback((_) {
                _tryResolveStreamBusKeyFallback(firebaseService);
              });
              return const Center(child: Text('No live location data yet.'));
            }

            print('DEBUG: Parsed data: $data');
            
            final latitude = _toDouble(data['latitude']);
            final longitude = _toDouble(data['longitude']);
            print('DEBUG: Lat=$latitude, Lng=$longitude');
            
            if (latitude == null || longitude == null) {
              return const Center(child: Text('Invalid bus location data.'));
            }

            final busLatLng = latlng.LatLng(latitude, longitude);
            final heading = _resolveDriverHeading(
              locationData: data,
              currentLocation: busLatLng,
            );
            final speed = _toDouble(data['speed']);
            final alignedBusLatLng = _smoothAlignToRoute(busLatLng, _routePolylines);
            final packetAt = _parsePacketTimestamp(data['timestamp']);
            final isOutOfOrderPacket = packetAt != null &&
                _lastIngestedPacketAt != null &&
                packetAt.isBefore(_lastIngestedPacketAt!);
            final packetKey = '${data['timestamp'] ?? ''}|'
              '${alignedBusLatLng.latitude.toStringAsFixed(5)}|'
              '${alignedBusLatLng.longitude.toStringAsFixed(5)}';
            
            // === STRICT DEDUPLICATION ===
            // Create a location fingerprint with high precision to detect duplicates
            final currentLocationFingerprint = 
              '${alignedBusLatLng.latitude.toStringAsFixed(7)}|'
              '${alignedBusLatLng.longitude.toStringAsFixed(7)}';
              
            final isFreshPacket = packetKey != _lastIngestedPacketKey && 
                !isOutOfOrderPacket &&
                currentLocationFingerprint != _lastProcessedLocationFingerprint; // STRICT: block exact location repeats
            
            _packetIngestCount += 1;
            if (_trackingDebug) {
              final keyPreview = packetKey.length > 20 ? packetKey.substring(0, 20) : packetKey;
              print('PACKET DEBUG ['
                '$_packetIngestCount]: '
                'key=$keyPreview..., '
                'fresh=$isFreshPacket, '
                'outOfOrder=$isOutOfOrderPacket, '
                'duplicate=${currentLocationFingerprint == _lastProcessedLocationFingerprint}, '
                'lat=${alignedBusLatLng.latitude.toStringAsFixed(6)}, '
                'lng=${alignedBusLatLng.longitude.toStringAsFixed(6)}');
            }
            
            final routeDisplayPolylines = _routePolylines;
            final routeTurnMarkers = <Marker>[];
            for (final poly in _routePolylines) {
              if (poly.strokeWidth == 13) {
                routeTurnMarkers.addAll(_buildTurnPointMarkers(poly.points));
              }
            }

            if (isFreshPacket) {
              _lastIngestedPacketKey = packetKey;
              _lastIngestedPacketAt = packetAt ?? DateTime.now();
              _lastProcessedLocationFingerprint = currentLocationFingerprint; // Track processed location
              if (_trackingDebug) {
                print('INGESTING LOCATION #$_packetIngestCount: lat=${alignedBusLatLng.latitude}, lng=${alignedBusLatLng.longitude}');
              }
              WidgetsBinding.instance.addPostFrameCallback((_) {
                _ingestBusLocation(
                  nextLocation: alignedBusLatLng,
                  speedKmh: speed ?? 0,
                );
                _maybeFollowBus(_displayBusLocation ?? alignedBusLatLng);
              });
            } else {
              if (currentLocationFingerprint == _lastProcessedLocationFingerprint) {
                if (_trackingDebug) {
                  print('DUPLICATE LOCATION SKIPPED #$_packetIngestCount: already processed');
                }
              }
            }
            final displayedBusLatLng = _displayBusLocation ?? alignedBusLatLng;
            _evaluateStopAlerts(
              busLocation: displayedBusLatLng,
              routePoints: _routePolylines.expand((p) => p.points).toList(),
            );
            final etaResult = _buildEta(
              now: DateTime.now(),
              scheduledStopTimeRaw: scheduledTime,
              busLocation: displayedBusLatLng,
              stopLocation: stopLatLng,
              speedKmh: speed,
            );

            final markers = <Marker>[
              // Stop markers with names
              ..._routeStops.map((stop) {
                final isTarget = stop.stopId == widget.targetStopId;
                return Marker(
                  point: stop.location,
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
                          color: isTarget ? Colors.green.shade700 : Colors.black87,
                          borderRadius: BorderRadius.circular(8),
                          boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 4, offset: Offset(0, 2))],
                        ),
                        child: Text(
                          stop.name,
                          style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold),
                          textAlign: TextAlign.center,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Container(
                        width: isTarget ? 16 : 12,
                        height: isTarget ? 16 : 12,
                        decoration: BoxDecoration(
                          color: isTarget ? Colors.green : Colors.white,
                          border: Border.all(color: isTarget ? Colors.white : Colors.black87, width: 2),
                          shape: BoxShape.circle,
                          boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 2)],
                        ),
                      ),
                    ],
                  ),
                );
              }),
              
              
              // Bus location marker with name label on top
              Marker(
                point: displayedBusLatLng,
                rotate: true,
                width: 120,
                height: 100,
                alignment: Alignment.center,
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    // Bus name label strictly on top
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(
                        color: const Color(0xFF2563EB),
                        borderRadius: BorderRadius.circular(10),
                        boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 6, offset: Offset(0, 2))],
                      ),
                      child: Text(
                        (widget.busNumber ?? widget.busId).toUpperCase(),
                        style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: 0.5),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const SizedBox(height: 3),
                    // Navigation arrow
                    Stack(
                      alignment: Alignment.center,
                      children: [
                        Container(
                          width: 50,
                          height: 50,
                          decoration: const BoxDecoration(
                            color: Color(0xAAFFFFFF),
                            shape: BoxShape.circle,
                          ),
                        ),
                        Transform.rotate(
                          angle: heading * (pi / 180),
                          child: Container(
                            width: 40,
                            height: 40,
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
                              size: 26,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              if (stopLatLng != null)
                Marker(
                  point: stopLatLng,
                  rotate: true,
                  width: 48,
                  height: 48,
                  child: Tooltip(
                    message: (stopName == null || stopName.isEmpty)
                        ? 'Your stop'
                        : 'Stop: ' + stopName,
                    child: const Icon(Icons.location_on, color: Colors.blue, size: 36),
                  ),
                ),
            ];

            return Stack(
              children: [
                // Full-screen map
                ClipRRect(
                  borderRadius: BorderRadius.zero,
                  child: FlutterMap(
                    mapController: _mapController ??= MapController(),
                    options: MapOptions(
                      initialCenter: alignedBusLatLng,
                      initialZoom: 15,
                      onPositionChanged: (position, hasGesture) {
                        if (hasGesture && mounted) {
                          // User panned manually — disable auto-follow like Google Maps
                          if (_isFollowMode) {
                            setState(() => _isFollowMode = false);
                          }
                          // Track rotation for compass widget
                          setState(() => _mapRotation = -(position.rotation ?? 0));
                        }
                      },
                      onMapReady: () {
                        _isMapReady = true;
                        if (_routeStops.isNotEmpty) {
                          Future.delayed(const Duration(milliseconds: 300), () {
                            _fitMapToShowAllStops(_routeStops.map((s) => s.location).toList());
                          });
                        }
                      },
                    ),
                    children: [
                      TileLayer(
                        urlTemplate: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
                        retinaMode: true,
                        userAgentPackageName: 'com.schoolgate.app',
                      ),
                      PolylineLayer(polylines: routeDisplayPolylines),
                      MarkerLayer(
                        markers: [
                          ...markers,
                          ...routeTurnMarkers,
                        ],
                      ),
                    ],
                  ),
                ),

                // Loading indicator
                if (_routePolylinesLoading)
                  const Positioned(
                    top: 16,
                    left: 16,
                    right: 16,
                    child: LinearProgressIndicator(minHeight: 3),
                  ),

                // Compass (top-right) — tap to reset north, always visible
                Positioned(
                  top: 16,
                  right: 16,
                  child: Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      boxShadow: const [
                        BoxShadow(color: Color(0x33000000), blurRadius: 8, offset: Offset(0, 2)),
                      ],
                    ),
                    child: Material(
                      color: Colors.transparent,
                      child: InkWell(
                        onTap: () {
                          if (_isMapReady) _mapController?.rotate(0);
                          setState(() => _mapRotation = 0);
                        },
                        customBorder: const CircleBorder(),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Transform.rotate(
                            angle: (-_mapRotation) * (pi / 180),
                            child: const Icon(Icons.navigation, color: Color(0xFF2563EB), size: 24),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),

                // Top-Left Back Button
                if (Navigator.canPop(context))
                  Positioned(
                    top: 50,
                    left: 20,
                    child: GestureDetector(
                      onTap: () {
                        Navigator.pop(context);
                      },
                      child: Container(
                        width: 44, height: 44,
                        decoration: const BoxDecoration(
                          color: Colors.white, 
                          shape: BoxShape.circle, 
                          boxShadow: [BoxShadow(color: Colors.black12, blurRadius: 10, offset: Offset(0, 5))]
                        ),
                        alignment: Alignment.center,
                        child: const Icon(Icons.arrow_back, color: Colors.black, size: 24),
                      ),
                    ),
                  ),

                // Top Center LIVE Badge
                Positioned(
                  top: 50,
                  left: 0, right: 0,
                  child: IgnorePointer(
                    child: Center(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                        decoration: BoxDecoration(
                          color: Colors.white, 
                          borderRadius: BorderRadius.circular(20), 
                          boxShadow: const [BoxShadow(color: Colors.black12, blurRadius: 10, offset: Offset(0, 5))]
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(width: 8, height: 8, decoration: const BoxDecoration(color: Colors.red, shape: BoxShape.circle)),
                            const SizedBox(width: 8),
                            const Text('LIVE TRACKING', style: TextStyle(color: Colors.red, fontWeight: FontWeight.w900, fontSize: 13, letterSpacing: 1)),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),

                // Draggable Bottom Sheet overlay
                _buildTrackingSheet(displayedBusLatLng, etaResult, speed),
              ],
            );
          },
        );
      },
    );
  }

  Widget _buildTrackingSheet(latlng.LatLng targetLocation, _EtaResult eta, double? speed) {
    return Positioned(
      bottom: 30,
      left: 20,
      right: 20,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          // Recenter FAB
          if (!_isFollowMode)
            GestureDetector(
              onTap: () {
                _animateRecenterTo(targetLocation, zoom: 16, enableFollow: true, heading: _derivedHeading);
              },
              child: Container(
                width: 50, height: 50,
                margin: const EdgeInsets.only(bottom: 20),
                decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: [BoxShadow(color: Colors.black26, blurRadius: 10, offset: Offset(0, 5))]),
                child: const Icon(Icons.my_location, color: Color(0xFF2563EB), size: 24),
              ),
            ),
          
          // Modern Clean Tracking Card
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(24),
              boxShadow: const [
                BoxShadow(color: Colors.black26, blurRadius: 20, offset: Offset(0, 10)),
              ],
            ),
            child: Column(
              children: [
                // Bus info header
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Bus ${(widget.busNumber ?? widget.busId).toUpperCase()}',
                          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: Colors.black87),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            Container(width: 8, height: 8, decoration: const BoxDecoration(color: Colors.green, shape: BoxShape.circle)),
                            const SizedBox(width: 6),
                            const Text('On Route', style: TextStyle(color: Colors.green, fontWeight: FontWeight.w700)),
                          ],
                        ),
                      ],
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFE8F5E9),
                        borderRadius: BorderRadius.circular(16),
                      ),
                      child: Column(
                        children: [
                          Text(
                            eta.etaLabel,
                            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: Color(0xFF00C853)),
                          ),
                          const Text('to your stop', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Colors.grey)),
                        ],
                      ),
                    ),
                  ],
                ),
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 15),
                  child: Divider(color: Color(0xFFEEEEEE), thickness: 1),
                ),
                // Driver info footer
                Row(
                  children: [
                    Container(
                      width: 45, height: 45,
                      decoration: BoxDecoration(
                        color: const Color(0xFFF0F0F0),
                        borderRadius: BorderRadius.circular(12),
                        image: const DecorationImage(image: AssetImage('assets/profile_placeholder.png'), fit: BoxFit.cover),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(widget.driverName ?? 'Unknown Driver', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800)),
                          const SizedBox(height: 2),
                          Text('Driver ${widget.driverPhone != null && widget.driverPhone!.isNotEmpty ? "• " + widget.driverPhone! : ""}', style: const TextStyle(fontSize: 12, color: Colors.grey, fontWeight: FontWeight.w600)),
                        ],
                      ),
                    ),
                    /*
                    GestureDetector(
                      onTap: () {},
                      child: Container(
                        width: 40, height: 40,
                        decoration: const BoxDecoration(color: Color(0xFFF0F9FF), shape: BoxShape.circle),
                        child: const Icon(Icons.phone, color: Color(0xFF0284C7), size: 18),
                      ),
                    ),
                    */
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  _EtaResult _buildEta({
    required DateTime now,
    required String? scheduledStopTimeRaw,
    required latlng.LatLng busLocation,
    required latlng.LatLng? stopLocation,
    required double? speedKmh,
  }) {
    if (scheduledStopTimeRaw == null) {
      return _speedBasedEta(stopLocation: stopLocation, busLocation: busLocation, speedKmh: speedKmh)
          .copyWith(modeLabel: 'Live speed (no schedule)');
    }
    final scheduledTime = _parseScheduledTime(now, scheduledStopTimeRaw);
    if (scheduledTime == null) {
      return _speedBasedEta(stopLocation: stopLocation, busLocation: busLocation, speedKmh: speedKmh)
          .copyWith(modeLabel: 'Live speed (no schedule)');
    }
    final scheduledMinutesLeft = scheduledTime.difference(now).inMinutes;
    final delayMinutes = now.isAfter(scheduledTime) ? now.difference(scheduledTime).inMinutes : 0;
    const delayThresholdMinutes = 2;
    if (delayMinutes >= delayThresholdMinutes) {
      final liveEta = _speedBasedEta(
        stopLocation: stopLocation,
        busLocation: busLocation,
        speedKmh: speedKmh,
      );
      return liveEta.copyWith(
        modeLabel: 'Live speed (delayed by ${delayMinutes}m)',
      );
    }
    final safeMinutes = scheduledMinutesLeft < 0 ? 0 : scheduledMinutesLeft;
    return _EtaResult(
      etaLabel: safeMinutes == 0 ? 'Arriving now' : '$safeMinutes min',
      modeLabel: 'Scheduled stop time',
    );
  }

  _EtaResult _speedBasedEta({
    required latlng.LatLng? stopLocation,
    required latlng.LatLng busLocation,
    required double? speedKmh,
  }) {
    if (stopLocation == null) {
      return const _EtaResult(
        etaLabel: 'Unknown',
        modeLabel: 'Need stop location',
      );
    }

    final distanceKm = _distanceKm(busLocation.latitude, busLocation.longitude, stopLocation.latitude, stopLocation.longitude);
    final usableSpeed = (speedKmh != null && speedKmh > 3) ? speedKmh : 20.0;
    final etaMinutes = ((distanceKm / usableSpeed) * 60).ceil();

    if (etaMinutes <= 0) {
      return const _EtaResult(
        etaLabel: 'Arriving now',
        modeLabel: 'Live speed',
      );
    }

    return _EtaResult(
      etaLabel: '$etaMinutes min',
      modeLabel: speedKmh != null && speedKmh > 3
          ? 'Live speed'
          : 'Live speed (fallback avg)',
    );
  }

  DateTime? _parseScheduledTime(DateTime now, String? raw) {
    if (raw == null || raw.trim().isEmpty) {
      return null;
    }

    final value = raw.trim();
    final asDateTime = DateTime.tryParse(value);
    if (asDateTime != null) {
      return DateTime(now.year, now.month, now.day, asDateTime.hour, asDateTime.minute);
    }

    for (final pattern in const ['HH:mm', 'H:mm', 'hh:mm a', 'h:mm a']) {
      try {
        final parsed = DateFormat(pattern).parseStrict(value);
        return DateTime(now.year, now.month, now.day, parsed.hour, parsed.minute);
      } catch (_) {
        // Keep trying alternate patterns.
      }
    }
    return null;
  }

  double _distanceKm(double lat1, double lon1, double lat2, double lon2) {
    const earthRadiusKm = 6371.0;
    final dLat = _degToRad(lat2 - lat1);
    final dLon = _degToRad(lon2 - lon1);
    final a =
        (sin(dLat / 2) * sin(dLat / 2)) +
            cos(_degToRad(lat1)) * cos(_degToRad(lat2)) *
                (sin(dLon / 2) * sin(dLon / 2));
    final c = 2 * atan2(sqrt(a), sqrt(1 - a));
    return earthRadiusKm * c;
  }

  double _degToRad(double degree) => degree * (3.141592653589793 / 180.0);

  double? _toDouble(dynamic value) {
    if (value == null) {
      return null;
    }
    if (value is num) {
      return value.toDouble();
    }
    return double.tryParse(value.toString());
  }
}

class _RoutePolylineCacheEntry {
  final String signature;
  final List<Polyline> polylines;
  final List<_RouteStopView> stops;

  const _RoutePolylineCacheEntry({
    required this.signature,
    required this.polylines,
    required this.stops,
  });
}

class _RouteStopView {
  final String stopId;
  final int index;
  final String name;
  final String? time;
  final latlng.LatLng location;

  const _RouteStopView({
    required this.stopId,
    required this.index,
    required this.name,
    required this.time,
    required this.location,
  });
}

class _RouteProjectionResult {
  final latlng.LatLng point;
  final double distanceKm;
  final double progressKm;

  const _RouteProjectionResult({
    required this.point,
    required this.distanceKm,
    required this.progressKm,
  });
}

class _EtaResult {
  final String etaLabel;
  final String modeLabel;

  const _EtaResult({
    required this.etaLabel,
    required this.modeLabel,
  });

  _EtaResult copyWith({String? etaLabel, String? modeLabel}) {
    return _EtaResult(
      etaLabel: etaLabel ?? this.etaLabel,
      modeLabel: modeLabel ?? this.modeLabel,
    );
  }
}

