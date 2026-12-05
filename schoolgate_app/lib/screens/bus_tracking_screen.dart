import '../widgets/polyline_decoder.dart';
import '../utils/location_freshness.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:marquee/marquee.dart';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart' as latlng;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

class BusTrackingScreen extends StatefulWidget {
  final String? targetStudentId;
  final String? targetBusId;
  final bool compactMapOnly;
  final ValueChanged<String>? onBusNumberResolved;
  const BusTrackingScreen({Key? key, this.targetStudentId, this.targetBusId, this.compactMapOnly = false, this.onBusNumberResolved, this.onLocationStatus}) : super(key: key);

  /// Reports "Live bus location" or "Last updated …" for a host screen.
  final ValueChanged<String>? onLocationStatus;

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
      // Show the spinner (not the manual "Could not auto-assign" form) during
      // the first frame, before the cached/remote bus lookup starts.
      _loadingBusId = true;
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
    if (parentId == null || parentId.isEmpty) {
      setState(() {
        _loadingBusId = false;
        _showManualBusPicker = true;
      });
      return;
    }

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
          // BUG FIX: Normalize to lowercase so cached uppercase keys
          // (e.g. 'TN29DW7992') don't differ from live lowercase RTDB keys.
          _activeBusId = cachedBusId.toLowerCase();
          _resolvedBusNumber = cachedBusNumber ?? cachedBusId;
          widget.onBusNumberResolved?.call(_resolvedBusNumber!);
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
      widget.onBusNumberResolved?.call(result.$2);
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
      // Refresh UI with updated bus and stop info
      if (mounted) {
        setState(() {
          _activeBusId = result.$1;
          _resolvedBusNumber = result.$2;
          widget.onBusNumberResolved?.call(result.$2);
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
           _targetStopId = parentData['stopId']?.toString() ??
               parentData['assignedStopId']?.toString() ??
               parentData['pickupStopId']?.toString() ??
               parentData['pickupStop']?.toString() ??
               parentData['stop']?.toString();
           if (_targetStopId == null || _targetStopId!.isEmpty) {
             final sIds = <String>[];
             if (parentData['studentId'] != null) sIds.add(parentData['studentId'].toString());
             if (parentData['studentIds'] is List) {
               for (final sid in parentData['studentIds']) {
                 if (sid != null) sIds.add(sid.toString());
               }
             }
             for (final sid in sIds) {
               try {
                 final sDoc = await firebaseService.students.doc(sid).get();
                 if (sDoc.exists) {
                   final sData = sDoc.data() as Map<String, dynamic>?;
                   final sStop = sData?['stopId']?.toString() ??
                       sData?['assignedStopId']?.toString() ??
                       sData?['pickupStopId']?.toString() ??
                       sData?['pickupStop']?.toString() ??
                       sData?['stop']?.toString();
                   if (sStop != null && sStop.isNotEmpty) {
                     _targetStopId = sStop;
                     break;
                   }
                 }
               } catch (_) {}
             }
           }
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

      final busDoc = await firebaseService.buses.doc(resolvedBusId).get();
      final busData = busDoc.data() as Map<String, dynamic>?;

      // The record ID finds routes and drivers. The live-location stream works
      // out which location key to read from it.
      final activeBusId = resolvedBusId;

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
    
    final normalizedBusId = await firebaseService.resolveTrackedBusId(value);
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
    final Widget screen = Scaffold(
      backgroundColor: Theme.of(context).extension<AppPalette>()?.surface,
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
            compactMapOnly: widget.compactMapOnly,
            onLocationStatus: widget.onLocationStatus,
          ),
    );
    // The home-card preview leaves the status bar to its parent screen.
    if (widget.compactMapOnly || _activeBusId == null) return screen;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent),
      child: screen,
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
  final bool compactMapOnly;
  final ValueChanged<String>? onLocationStatus;

  const _LiveBusMap({
    required this.busId,
    this.busNumber,
    this.driverName,
    this.driverPhone,
    required this.parentId,
    this.targetStopId,
    this.compactMapOnly = false,
    this.onLocationStatus,
  });

  @override
  State<_LiveBusMap> createState() => _LiveBusMapState();
}

class _LiveBusMapState extends State<_LiveBusMap> with SingleTickerProviderStateMixin {
  AppPalette get p => context.palette;
  static final Map<String, _RoutePolylineCacheEntry> _routePolylineCache = {};
  static const Duration _motionTick = Duration(milliseconds: 16);
  static const double _stopAlertDistanceKm = 0.12;
  static const bool _trackingDebug = false;
  List<StreamSubscription<DocumentSnapshot>> _routeSubscriptions = [];
  Map<String, List<Polyline>> _activePolylinesMap = {};
  Map<String, List<_RouteStopView>> _activeStopsMap = {};
  Map<String, String> _activeRouteSignatures = {};
  final Map<String, String> _activeRouteNames = {};
  String _routeName = '';
  MapController? _mapController;
  final ValueNotifier<double> _trackingSheetExtent = ValueNotifier<double>(0.42);
  bool _hasInitializedTrackingSheetExtent = false;
  AnimationController? _sheetResizeController;
  Animation<double>? _sheetExtentAnimation;
  double? _expandedSheetExtentCache;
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
  bool _showAllStops = false;
  String? _approachZoomedForStopId;
  DateTime? _lastApproachZoomCheckAt;
  Timer? _recenterTimer;
  Timer? _busMarkerAnimationTimer;
  List<Polyline> _routePolylines = <Polyline>[];
  List<_RouteStopView> _routeStops = <_RouteStopView>[];
  bool _routePolylinesLoading = true;
  String? _activeRouteSignature;
  String _routeStatus = 'Loading route...';
  _RouteStopView? _selectedStop;
  double? _lastAlignedRouteProgressKm;
  latlng.LatLng? _lastAlignedRoutePoint;
  Stream<Map<String, dynamic>?>? _busLocationStream;
  Timer? _freshnessTimer;
  String? _reportedStatus;

  void _reportLocationStatus(String status) {
    if (widget.onLocationStatus == null || status == _reportedStatus) return;
    _reportedStatus = status;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) widget.onLocationStatus?.call(status);
    });
  }
  
  // Strict deduplication: track location fingerprint to prevent double-move
  String? _lastProcessedLocationFingerprint;
  int _packetIngestCount = 0; // Debug counter
  double _reverseHoldKm = 0;
  DateTime? _reverseHoldSince;
  int _progressDirection = 0; // 1 = forward, -1 = reverse, 0 = unknown
  double _progressDirectionScore = 0;
  Set<String> get _alertStopIds {
    if (widget.targetStopId != null && widget.targetStopId!.isNotEmpty) {
      final normalized = widget.targetStopId!.trim().toLowerCase();
      if (_routeStops.isNotEmpty) {
        final matched = _routeStops.where((s) =>
          s.stopId.trim().toLowerCase() == normalized ||
          s.name.trim().toLowerCase() == normalized
        ).map((s) => s.stopId).toSet();
        if (matched.isNotEmpty) return matched;
      }
      return {widget.targetStopId!};
    }
    final role = context.read<AuthService>().currentUser?.role;
    if (role == 'teacher' || role == 'parent') {
      return _routeStops.map((s) => s.stopId).toSet();
    }
    return {};
  }
  final Set<String> _alertedStopIds = <String>{};
  final Map<String, double> _stopProgressKmCache = <String, double>{};
  final Map<String, double?> _routeStopProjectionCache = <String, double?>{};
  double? _lastAlertCheckProgressKm;

  @override
  void initState() {
    super.initState();
    _trackingContextFuture = _createTrackingContextFuture();
    // Re-check the age even when no new location arrives.
    _freshnessTimer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (mounted) setState(() {});
    });
    // Run cache load in parallel — route sync starts after cache is primed
    Future.wait([
      _loadCachedBusLocation(),
    ]).then((_) {
      if (mounted) _initRoutePolylineSync();
    });
  }

  void _refreshBusLocationStream(FirebaseService firebaseService) {
    _busLocationStream = firebaseService.streamBusLocation(widget.busId);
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
      _routePolylines = <Polyline>[];
      _routeStops = <_RouteStopView>[];
      _routeStopProjectionCache.clear();
      _activePolylinesMap.clear();
      _activeStopsMap.clear();
      _activeRouteSignatures.clear();
      _routePolylinesLoading = true;
      _activeRouteSignature = null;
      _cachedBusLocationData = null;
      _lastBusLocation = null;
      _targetBusLocation = null;
      _lastIngestedPacketKey = null;
      _lastIngestedPacketAt = null;
      _lastProcessedLocationFingerprint = null; // Reset strict dedup on bus change
      _packetIngestCount = 0;
      _busLocationStream = null; // Will be re-created on next build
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
    _sheetResizeController?.dispose();
    _trackingSheetExtent.dispose();
    for (final sub in _routeSubscriptions) {
      sub.cancel();
    }
    _routeSubscriptions.clear();
    _freshnessTimer?.cancel();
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
      return;
    }

    var previousFrameAt = DateTime.now();
    _busMarkerAnimationTimer = Timer.periodic(_motionTick, (timer) {
      final display = _displayBusLocation;
      final target = _targetBusLocation;
      if (!mounted || display == null || target == null) {
        return;
      }

      final distanceKm = _distanceKm(
        display.latitude,
        display.longitude,
        target.latitude,
        target.longitude,
      );
      final frameAt = DateTime.now();
      final frameDeltaSeconds = (frameAt.difference(previousFrameAt).inMicroseconds / 1000000).clamp(0.0, 0.05);
      previousFrameAt = frameAt;

      if (distanceKm < 0.00002) {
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

      // Time-based exponential smoothing keeps the bus motion consistent even
      // when a frame is delayed or GPS packets arrive at uneven intervals.
      final alpha = 1 - exp(-frameDeltaSeconds / 0.22);

      final lat = display.latitude + (target.latitude - display.latitude) * alpha;
      final lng = display.longitude + (target.longitude - display.longitude) * alpha;
      final nextDisplay = latlng.LatLng(lat, lng);

      // Dynamically update heading based on the animation direction
      final moveDistKm = _distanceKm(display.latitude, display.longitude, lat, lng);
      if (moveDistKm > 0.000005) {
        final newHeading = _bearingDegrees(display, nextDisplay);
        _derivedHeading = _smoothHeading(_derivedHeading, newHeading, factor: 0.4);
      }

      setState(() => _displayBusLocation = nextDisplay);
      _maybeFollowBus(nextDisplay);
    });
  }

  latlng.LatLng _predictedTargetLocation({required latlng.LatLng baseTarget}) {
    // Deprecated: velocity-based extrapolation caused backwards jumps when GPS packets arrived out of order.
    // We now just return the base target to ensure strictly forward-moving interpolation.
    return baseTarget;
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
        _routePolylines = <Polyline>[];
        _routeStops = <_RouteStopView>[];
        _routeStopProjectionCache.clear();
        _activePolylinesMap.clear();
        _activeStopsMap.clear();
        _activeRouteSignatures.clear();
        _activeRouteNames.clear();
        _routeName = '';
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
          _activeRouteNames.remove(routeId);
          _refreshCombinedRouteState();
          return;
        }

        final routeData = snapshot.data() as Map<String, dynamic>?;
        final signature = _routeSignature(routeData);
        final routeName = _firstRouteName(routeData);
        if (_activeRouteSignatures[routeId] == signature && _activePolylinesMap.containsKey(routeId)) {
          if (routeName.isNotEmpty && _activeRouteNames[routeId] != routeName) {
            _activeRouteNames[routeId] = routeName;
            _refreshCombinedRouteState();
          }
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
        if (routeName.isNotEmpty) _activeRouteNames[routeId] = routeName;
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
      _routeStopProjectionCache.clear();
      final routeNames = _activeRouteNames.values.where((name) => name.trim().isNotEmpty).toList();
      _routeName = routeNames.isEmpty ? '' : routeNames.first;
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
    return '$updatedAt|$metricsUpdatedAt|$pointCount|${_firstRouteName(routeData)}|$encoded';
  }

  String _firstRouteName(Map<String, dynamic>? routeData) {
    if (routeData == null) return '';
    for (final key in ['routeName', 'name', 'routeTitle', 'title', 'route', 'displayName']) {
      final name = routeData[key]?.toString().trim();
      if (name != null && name.isNotEmpty) return name;
    }
    return '';
  }

  static const List<Color> _routeColors = [
    Color(0xFFFA5A05), // Brand orange
    Color(0xFF7251B5), // Violet
    Color(0xFF159D91), // Teal
    Color(0xFFE07A43), // Warm orange
    Color(0xFFD95768), // Rose
  ];

  List<Polyline> _buildStyledPolylines(String encodedPolyline, [int colorIndex = 0]) {
    if (encodedPolyline.isEmpty) {
      return <Polyline>[];
    }

    final points = decodePolyline(encodedPolyline);
    if (points.isEmpty) {
      return <Polyline>[];
    }

    return _buildRouteLineLayers(points, _routeColors[colorIndex % _routeColors.length]);
  }

  List<Polyline> _buildRouteLineLayers(List<latlng.LatLng> points, Color routeColor) => [
        // A white halo separates the route from busy map details, with a
        // charcoal casing keeping it legible over light and dark roads.
        Polyline(
          points: points,
          color: const Color(0xEFFFFFFF),
          strokeWidth: 11,
        ),
        Polyline(
          points: points,
          color: const Color(0xE61A1D1E),
          strokeWidth: 8,
        ),
        Polyline(
          points: points,
          color: routeColor,
          strokeWidth: 5,
        ),
      ];

  List<Polyline> _buildNavigationPolylines({
    required List<latlng.LatLng> routePoints,
  }) {
    if (routePoints.length < 2) {
      return <Polyline>[];
    }
    return _buildRouteLineLayers(routePoints, const Color(0xFFFA5A05));
  }

  List<List<latlng.LatLng>> _buildTurnHighlightSegments(List<latlng.LatLng> points) {
    return <List<latlng.LatLng>>[];
  }

  List<Marker> _buildTurnPointMarkers(List<latlng.LatLng> points) {
    if (points.length < 3) {
      return <Marker>[];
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
    // 1. Prefer the native device heading from the Firebase packet if available
    final rawHeading = _toDouble(locationData['heading']);
    if (rawHeading != null && rawHeading >= 0) {
      _derivedHeading = _smoothHeading(_derivedHeading, rawHeading, factor: 0.2);
      _lastBusLocation = currentLocation;
      return _derivedHeading;
    }

    // 2. Fallback to manually deriving heading from GPS point changes
    final previousHeading = _derivedHeading;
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
    final targetCenter = _mapCenterForVisibleLocation(target, zoom: targetZoom);
    // Target rotation = negative heading so map "rotates under" bus
    // Keep the map north-up in both the embedded card and full tracking page.
    const targetRotation = 0.0;
    const steps = 10;
    var tick = 0;

    _recenterTimer = Timer.periodic(const Duration(milliseconds: 16), (timer) {
      tick += 1;
      final t = (tick / steps).clamp(0.0, 1.0);
      final eased = Curves.easeOutCubic.transform(t);

      final lat = start.latitude + (targetCenter.latitude - start.latitude) * eased;
      final lng = start.longitude + (targetCenter.longitude - start.longitude) * eased;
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
    _maybeZoomNearUpcomingStop(busLatLng);
    final camera = _mapController!.camera;
    final markerPoint = camera.latLngToScreenPoint(busLatLng);
    final desiredY = camera.nonRotatedSize.y / 2;
    final markerDriftPixels = sqrt(
      pow(markerPoint.x - camera.nonRotatedSize.x / 2, 2) +
      pow(markerPoint.y - desiredY, 2),
    );

    // Smoothly follow bus position
    if (markerDriftPixels > 10) {
      _animateRecenterTo(
        busLatLng,
        zoom: max(_mapController!.camera.zoom, 16.0),
        enableFollow: true,
        heading: null,
      );
    } else if (_isFollowMode) {
      // Even if position hasn't drifted far, keep rotation locked to heading
      final currentRot = _mapController!.camera.rotation;
      const targetRot = 0.0;
      final rotDiff = ((targetRot - currentRot + 540) % 360) - 180;
      if (rotDiff.abs() > 1.5) {
        final smoothRot = currentRot + rotDiff * 0.25;
        _mapController!.rotate(smoothRot);
        _mapRotation = smoothRot;
      }
    }
  }

  latlng.LatLng _mapCenterForVisibleLocation(latlng.LatLng location, {double? zoom}) {
    return location;
  }

  void _animateSheetTo(double extent) {
    final controller = _sheetResizeController ??= AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 220),
    )..addListener(() {
        final animation = _sheetExtentAnimation;
        if (animation != null && mounted) _trackingSheetExtent.value = animation.value;
      });
    controller.stop();
    _sheetExtentAnimation = Tween<double>(
      begin: _trackingSheetExtent.value,
      end: extent,
    ).animate(CurvedAnimation(
      parent: controller,
      curve: Curves.easeOutCubic,
    ));
    controller.forward(from: 0);
  }

  void _maybeZoomNearUpcomingStop(latlng.LatLng busLocation) {
    final now = DateTime.now();
    final lastCheck = _lastApproachZoomCheckAt;
    if (lastCheck != null && now.difference(lastCheck) < const Duration(milliseconds: 400)) return;
    _lastApproachZoomCheckAt = now;
    if (_routeStops.isEmpty || _mapController == null) return;

    _RouteStopView? stopToApproach;
    final selectedId = widget.targetStopId?.trim().toLowerCase();
    if (selectedId != null && selectedId.isNotEmpty) {
      for (final stop in _routeStops) {
        if (stop.stopId.trim().toLowerCase() == selectedId || stop.name.trim().toLowerCase() == selectedId) {
          stopToApproach = stop;
          break;
        }
      }
    }

    // Without a selected pickup, use the closest stop that has not yet been reached.
    if (stopToApproach == null) {
      var nearestDistance = double.infinity;
      for (final stop in _routeStops) {
        final distance = _distanceKm(
          busLocation.latitude,
          busLocation.longitude,
          stop.location.latitude,
          stop.location.longitude,
        );
        if (distance > 0.05 && distance < nearestDistance) {
          nearestDistance = distance;
          stopToApproach = stop;
        }
      }
    }

    if (stopToApproach == null || stopToApproach.stopId == _approachZoomedForStopId) return;
    final distanceToStop = _distanceKm(
      busLocation.latitude,
      busLocation.longitude,
      stopToApproach.location.latitude,
      stopToApproach.location.longitude,
    );
    if (distanceToStop > 0.5) return;

    _approachZoomedForStopId = stopToApproach.stopId;
    _animateRecenterTo(busLocation, zoom: 17, enableFollow: true);
  }

  _RouteStopView? _primaryRouteStop(latlng.LatLng busLocation) {
    final selectedId = widget.targetStopId?.trim().toLowerCase();
    if (selectedId != null && selectedId.isNotEmpty) {
      for (final stop in _routeStops) {
        if (stop.stopId.trim().toLowerCase() == selectedId || stop.name.trim().toLowerCase() == selectedId) {
          return stop;
        }
      }
    }

    _RouteStopView? nearest;
    var nearestDistance = double.infinity;
    for (final stop in _routeStops) {
      final distance = _distanceKm(
        busLocation.latitude,
        busLocation.longitude,
        stop.location.latitude,
        stop.location.longitude,
      );
      if (distance > 0.05 && distance < nearestDistance) {
        nearest = stop;
        nearestDistance = distance;
      }
    }
    return nearest ?? (_routeStops.isEmpty ? null : _routeStops.first);
  }

  List<latlng.LatLng> get _routeProgressPoints {
    for (final polyline in _routePolylines) {
      if (polyline.points.length > 1 && polyline.strokeWidth == 5) {
        return polyline.points;
      }
    }
    return _routePolylines.isEmpty ? [] : _routePolylines.first.points;
  }

  double? _routeProgressForPoint(latlng.LatLng point) =>
      _projectPointToRouteWithProgress(point, _routeProgressPoints)?.progressKm;

  double? _routeProgressForStop(_RouteStopView stop) {
    if (_routeStopProjectionCache.containsKey(stop.stopId)) {
      return _routeStopProjectionCache[stop.stopId];
    }
    final progress = _routeProgressForPoint(stop.location);
    _routeStopProjectionCache[stop.stopId] = progress;
    return progress;
  }

  List<_RouteStopView> _upcomingStops(latlng.LatLng busLocation) {
    if (_routeStops.isEmpty) return [];
    final busProgress = _lastAlignedRouteProgressKm ?? _routeProgressForPoint(busLocation);
    if (busProgress == null || _routeProgressPoints.length < 2) {
      final nearest = _primaryRouteStop(busLocation);
      final start = nearest?.index ?? 0;
      return _routeStops.where((stop) => stop.index >= start).toList()
        ..sort((a, b) => a.index.compareTo(b.index));
    }

    final progressByStop = <_RouteStopView, double>{};
    for (final stop in _routeStops) {
      final progress = _routeProgressForStop(stop);
      if (progress != null) progressByStop[stop] = progress;
    }
    final ordered = _routeStops.where(progressByStop.containsKey).toList()
      ..sort((a, b) => a.index.compareTo(b.index));
    if (ordered.isEmpty) return _routeStops;

    return ordered.where((stop) => progressByStop[stop]! > busProgress + 0.035).toList();
  }

  _RouteStopView? _assignedRouteStop(latlng.LatLng? assignedLocation) {
    final targetId = widget.targetStopId?.trim().toLowerCase();
    for (final stop in _routeStops) {
      if (targetId != null && targetId.isNotEmpty &&
          (stop.stopId.trim().toLowerCase() == targetId || stop.name.trim().toLowerCase() == targetId)) {
        return stop;
      }
      if (assignedLocation != null && _distanceKm(
            stop.location.latitude, stop.location.longitude,
            assignedLocation.latitude, assignedLocation.longitude,
          ) < 0.05) {
        return stop;
      }
    }
    return null;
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
    final busLocation = _displayBusLocation;
    final stopEta = busLocation == null
        ? null
        : _buildEta(
            busLocation: busLocation,
            stopLocation: stop.location,
            speedKmh: _lastKnownSpeedKmh,
          );
    showDialog(
      context: context,
      builder: (BuildContext context) {
        return AlertDialog(
          title: Text(stop.name),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (_routeName.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Row(
                    children: [
                      const Icon(Icons.route_rounded, size: 16, color: Color(0xFFFA5A05)),
                      const SizedBox(width: 8),
                      Expanded(child: Text(_routeName, maxLines: 2, overflow: TextOverflow.ellipsis)),
                    ],
                  ),
                ),
              if (stopEta != null)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Row(
                    children: [
                      const Icon(Icons.directions_bus_rounded, size: 16, color: Color(0xFFFA5A05)),
                      const SizedBox(width: 8),
                      Text('Bus arrival: ${stopEta.etaLabel}'),
                    ],
                  ),
                ),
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

    // Cache the stream — recreating it on every build causes rapid ConnectionState.waiting loops.
    _busLocationStream ??= firebaseService.streamBusLocation(widget.busId);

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
        final stopLatLng = (stopLat != null && stopLng != null)
            ? latlng.LatLng(stopLat, stopLng)
            : null;

        return StreamBuilder<Map<String, dynamic>?>(
          stream: _busLocationStream,
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return const Center(child: Text('Failed to load live bus location.'));
            }
            if (snapshot.connectionState == ConnectionState.waiting) {
              if (_cachedBusLocationData == null) {
                return const Center(child: CircularProgressIndicator());
              }
            }

            final raw = snapshot.data;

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
                data = cached;
              } else {
                _reportLocationStatus('Waiting for live location');
                return const Center(child: Text('Waiting for fresh live location...'));
              }
            } else {
              _reportLocationStatus('No live location yet');
              return const Center(child: Text('No live location data yet.'));
            }

            final latitude = _toDouble(data['latitude']);
            final longitude = _toDouble(data['longitude']);
            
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
            _reportLocationStatus(locationStatusText(packetAt, DateTime.now()));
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
            final upcomingStops = _upcomingStops(displayedBusLatLng);
            final nextRouteStop = upcomingStops.isEmpty ? null : upcomingStops.first;
            final assignedRouteStop = _assignedRouteStop(stopLatLng);
            final arrivalStop = assignedRouteStop ?? nextRouteStop;
            final arrivalLocation = arrivalStop?.location ?? stopLatLng;
            final arrivalDistanceKm = arrivalLocation == null ? null : _distanceKm(
              displayedBusLatLng.latitude, displayedBusLatLng.longitude,
              arrivalLocation.latitude, arrivalLocation.longitude,
            );
            final busRouteProgress = _lastAlignedRouteProgressKm ?? _routeProgressForPoint(displayedBusLatLng);
            final arrivalRouteProgress = arrivalLocation == null ? null : _routeProgressForPoint(arrivalLocation);
            final arrivalRouteDistanceKm = busRouteProgress != null && arrivalRouteProgress != null &&
                    arrivalRouteProgress > busRouteProgress + 0.01
                ? arrivalRouteProgress - busRouteProgress
                : null;
            final isBoardNow = arrivalDistanceKm != null && arrivalDistanceKm <= 0.06 &&
                (arrivalRouteDistanceKm == null || arrivalRouteDistanceKm <= 0.1);
            final stopsAhead = arrivalStop == null || nextRouteStop == null
                ? upcomingStops.length
                : max(0, arrivalStop.index - nextRouteStop.index + 1);
            _evaluateStopAlerts(
              busLocation: displayedBusLatLng,
              routePoints: _routePolylines.expand((p) => p.points).toList(),
            );
            final etaResult = _buildEta(
              busLocation: displayedBusLatLng,
              stopLocation: arrivalLocation,
              speedKmh: speed,
              alongRouteDistanceKm: arrivalRouteDistanceKm,
            );

            final targetStopAlreadyOnRoute = stopLatLng != null && _routeStops.any((stop) =>
                _distanceKm(stop.location.latitude, stop.location.longitude, stopLatLng.latitude, stopLatLng.longitude) < 0.05);
            final primaryRouteStop = _primaryRouteStop(displayedBusLatLng);

            final markers = <Marker>[
              // ── STOP MARKERS (Google Maps style dark roundels) ──────────────────────
              ..._routeStops
                  .where((stop) => _showAllStops || stop.stopId == primaryRouteStop?.stopId)
                  .toList()
                  .asMap()
                  .entries
                  .map((entry) {
                final idx = entry.key;
                final stop = entry.value;
                final targetStopId = widget.targetStopId?.trim().toLowerCase();
                final isTarget = targetStopId != null &&
                    (stop.stopId.trim().toLowerCase() == targetStopId || stop.name.trim().toLowerCase() == targetStopId);
                // Determine if this stop is already "passed" by the bus
                final stopDistKm = _routePolylines.isEmpty
                    ? null
                    : _distanceKm(
                        displayedBusLatLng.latitude,
                        displayedBusLatLng.longitude,
                        stop.location.latitude,
                        stop.location.longitude,
                      );
                // A stop is considered "passed" if bus is within 80m of it or has gone past it
                final isPassed = stopDistKm != null && stopDistKm < 0.08;

                final showLabel = isTarget || stop.stopId == primaryRouteStop?.stopId || (widget.targetStopId == null && idx == 0);
                return Marker(
                  point: stop.location,
                  rotate: false,
                  width: showLabel ? 132 : 44,
                  height: showLabel ? 88 : 50,
                  alignment: Alignment.bottomCenter,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onLongPress: () {
                      HapticFeedback.selectionClick();
                      _showStopDetails(stop);
                    },
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                      if (showLabel)
                        Container(
                          constraints: const BoxConstraints(maxWidth: 126),
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 5),
                          decoration: BoxDecoration(
                            color: Colors.white,
                            borderRadius: BorderRadius.circular(20),
                            boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 6, offset: Offset(0, 2))],
                          ),
                          child: Text(
                            stop.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: Color(0xFF1A1D1E), fontSize: 13, fontWeight: FontWeight.w700),
                          ),
                        ),
                      if (showLabel) const SizedBox(height: 5),
                      Container(
                        width: isTarget ? 42 : 30,
                        height: isTarget ? 46 : 32,
                        decoration: BoxDecoration(
                          color: isPassed ? const Color(0xFF9AA0A6) : const Color(0xFF242426),
                          borderRadius: BorderRadius.circular(isTarget ? 13 : 11),
                          border: Border.all(color: Colors.white, width: 2),
                          boxShadow: const [BoxShadow(color: Colors.black38, blurRadius: 7, offset: Offset(0, 3))],
                        ),
                        child: Icon(
                          Icons.directions_bus_filled_rounded,
                          color: isPassed ? Colors.white : const Color(0xFFFF7A33),
                          size: isTarget ? 25 : 18,
                        ),
                      ),
                      ],
                    ),
                  ),
                );
              }),
              
              // ── LIVE BUS MARKER (user supplied bus logo) ─────────────────────────
              Marker(
                point: displayedBusLatLng,
                rotate: false,
                width: 72,
                height: 100,
                alignment: Alignment.center,
                child: Transform.rotate(
                  angle: heading * (pi / 180),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Transform.rotate(
                        angle: pi,
                        child: const CustomPaint(
                          size: Size(26, 18),
                          painter: _BusDirectionArrowPainter(),
                        ),
                      ),
                      RepaintBoundary(
                        child: Image.asset(
                          'assets/images/bus_marker_body.png',
                          width: 68,
                          height: 82,
                          fit: BoxFit.cover,
                          alignment: Alignment.center,
                          filterQuality: FilterQuality.high,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              // ── TARGET STOP (selected school bus stop) ───────────────────────────
              if (stopLatLng != null && !targetStopAlreadyOnRoute)
                Marker(
                  point: stopLatLng,
                  rotate: false,
                  width: 48,
                  height: 56,
                  alignment: Alignment.bottomCenter,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 42,
                        height: 42,
                        decoration: BoxDecoration(
                          color: const Color(0xFF242426),
                          borderRadius: BorderRadius.circular(13),
                          boxShadow: [
                            BoxShadow(
                              color: const Color(0xFF242426).withOpacity(0.4),
                              blurRadius: 10,
                              spreadRadius: 2,
                            ),
                          ],
                          border: Border.all(color: Colors.white, width: 2.5),
                        ),
                        child: const Icon(Icons.directions_bus_filled_rounded, color: Color(0xFFFF7A33), size: 23),
                      ),
                      Container(
                        width: 3,
                        height: 10,
                      color: const Color(0xFF242426),
                      ),
                    ],
                  ),
                ),
            ];

            if (widget.compactMapOnly) {
              return FlutterMap(
                mapController: _mapController ??= MapController(),
                options: MapOptions(
                  initialCenter: alignedBusLatLng,
                  initialZoom: 15,
                  maxZoom: 17,
                  // Embedded in the scrolling home page: one-finger drags must
                  // scroll the page, so only pinch / double-tap zoom here.
                  interactionOptions: const InteractionOptions(
                    flags: InteractiveFlag.pinchZoom | InteractiveFlag.doubleTapZoom,
                  ),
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
                    urlTemplate: 'https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
                    subdomains: const ['mt0', 'mt1', 'mt2', 'mt3'],
                    userAgentPackageName: 'com.schoolgate.app',
                    tileProvider: NetworkTileProvider(),
                  ),
                  PolylineLayer(polylines: routeDisplayPolylines),
                  MarkerLayer(markers: [...markers, ...routeTurnMarkers]),
                  const RichAttributionWidget(
                    alignment: AttributionAlignment.bottomRight,
                    showFlutterMapAttribution: false,
                    attributions: [TextSourceAttribution('© Google')],
                  ),
                ],
              );
            }

            return LayoutBuilder(
              builder: (context, constraints) {
                final fullHeight = constraints.maxHeight;
                final collapsedSheetExtent =
                    (400 / max(1.0, fullHeight)).clamp(0.32, 0.62).toDouble();
                if (!_hasInitializedTrackingSheetExtent) {
                  _trackingSheetExtent.value = collapsedSheetExtent;
                  _hasInitializedTrackingSheetExtent = true;
                }
                return Stack(
                  children: [
                    // Keep all map layers inside the space above the sheet.
                    AnimatedBuilder(
                      animation: _trackingSheetExtent,
                      builder: (context, child) {
                        final extent = _trackingSheetExtent.value;
                        return Positioned(
                          top: 0,
                          left: 0,
                          right: 0,
                          height: fullHeight * (1 - extent),
                          child: ClipRect(
                            child: FlutterMap(
                    mapController: _mapController ??= MapController(),
                    options: MapOptions(
                      initialCenter: alignedBusLatLng,
                      initialZoom: 15,
                      maxZoom: 17,
                      interactionOptions: const InteractionOptions(
                        flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
                      ),
                      onPositionChanged: (position, hasGesture) {
                        // User panned manually — disable auto-follow like Google Maps.
                        // Rotation is disabled on this map, so only rebuild when
                        // follow mode actually changes (not on every pan frame).
                        if (hasGesture && mounted && _isFollowMode) {
                          setState(() => _isFollowMode = false);
                        }
                      },
                      onMapReady: () {
                        _isMapReady = true;
                        WidgetsBinding.instance.addPostFrameCallback((_) {
                          if (!mounted || !_isMapReady || _mapController == null) return;
                          final busLocation = _displayBusLocation ?? alignedBusLatLng;
                          _mapController!.move(
                            _mapCenterForVisibleLocation(busLocation),
                            max(_mapController!.camera.zoom, 16),
                          );
                        });
                      },
                    ),
                    children: [
                      TileLayer(
                        urlTemplate: 'https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',
                        subdomains: const ['mt0', 'mt1', 'mt2', 'mt3'],
                        userAgentPackageName: 'com.schoolgate.app',
                        tileProvider: NetworkTileProvider(),
                      ),
                      PolylineLayer(polylines: routeDisplayPolylines),
                      MarkerLayer(
                        markers: [
                          ...markers,
                          ...routeTurnMarkers,
                        ],
                      ),
                      const RichAttributionWidget(
                        alignment: AttributionAlignment.bottomRight,
                        showFlutterMapAttribution: false,
                        attributions: [TextSourceAttribution('© Google')],
                      ),
                    ],
                            ),
                          ),
                        );
                      },
                    ),

                // Loading indicator
                if (_routePolylinesLoading)
                  const Positioned(
                    top: 16,
                    left: 16,
                    right: 16,
                    child: LinearProgressIndicator(minHeight: 3),
                  ),

                // Stops toggle (dark pill, matching the supplied reference).
                Positioned(
                  top: 52,
                  left: 16,
                  child: GestureDetector(
                    onTap: () {
                      HapticFeedback.selectionClick();
                      setState(() => _showAllStops = !_showAllStops);
                    },
                    child: Container(
                      width: 116,
                      height: 42,
                      padding: const EdgeInsets.symmetric(horizontal: 13),
                      decoration: BoxDecoration(
                        color: const Color(0xFF343434),
                        borderRadius: BorderRadius.circular(24),
                        boxShadow: const [BoxShadow(color: Colors.black26, blurRadius: 8, offset: Offset(0, 3))],
                      ),
                      child: Row(
                        children: [
                          const Text('Stops', style: TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w700)),
                          const Spacer(),
                          Container(
                            width: 44,
                            height: 26,
                            padding: const EdgeInsets.all(2),
                            decoration: BoxDecoration(
                              color: _showAllStops ? p.accent : const Color(0xFF5A5A5A),
                              borderRadius: BorderRadius.circular(16),
                            ),
                            child: AnimatedAlign(
                              duration: const Duration(milliseconds: 160),
                              curve: Curves.easeOut,
                              alignment: _showAllStops ? Alignment.centerRight : Alignment.centerLeft,
                              child: Container(
                                width: 22,
                                height: 22,
                                decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),

                // White close control in the upper-right corner.
                if (Navigator.canPop(context))
                  Positioned(
                    top: 50,
                    right: 16,
                    child: Material(
                      color: p.surface,
                      shape: const CircleBorder(),
                      elevation: 5,
                      child: InkWell(
                        customBorder: const CircleBorder(),
                        onTap: () {
                          HapticFeedback.lightImpact();
                          Navigator.pop(context);
                        },
                        child: SizedBox(
                          width: 46,
                          height: 46,
                          child: Icon(Icons.close_rounded, color: p.textPrimary, size: 25),
                        ),
                      ),
                    ),
                  ),

                // Draggable Bottom Sheet overlay
                Positioned.fill(
                  child: _buildTrackingSheet(
                    displayedBusLatLng,
                    etaResult,
                    speed,
                    arrivalStop?.name ?? stopName,
                    nextStop: nextRouteStop,
                    upcomingStops: upcomingStops,
                    stopsAhead: stopsAhead,
                    isBoardNow: isBoardNow,
                    arrivalDistanceKm: arrivalRouteDistanceKm ?? arrivalDistanceKm,
                    viewportHeight: fullHeight,
                    collapsedSheetExtent: collapsedSheetExtent,
                    lastUpdated: _parsePacketTimestamp(data['timestamp']),
                  ),
                ),
                  ],
                );
              },
            );
          },
        );
      },
    );
  }

  /// Shown instead of arrival details when the location is old.
  Widget _buildLastUpdatedCard(DateTime? lastUpdated) {
    final p = context.palette;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(18)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ZestRingIcon(icon: Icons.history_rounded, color: p.accent, size: 48),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Last updated', style: TextStyle(fontSize: 13, color: p.textSecondary)),
                const SizedBox(height: 2),
                Text(
                  describeUpdateTime(lastUpdated, DateTime.now()),
                  style: TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: p.textPrimary),
                ),
                const SizedBox(height: 6),
                Text(
                  'The map shows the last known position. Arrival time returns when live updates resume.',
                  style: TextStyle(fontSize: 13, color: p.textSecondary, height: 1.35),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildTrackingSheet(
    latlng.LatLng targetLocation,
    _EtaResult eta,
    double? speed,
    String? stopName, {
    required _RouteStopView? nextStop,
    required List<_RouteStopView> upcomingStops,
    required int stopsAhead,
    required bool isBoardNow,
    required double? arrivalDistanceKm,
    required double viewportHeight,
    required double collapsedSheetExtent,
    required DateTime? lastUpdated,
  }) {
    final isLive = isLocationLive(lastUpdated, DateTime.now());
    final busLabel = (widget.busNumber ?? widget.busId).toUpperCase();
    final routeText = _routeName.isNotEmpty ? _routeName : 'Route $busLabel';
    final requestedExpandedExtent = min(0.86, max(0.63, 1 - 112 / viewportHeight));
    if (_expandedSheetExtentCache == null ||
        (_expandedSheetExtentCache! - requestedExpandedExtent).abs() > 0.01) {
      _expandedSheetExtentCache = requestedExpandedExtent;
    }
    final expandedSheetExtent = _expandedSheetExtentCache!;
    final timelineStopsCount = min(
      upcomingStops.length,
      min(5, max(1, ((viewportHeight * expandedSheetExtent - 420) / 48).floor())),
    );
    final isCloser = !isBoardNow && arrivalDistanceKm != null && arrivalDistanceKm <= 0.3;
    final arrivalColor = isBoardNow
        ? const Color(0xFF0E9F6E)
        : isCloser ? const Color(0xFF1689E8) : p.accent;

    return ValueListenableBuilder<double>(
      valueListenable: _trackingSheetExtent,
      builder: (context, extent, child) => Stack(
        children: [
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            height: viewportHeight * extent,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onVerticalDragStart: (_) => _sheetResizeController?.stop(),
              onVerticalDragUpdate: (details) {
                final nextExtent = _trackingSheetExtent.value - details.delta.dy / viewportHeight;
                _trackingSheetExtent.value = nextExtent.clamp(collapsedSheetExtent, expandedSheetExtent).toDouble();
              },
              onVerticalDragEnd: (details) {
                final velocity = details.primaryVelocity ?? 0;
                final currentExtent = _trackingSheetExtent.value;
                final target = velocity < -80 || (velocity.abs() <= 80 && currentExtent >= 0.70)
                    ? expandedSheetExtent
                    : collapsedSheetExtent;
                _animateSheetTo(target);
              },
              child: Container(
            decoration: BoxDecoration(
              color: p.background,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(32)),
              boxShadow: const [
                BoxShadow(color: Color(0x22000000), blurRadius: 20, offset: Offset(0, -4)),
              ],
            ),
            child: Column(
              mainAxisSize: MainAxisSize.max,
              children: [
                // Drag handle
                InkWell(
                  onTap: () => _animateSheetTo(extent > 0.7 ? collapsedSheetExtent : expandedSheetExtent),
                  child: SizedBox(
                    width: double.infinity,
                    height: 40,
                    child: Center(
                      child: Container(
                        width: 36,
                        height: 4,
                        decoration: BoxDecoration(
                          color: p.border,
                          borderRadius: BorderRadius.circular(2),
                        ),
                      ),
                    ),
                  ),
                ),

                Expanded(
                  child: SingleChildScrollView(
                    physics: const NeverScrollableScrollPhysics(),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      // ── Top row: yellow bus icon + route marquee + action ─────────────
                      Row(
                        children: [
                          ZestRingIcon(icon: Icons.directions_bus_filled_rounded, color: p.accent, size: 50),
                          const SizedBox(width: 12),
                          // Route info with marquee
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                // Bus number + style tag
                                Row(
                                  children: [
                                    Text(
                                      busLabel,
                                      style: TextStyle(
                                        fontSize: 20,
                                        fontWeight: FontWeight.w700,
                                        color: p.textPrimary,
                                        letterSpacing: -0.5,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    ZestChip(
                                      label: isLive ? 'LIVE' : 'NOT LIVE',
                                      color: isLive ? p.accent : p.textSecondary,
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 2),
                                // Marquee scrolling route name
                                SizedBox(
                                  height: 18,
                                  child: Marquee(
                                    text: routeText,
                                    style: TextStyle(
                                      fontSize: 14,
                                      color: p.textSecondary,
                                      fontWeight: FontWeight.w500,
                                    ),
                                    scrollAxis: Axis.horizontal,
                                    blankSpace: 60,
                                    velocity: 40,
                                    pauseAfterRound: const Duration(seconds: 2),
                                    startPadding: 0,
                                    crossAxisAlignment: CrossAxisAlignment.center,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),

                      const SizedBox(height: 14),
                      Divider(height: 1, color: p.border),
                      const SizedBox(height: 12),

                      if (!isLive)
                        _buildLastUpdatedCard(lastUpdated)
                      else ...[
                      // ── Nearest stop row ─────────────────────────────────────────────
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              Container(
                                width: 20, height: 20,
                                decoration: BoxDecoration(
                                  color: p.textPrimary,
                                  shape: BoxShape.circle,
                                ),
                                child: Icon(Icons.directions_bus_rounded, color: p.surface, size: 12),
                              ),
                              const SizedBox(width: 6),
                              Text(
                                'Next Stop',
                                style: TextStyle(fontSize: 14, color: p.textSecondary, fontWeight: FontWeight.w500),
                              ),
                            ],
                          ),
                          Text(
                            'Vehicle No: $busLabel',
                            style: TextStyle(fontSize: 13, color: p.textSecondary, fontWeight: FontWeight.w600),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),

                      // Stop name (bold + underlined like Google Maps)
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              (nextStop?.name ?? stopName) != null && (nextStop?.name ?? stopName)!.isNotEmpty
                                  ? (nextStop?.name ?? stopName)!
                                  : 'No upcoming stops',
                              style: TextStyle(
                                fontSize: 19,
                                fontWeight: FontWeight.w700,
                                color: p.textPrimary,
                              ),
                            ),
                          ),
                          // Google Maps icon
                          Container(
                            padding: const EdgeInsets.all(6),
                            child: Icon(Icons.map_outlined, color: p.accent, size: 22),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),

                      // ── ETA bubbles (stops passed + stops ahead) ──────────────────────
                      Row(
                        children: [
                          // Remaining stops on the route
                          Expanded(
                            child: Container(
                              height: 108,
                              padding: const EdgeInsets.symmetric(horizontal: 6),
                              decoration: BoxDecoration(
                                color: p.surface,
                                borderRadius: BorderRadius.circular(18),
                              ),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(
                                    stopsAhead.toString().padLeft(2, '0'),
                                    style: TextStyle(
                                      fontSize: 30,
                                      fontWeight: FontWeight.w900,
                                      color: p.textPrimary,
                                      letterSpacing: -1,
                                    ),
                                  ),
                                  Text(
                                    'STOPS',
                                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: p.textSecondary, letterSpacing: 0.5),
                                  ),
                                  Text(
                                    'AHEAD',
                                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: p.textSecondary, letterSpacing: 0.5),
                                  ),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          // Arrival estimate to the selected stop
                          Expanded(
                            child: Container(
                              height: 108,
                              padding: const EdgeInsets.symmetric(horizontal: 6),
                              decoration: BoxDecoration(
                                color: arrivalColor,
                                borderRadius: BorderRadius.circular(18),
                              ),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Text(
                                    isBoardNow ? 'Board Now' : isCloser ? 'Closer to your stop' : eta.etaLabel,
                                    style: TextStyle(
                                      fontSize: isBoardNow ? 20 : isCloser ? 15 : 26,
                                      fontWeight: FontWeight.w900,
                                      color: Colors.white,
                                      letterSpacing: -0.5,
                                    ),
                                    textAlign: TextAlign.center,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  Text(
                                    isBoardNow ? 'AT YOUR STOP' : isCloser ? 'ARRIVING SOON' : 'UNTIL YOUR STOP',
                                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Colors.white70, letterSpacing: 0.5),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 12),

                      // ── Bus arrival info ──────────────────────────────────────────────
                      if (_routeStops.isNotEmpty)
                        Row(
                          children: [
                            // Small bus thumbnail
                            Container(
                              width: 32, height: 40,
                              decoration: BoxDecoration(
                                color: p.surfaceAlt,
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(color: p.border),
                              ),
                              child: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  Icon(Icons.directions_bus_filled, color: p.textSecondary, size: 18),
                                  Container(
                                    width: 10, height: 6,
                                    decoration: BoxDecoration(
                                      color: p.info,
                                      borderRadius: const BorderRadius.vertical(bottom: Radius.circular(3)),
                                    ),
                                    child: CustomPaint(
                                      painter: _DownArrowPainter(color: p.info, small: true),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    isBoardNow
                                        ? 'Bus has reached ${stopName ?? "your stop"}. Board now.'
                                        : 'Bus arrives at ${stopName != null && stopName.isNotEmpty ? stopName : "your stop"} in ${eta.etaLabel}',
                                    style: TextStyle(
                                      fontSize: 14,
                                      color: p.textPrimary,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  InkWell(
                                  onTap: () => _animateSheetTo(
                                    extent > 0.7 ? collapsedSheetExtent : expandedSheetExtent,
                                  ),
                                    child: Padding(
                                      padding: const EdgeInsets.only(top: 3, right: 8, bottom: 3),
                                      child: Row(
                                        children: [
                                          Icon(Icons.location_on_outlined, size: 13, color: p.textTertiary),
                                          const SizedBox(width: 3),
                                          Text(
                                            extent > 0.7
                                                ? 'Hide upcoming stops & timings'
                                                : 'View upcoming stops & timings',
                                            style: TextStyle(fontSize: 14, color: p.accent, fontWeight: FontWeight.w600),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),

                      if (extent > 0.68 && timelineStopsCount > 0)
                        Padding(
                          padding: const EdgeInsets.only(top: 10, left: 42, right: 4),
                          child: Column(
                            children: List.generate(timelineStopsCount, (index) {
                                final stop = upcomingStops[index];
                                final busProgress = _lastAlignedRouteProgressKm ?? _routeProgressForPoint(targetLocation);
                                final stopProgress = _routeProgressForStop(stop);
                                final distanceAhead = busProgress != null && stopProgress != null
                                    ? max(0.0, stopProgress - busProgress)
                                    : _distanceKm(targetLocation.latitude, targetLocation.longitude, stop.location.latitude, stop.location.longitude);
                                final estimatedMinutes = (distanceAhead / ((speed != null && speed > 3 ? speed : 18) / 60)).ceil();
                                final isFirst = index == 0;
                                return InkWell(
                                  onLongPress: () => _showStopDetails(stop),
                                  child: SizedBox(
                                    height: 48,
                                    child: Row(
                                      children: [
                                        SizedBox(
                                          width: 24,
                                          child: Column(
                                            children: [
                                              Container(
                                                width: 11,
                                                height: 11,
                                                margin: const EdgeInsets.only(top: 5),
                                                decoration: BoxDecoration(
                                                  color: isFirst ? p.accent : p.border,
                                                  shape: BoxShape.circle,
                                                ),
                                              ),
                                              if (index < timelineStopsCount - 1)
                                                Expanded(child: Container(width: 2, color: p.border)),
                                            ],
                                          ),
                                        ),
                                        Expanded(
                                          child: Text(
                                            stop.name,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(fontSize: 15, fontWeight: isFirst ? FontWeight.w700 : FontWeight.w500, color: p.textPrimary),
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Column(
                                          mainAxisAlignment: MainAxisAlignment.center,
                                          crossAxisAlignment: CrossAxisAlignment.end,
                                          children: [
                                            Text(
                                              isFirst ? 'Next' : '${estimatedMinutes}m',
                                              style: TextStyle(fontSize: 13, color: isFirst ? p.accent : p.textSecondary, fontWeight: FontWeight.w600),
                                            ),
                                            if (stop.time != null && stop.time!.isNotEmpty)
                                              Text(stop.time!, style: TextStyle(fontSize: 11, color: p.textTertiary)),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              }),
                          ),
                        ),

                      ],

                      const SizedBox(height: 20),
                    ],
                      ),
                    ),
                  ),
                ),
              ],
            ),
            ),
          ),
        ),
          if (extent <= 0.74)
            Positioned(
              right: 16,
              bottom: viewportHeight * extent + 12,
              child: GestureDetector(
                onTap: () {
                  HapticFeedback.lightImpact();
                  _animateRecenterTo(targetLocation, zoom: 16, enableFollow: true);
                },
                child: Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(
                    color: p.surface,
                    shape: BoxShape.circle,
                    boxShadow: [
                      BoxShadow(color: p.shadow, blurRadius: 8, offset: const Offset(0, 3)),
                    ],
                  ),
                  child: Icon(Icons.my_location_rounded, color: p.textPrimary, size: 23),
                ),
              ),
            ),
        ],
      ),
    );
  }

  _EtaResult _buildEta({
    required latlng.LatLng busLocation,
    required latlng.LatLng? stopLocation,
    required double? speedKmh,
    double? alongRouteDistanceKm,
  }) {
    return _speedBasedEta(
      stopLocation: stopLocation,
      busLocation: busLocation,
      speedKmh: speedKmh,
      alongRouteDistanceKm: alongRouteDistanceKm,
    ).copyWith(modeLabel: alongRouteDistanceKm != null ? 'Live route estimate' : 'Live distance estimate');
  }

  _EtaResult _speedBasedEta({
    required latlng.LatLng? stopLocation,
    required latlng.LatLng busLocation,
    required double? speedKmh,
    double? alongRouteDistanceKm,
  }) {
    if (stopLocation == null) {
      return const _EtaResult(
        etaLabel: 'Unknown',
        modeLabel: 'Need stop location',
      );
    }

    final distanceKm = alongRouteDistanceKm ?? _distanceKm(busLocation.latitude, busLocation.longitude, stopLocation.latitude, stopLocation.longitude);
    if (distanceKm <= 0.06) {
      return const _EtaResult(etaLabel: 'Board Now', modeLabel: 'At stop');
    }
    final usableSpeed = (speedKmh != null && speedKmh > 3) ? speedKmh : 18.0;
    final etaMinutes = ((distanceKm / usableSpeed) * 60).ceil();

    if (etaMinutes <= 0) {
      return const _EtaResult(
        etaLabel: 'Board Now',
        modeLabel: 'Live speed',
      );
    }

    return _EtaResult(
      etaLabel: '${max(1, etaMinutes)}m',
      modeLabel: speedKmh != null && speedKmh > 3
          ? 'Live speed'
          : 'Live speed (fallback avg)',
    );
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

class _DownArrowPainter extends CustomPainter {
  final Color color;
  final bool small;

  const _DownArrowPainter({required this.color, this.small = false});

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.fill;

    final path = Path();
    path.moveTo(0, 0);
    path.lineTo(size.width, 0);
    path.lineTo(size.width / 2, size.height);
    path.close();

    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant _DownArrowPainter oldDelegate) {
    return oldDelegate.color != color || oldDelegate.small != small;
  }
}

class _BusDirectionArrowPainter extends CustomPainter {
  const _BusDirectionArrowPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..moveTo(0, 0)
      ..lineTo(size.width, 0)
      ..lineTo(size.width / 2, size.height)
      ..close();
    canvas.drawPath(
      path,
      Paint()
        ..color = Colors.white
        ..style = PaintingStyle.stroke
        ..strokeWidth = 4
        ..strokeJoin = StrokeJoin.round,
    );
    canvas.drawPath(path, Paint()..color = const Color(0xFF1689E8));
  }

  @override
  bool shouldRepaint(covariant _BusDirectionArrowPainter oldDelegate) => false;
}

