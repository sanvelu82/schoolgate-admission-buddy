import '../widgets/polyline_decoder.dart';
import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:firebase_database/firebase_database.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:intl/intl.dart';
import 'package:latlong2/latlong.dart' as latlng;
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';

class ParentHomeScreen extends StatefulWidget {
  const ParentHomeScreen({Key? key}) : super(key: key);

  @override
  State<ParentHomeScreen> createState() => _ParentHomeScreenState();
}

class _ParentHomeScreenState extends State<ParentHomeScreen> {
  int _selectedIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _syncParentNotificationToken());
  }

  Future<void> _syncParentNotificationToken() async {
    if (!mounted) {
      return;
    }

    final authService = context.read<AuthService>();
    final parentId = authService.currentUser?.id;
    if (parentId == null || parentId.isEmpty) {
      return;
    }

    await context.read<NotificationService>().syncParentToken(
      parentId: parentId,
      firebaseService: context.read<FirebaseService>(),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Parent Portal'),
        actions: [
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
                final authService = context.read<AuthService>();
                final currentParentId = authService.currentUser?.id;
                if (currentParentId != null && currentParentId.isNotEmpty) {
                  await context.read<NotificationService>().clearParentToken(
                    parentId: currentParentId,
                    firebaseService: context.read<FirebaseService>(),
                  );
                }
                await authService.logout();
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
            label: 'Tracking',
          ),
          BottomNavigationBarItem(
            icon: Icon(Icons.book),
            label: 'Academics',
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
        return const ParentTrackingPage();
      case 1:
        return const ParentAcademicsPage();
      case 2:
        return const ParentProfilePage();
      default:
        return const ParentTrackingPage();
    }
  }
}

class ParentTrackingPage extends StatefulWidget {
  const ParentTrackingPage({Key? key}) : super(key: key);

  @override
  State<ParentTrackingPage> createState() => _ParentTrackingPageState();
}

class _ParentTrackingPageState extends State<ParentTrackingPage> {
  final TextEditingController _busIdController = TextEditingController();
  String? _activeBusId;
  bool _loadingBusId = false;
  bool _showManualBusPicker = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadDefaultBusId());
  }

  @override
  void dispose() {
    _busIdController.dispose();
    super.dispose();
  }

  Future<void> _loadDefaultBusId() async {
    if (!mounted) {
      return;
    }

    final authService = context.read<AuthService>();
    final firebaseService = context.read<FirebaseService>();
    final parentId = authService.currentUser?.id;
    if (parentId == null || parentId.isEmpty) {
      return;
    }

    setState(() => _loadingBusId = true);
    final resolvedBusId = await firebaseService.resolveParentBusId(parentId);
    final realtimeBusId = resolvedBusId == null
      ? null
      : await firebaseService.resolveLiveBusStreamKey(resolvedBusId);
    if (!mounted) {
      return;
    }

    final activeBusId = (realtimeBusId != null && realtimeBusId.isNotEmpty)
        ? realtimeBusId
        : resolvedBusId;
    if (activeBusId != null && activeBusId.isNotEmpty) {
      _busIdController.text = activeBusId;
      setState(() {
        _activeBusId = activeBusId;
        _showManualBusPicker = false;
      });
    } else {
      setState(() {
        _showManualBusPicker = true;
      });
    }
    setState(() => _loadingBusId = false);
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
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (_activeBusId != null && !_showManualBusPicker)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                border: Border.all(color: Colors.blue.shade200),
                borderRadius: BorderRadius.circular(10),
                color: Colors.blue.shade50,
              ),
              child: Row(
                children: [
                  const Icon(Icons.directions_bus, color: Colors.blue),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'Tracking assigned bus: $_activeBusId',
                      style: const TextStyle(fontWeight: FontWeight.w600),
                    ),
                  ),
                  TextButton(
                    onPressed: () {
                      setState(() {
                        _showManualBusPicker = true;
                      });
                    },
                    child: const Text('Change'),
                  ),
                ],
              ),
            )
          else
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _busIdController,
                    decoration: const InputDecoration(
                      labelText: 'Bus ID',
                      hintText: 'Enter bus ID only if auto assignment missing',
                      border: OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                ElevatedButton(
                  onPressed: _trackSelectedBus,
                  child: const Text('Track'),
                ),
              ],
            ),
          const SizedBox(height: 12),
          if (_loadingBusId) const LinearProgressIndicator(),
          const SizedBox(height: 12),
          Expanded(
            child: _activeBusId == null
                ? const Center(
                    child: Text('Loading assigned bus for parent...'),
                  )
                : _LiveBusMap(
                    busId: _activeBusId!,
                    parentId: context.read<AuthService>().currentUser?.id,
                  ),
          ),
        ],
      ),
    );
  }
}

class _LiveBusMap extends StatefulWidget {
  final String busId;
  final String? parentId;

  const _LiveBusMap({required this.busId, required this.parentId});

  @override
  State<_LiveBusMap> createState() => _LiveBusMapState();
}

class _LiveBusMapState extends State<_LiveBusMap> {
  static final Map<String, _RoutePolylineCacheEntry> _routePolylineCache = {};
  static const Duration _motionTick = Duration(milliseconds: 40);
  static const double _stopAlertDistanceKm = 0.12;
  static const bool _trackingDebug = false;
  StreamSubscription<DocumentSnapshot>? _routeSubscription;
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
  Set<String> _selectedAlertStopIds = <String>{};
  final Set<String> _alertedStopIds = <String>{};
  final Map<String, double> _stopProgressKmCache = <String, double>{};
  double? _lastAlertCheckProgressKm;

  @override
  void initState() {
    super.initState();
    _streamBusId = widget.busId;
    _trackingContextFuture = _createTrackingContextFuture();
    _loadCachedBusLocation();
    _loadStopAlertPreferences();
    _initRoutePolylineSync();
  }

  @override
  void didUpdateWidget(covariant _LiveBusMap oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.busId != widget.busId || oldWidget.parentId != widget.parentId) {
      _routeSubscription?.cancel();
      _routePolylines = const <Polyline>[];
      _routeStops = const <_RouteStopView>[];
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
      _selectedAlertStopIds = <String>{};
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
      _loadStopAlertPreferences();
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

  Future<void> _loadCachedRoute(String routeId) async {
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

      final polylines = _buildStyledPolylines(encodedPolyline);
      if (!mounted) {
        return;
      }
      setState(() {
        _routePolylines = polylines;
        _routeStops = parsedStops;
        _syncAlertSelectionsWithRouteStops();
        _routePolylinesLoading = false;
        _activeRouteSignature = signature;
        _routeStatus = polylines.isEmpty
            ? 'Loaded route from local cache (polyline not available).'
            : 'Loaded route from local cache (${parsedStops.length} stops).';
      });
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

  String _alertPreferenceKey() {
    final parentKey = (widget.parentId ?? 'unknown_parent').replaceAll(RegExp(r'\s+'), '_');
    final busKey = widget.busId.replaceAll(RegExp(r'\s+'), '_');
    return 'parent_stop_alerts_${parentKey}_$busKey';
  }

  Future<void> _loadStopAlertPreferences() async {
    final parentId = widget.parentId;
    final busId = widget.busId;

    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getStringList(_alertPreferenceKey()) ?? const <String>[];
      var merged = saved.where((e) => e.trim().isNotEmpty).toSet();

      if (parentId != null && parentId.isNotEmpty) {
        try {
          final remote = await context.read<FirebaseService>().loadParentAlertStopSelections(
            parentId: parentId,
            busId: busId,
          );
          if (remote.isNotEmpty) {
            merged = remote.toSet();
            await prefs.setStringList(_alertPreferenceKey(), remote);
          }
        } catch (_) {
          // Ignore cloud preference read failures and keep local fallback.
        }
      }

      if (!mounted) {
        return;
      }
      setState(() {
        _selectedAlertStopIds = merged;
      });
    } catch (_) {
      // Ignore malformed preferences.
    }
  }

  Future<void> _saveStopAlertPreferences() async {
    final parentId = widget.parentId;
    final busId = widget.busId;

    try {
      final prefs = await SharedPreferences.getInstance();
      final sorted = _selectedAlertStopIds.toList()..sort();
      await prefs.setStringList(_alertPreferenceKey(), sorted);

      if (parentId != null && parentId.isNotEmpty) {
        await context.read<FirebaseService>().saveParentAlertStopSelections(
          parentId: parentId,
          busId: busId,
          stopIds: sorted,
        );
      }
    } catch (_) {
      // Ignore write failures for non-critical preferences.
    }
  }

  void _syncAlertSelectionsWithRouteStops() {
    final validStopIds = _routeStops.map((e) => e.stopId).toSet();
    final filteredSelection = _selectedAlertStopIds.where(validStopIds.contains).toSet();
    _selectedAlertStopIds = filteredSelection;
    _alertedStopIds.removeWhere((id) => !validStopIds.contains(id));
    _stopProgressKmCache.removeWhere((id, _) => !validStopIds.contains(id));
  }

  Future<void> _showAlertStopSelector() async {
    if (_routeStops.isEmpty) {
      if (!mounted) {
        return;
      }
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Route stops not loaded yet.')),
      );
      return;
    }

    final draftSelection = Set<String>.from(_selectedAlertStopIds);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Select Stop Alerts',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Get alert when bus reaches selected stops.',
                      style: TextStyle(color: Colors.grey.shade600),
                    ),
                    const SizedBox(height: 12),
                    Flexible(
                      child: ListView(
                        shrinkWrap: true,
                        children: _routeStops.map((stop) {
                          final checked = draftSelection.contains(stop.stopId);
                          return CheckboxListTile(
                            value: checked,
                            contentPadding: EdgeInsets.zero,
                            dense: true,
                            title: Text('[${stop.index + 1}] ${stop.name}'),
                            subtitle: stop.time == null ? null : Text('Time: ${stop.time}'),
                            onChanged: (value) {
                              setModalState(() {
                                if (value == true) {
                                  draftSelection.add(stop.stopId);
                                } else {
                                  draftSelection.remove(stop.stopId);
                                }
                              });
                            },
                          );
                        }).toList(),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        TextButton(
                          onPressed: () {
                            setModalState(() => draftSelection.clear());
                          },
                          child: const Text('Clear All'),
                        ),
                        const Spacer(),
                        TextButton(
                          onPressed: () => Navigator.pop(context),
                          child: const Text('Cancel'),
                        ),
                        ElevatedButton(
                          onPressed: () {
                            setState(() {
                              _selectedAlertStopIds = Set<String>.from(draftSelection);
                              _alertedStopIds.removeWhere((id) => !_selectedAlertStopIds.contains(id));
                            });
                            unawaited(_saveStopAlertPreferences());
                            Navigator.pop(context);
                          },
                          child: const Text('Save'),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            );
          },
        );
      },
    );
  }

  @override
  void dispose() {
    _routeSubscription?.cancel();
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
    final routeId = await _resolveRouteIdForBus(busId, firebaseService);
    
    print('DEBUG: _initRoutePolylineSync - busId=$busId, resolved routeId=$routeId');
    
    if (routeId == null || routeId.isEmpty) {
      if (!mounted) {
        return;
      }
      setState(() {
        _routePolylines = const <Polyline>[];
        _routeStops = const <_RouteStopView>[];
        _routePolylinesLoading = false;
        _routeStatus = 'No route linked to this bus yet.';
      });
      return;
    }

    final cached = _routePolylineCache[routeId];
    if (cached != null && mounted) {
      print('DEBUG: Using cached route data for routeId=$routeId');
      setState(() {
        _routePolylines = cached.polylines;
        _routeStops = cached.stops;
        _syncAlertSelectionsWithRouteStops();
        _routePolylinesLoading = false;
        _activeRouteSignature = cached.signature;
        _routeStatus = cached.polylines.isEmpty
            ? 'Route is linked, but encoded polyline is empty.'
            : 'Showing saved route polyline (${cached.stops.length} stops).';
      });
    } else {
      await _loadCachedRoute(routeId);
    }

    print('DEBUG: Setting up stream listener for routeId=$routeId');
    
    _routeSubscription = firebaseService.streamStudentRoute(routeId).listen((snapshot) async {
      print('DEBUG: Route snapshot received for routeId=$routeId');
      
      if (!snapshot.exists) {
        print('DEBUG: Route snapshot does not exist');
        if (!mounted) {
          return;
        }
        setState(() {
          _routePolylines = const <Polyline>[];
          _routeStops = const <_RouteStopView>[];
          _routePolylinesLoading = false;
          _activeRouteSignature = null;
          _routeStatus = 'Linked route document not found.';
        });
        return;
      }

      final routeData = snapshot.data() as Map<String, dynamic>?;
      print('DEBUG: Route data keys: ${routeData?.keys.toList()}');
      
      final signature = _routeSignature(routeData);
      if (_activeRouteSignature == signature && _routePolylines.isNotEmpty) {
        print('DEBUG: Route signature unchanged, skipping');
        return;
      }

      final encodedPolyline = routeData?['encodedPolyline']?.toString() ?? '';
      final polylines = _buildStyledPolylines(encodedPolyline);
      print('DEBUG: Built ${polylines.length} polylines from encodedPolyline');
      
      final stops = await _buildRouteStops(routeId, routeData, firebaseService);
      print('DEBUG: Got ${stops.length} parsed stops');
      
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

      if (!mounted) {
        return;
      }
      
      // Build status message
      String statusMsg = '';
      if (polylines.isEmpty) {
        statusMsg = 'Route loaded, but encoded polyline is missing.';
      } else if (stops.isEmpty) {
        statusMsg = 'Route loaded with polyline, but no stops found. Check routes/stops data.';
      } else {
        statusMsg = 'Showing route with ${stops.length} stops.';
      }
      
      setState(() {
        _routePolylines = polylines;
        _routeStops = stops;
        _syncAlertSelectionsWithRouteStops();
        _routePolylinesLoading = false;
        _activeRouteSignature = signature;
        _routeStatus = statusMsg;
      });
    }, onError: (e) {
      print('DEBUG: Route stream error: $e');
      if (!mounted) {
        return;
      }
      setState(() {
        _routePolylinesLoading = false;
        _routeStatus = 'Route stream error. Check routes data.';
      });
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

  List<Polyline> _buildStyledPolylines(String encodedPolyline) {
    if (encodedPolyline.isEmpty) {
      return const <Polyline>[];
    }

    final points = decodePolyline(encodedPolyline);
    if (points.isEmpty) {
      return const <Polyline>[];
    }

    // Match web Create Route style: white casing, blue route, light-blue glow.
    return [
      Polyline(points: points, color: Colors.white, strokeWidth: 10, borderStrokeWidth: 0),
      Polyline(points: points, color: const Color(0xFF2563EB), strokeWidth: 6, borderStrokeWidth: 0),
      Polyline(points: points, color: const Color(0xFF60A5FA), strokeWidth: 2, borderStrokeWidth: 0),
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
    if (_selectedAlertStopIds.isEmpty || _routeStops.isEmpty || routePoints.length < 2) {
      return;
    }

    final busProjection = _projectPointToRouteWithProgress(busLocation, routePoints);
    if (busProjection == null) {
      return;
    }

    final currentProgressKm = busProjection.progressKm;
    final previousProgressKm = _lastAlertCheckProgressKm;
    _lastAlertCheckProgressKm = currentProgressKm;

    if (previousProgressKm == null) {
      return;
    }

    // If progress jumps backward significantly, assume a new loop/trip and re-arm alerts.
    if (currentProgressKm + 0.25 < previousProgressKm) {
      _alertedStopIds.clear();
      _stopProgressKmCache.clear();
      return;
    }

    for (final stop in _routeStops) {
      if (!_selectedAlertStopIds.contains(stop.stopId)) {
        continue;
      }
      if (_alertedStopIds.contains(stop.stopId)) {
        continue;
      }

      final stopProgressKm = _stopProgressKmCache[stop.stopId] ??
          _projectPointToRouteWithProgress(stop.location, routePoints)?.progressKm;
      if (stopProgressKm == null) {
        continue;
      }
      _stopProgressKmCache[stop.stopId] = stopProgressKm;

      final crossedStop = previousProgressKm < (stopProgressKm - 0.01) &&
          currentProgressKm >= (stopProgressKm - 0.01);
      final distanceToStopKm = _distanceKm(
        busLocation.latitude,
        busLocation.longitude,
        stop.location.latitude,
        stop.location.longitude,
      );
      final isNearStop = distanceToStopKm <= _stopAlertDistanceKm;

      if (crossedStop && isNearStop) {
        _alertedStopIds.add(stop.stopId);
        _showStopArrivalAlert(stop, (distanceToStopKm * 1000).round());
      }
    }
  }

  void _showStopArrivalAlert(_RouteStopView stop, int distanceMeters) {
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
    List<latlng.LatLng> routePoints,
  ) {
    if (routePoints.length < 2) {
      return rawPoint;
    }

    final projection = _projectPointToRouteWithProgress(rawPoint, routePoints);
    if (projection == null) {
      return rawPoint;
    }

    final snapped = projection.point;
    final snapDistanceKm = projection.distanceKm;
    final projectedProgressKm = projection.progressKm;

    // Free movement by default. Only align to route when bus is within ~100m.
    if (snapDistanceKm > 0.1) {
      _lastAlignedRoutePoint = rawPoint;
      _lastAlignedRouteProgressKm = projectedProgressKm;
      return rawPoint;
    }

    // Very close to route: snap tightly.
    if (snapDistanceKm <= 0.025) {
      _lastAlignedRoutePoint = snapped;
      _lastAlignedRouteProgressKm = projectedProgressKm;
      return snapped;
    }

    // Between 25m and 100m: soft blend toward route.
    final t = ((0.1 - snapDistanceKm) / (0.1 - 0.025)).clamp(0.0, 1.0);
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

  void _animateRecenterTo(latlng.LatLng target, {double? zoom, bool enableFollow = true}) {
    if (!_isMapReady || _mapController == null) {
      return;
    }
    _recenterTimer?.cancel();

    final start = _mapController!.camera.center;
    final startZoom = _mapController!.camera.zoom;
    final targetZoom = zoom ?? max(startZoom, 16);
    const steps = 14;
    var tick = 0;

    _recenterTimer = Timer.periodic(const Duration(milliseconds: 16), (timer) {
      tick += 1;
      final t = tick / steps;
      final eased = Curves.easeOutCubic.transform(t.clamp(0.0, 1.0));

      final lat = start.latitude + (target.latitude - start.latitude) * eased;
      final lng = start.longitude + (target.longitude - start.longitude) * eased;
      final z = startZoom + (targetZoom - startZoom) * eased;

      _mapController!.move(latlng.LatLng(lat, lng), z);

      if (tick >= steps) {
        timer.cancel();
        if (mounted && enableFollow) {
          setState(() => _isFollowMode = true);
        }
      }
    });
  }

  void _maybeFollowBus(latlng.LatLng busLatLng) {
    if (!_isMapReady || _mapController == null || !_isFollowMode) {
      return;
    }
    final currentCenter = _mapController!.camera.center;
    final driftKm = _distanceKm(
      currentCenter.latitude,
      currentCenter.longitude,
      busLatLng.latitude,
      busLatLng.longitude,
    );

    if (driftKm > 0.01) {
      _animateRecenterTo(busLatLng, zoom: max(_mapController!.camera.zoom, 16), enableFollow: true);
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
            final timestamp = data['timestamp']?.toString() ?? 'Unknown';
            final routePoints = _routePolylines.isNotEmpty
                ? _routePolylines.first.points
                : const <latlng.LatLng>[];
            final alignedBusLatLng = _smoothAlignToRoute(busLatLng, routePoints);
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
            
            final routeDisplayPolylines = _buildNavigationPolylines(
              routePoints: routePoints,
            );
            final routeTurnMarkers = _buildTurnPointMarkers(routePoints);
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
              routePoints: routePoints,
            );
            final etaResult = _buildEta(
              now: DateTime.now(),
              scheduledStopTimeRaw: scheduledTime,
              busLocation: displayedBusLatLng,
              stopLocation: stopLatLng,
              speedKmh: speed,
            );

            final markers = <Marker>[
              // Removed: old stop markers are now displayed with permanent tooltips in the map
              
              // Bus location marker
              Marker(
                point: displayedBusLatLng,
                width: 70,
                height: 70,
                child: Stack(
                  alignment: Alignment.center,
                  children: [
                    // Semi-transparent halo behind the driver marker.
                    Container(
                      width: 54,
                      height: 54,
                      decoration: const BoxDecoration(
                        color: Color(0xAAFFFFFF),
                        shape: BoxShape.circle,
                      ),
                    ),
                    Transform.rotate(
                      angle: heading * (pi / 180),
                      child: Container(
                        width: 44,
                        height: 44,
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
                          size: 30,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              if (stopLatLng != null)
                Marker(
                  point: stopLatLng,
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
                        if (hasGesture && _isFollowMode && mounted) {
                          setState(() => _isFollowMode = false);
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
                        urlTemplate: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
                        retinaMode: true,
                        userAgentPackageName: 'com.schoolgate.app',
                      ),
                      PolylineLayer(polylines: routeDisplayPolylines),
                      MarkerLayer(
                        markers: [
                          ...markers,
                          ...routeTurnMarkers,
                          // Show stop markers with permanent labels (single-line, bearing-rotated)
                          ..._routeStops.asMap().entries.map((entry) {
                            final index = entry.key;
                            final stop = entry.value;
                            final color = _stopColor(index, _routeStops.length);

                            return Marker(
                              point: stop.location,
                              width: 50,
                              height: 90,
                              child: GestureDetector(
                                onTap: () {
                                  setState(() => _selectedStop = stop);
                                  _showStopDetails(stop);
                                },
                                child: Column(
                                  children: [
                                    // Label with bearing-based rotation (single-line)
                                    Transform.rotate(
                                      angle: _mapRotation * (pi / 180),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                                        decoration: BoxDecoration(
                                          color: Colors.white.withOpacity(0.96),
                                          border: Border.all(color: Colors.grey.shade300, width: 1),
                                          borderRadius: BorderRadius.circular(3),
                                          boxShadow: const [
                                            BoxShadow(
                                              color: Color(0x44000000),
                                              blurRadius: 3,
                                              offset: Offset(0, 1),
                                            ),
                                          ],
                                        ),
                                        child: Text(
                                          '[${index + 1}] ${stop.name}',
                                          style: const TextStyle(
                                            fontSize: 9,
                                            fontWeight: FontWeight.w600,
                                            color: Colors.black87,
                                          ),
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    // Stop marker badge
                                    Container(
                                      decoration: BoxDecoration(
                                        color: color,
                                        shape: BoxShape.circle,
                                        border: Border.all(color: Colors.white, width: 2.5),
                                        boxShadow: const [
                                          BoxShadow(
                                            color: Color(0x44000000),
                                            blurRadius: 6,
                                            offset: Offset(0, 2),
                                          ),
                                        ],
                                      ),
                                      width: 32,
                                      height: 32,
                                      child: Center(
                                        child: Text(
                                          '${index + 1}',
                                          style: const TextStyle(
                                            color: Colors.white,
                                            fontWeight: FontWeight.bold,
                                            fontSize: 13,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }),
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

                // Compass widget (top-right)
                Positioned(
                  top: 16,
                  right: 16,
                  child: Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                      boxShadow: const [
                        BoxShadow(
                          color: Color(0x33000000),
                          blurRadius: 8,
                          offset: Offset(0, 2),
                        ),
                      ],
                    ),
                    child: Material(
                      color: Colors.transparent,
                      child: InkWell(
                        onTap: () {
                          // Reset map rotation to north
                          if (_isMapReady) {
                            _mapController?.rotate(0);
                          }
                          setState(() => _mapRotation = 0);
                        },
                        customBorder: const CircleBorder(),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Transform.rotate(
                            angle: (-_mapRotation) * (pi / 180),
                            child: const Icon(
                              Icons.navigation,
                              color: Color(0xFF2563EB),
                              size: 24,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),

                // Alert settings (top-left)
                Positioned(
                  top: 16,
                  left: 16,
                  child: Container(
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      boxShadow: const [
                        BoxShadow(
                          color: Color(0x33000000),
                          blurRadius: 8,
                          offset: Offset(0, 2),
                        ),
                      ],
                    ),
                    child: Material(
                      color: Colors.transparent,
                      child: InkWell(
                        onTap: _showAlertStopSelector,
                        borderRadius: BorderRadius.circular(12),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(
                                Icons.notifications_active,
                                color: _selectedAlertStopIds.isEmpty
                                    ? const Color(0xFF2563EB)
                                    : const Color(0xFF16A34A),
                                size: 18,
                              ),
                              const SizedBox(width: 6),
                              Text(
                                'Alerts ${_selectedAlertStopIds.length}',
                                style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
                ),

                // Recenter FAB (bottom-right)
                Positioned(
                  bottom: 16,
                  right: 16,
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      FloatingActionButton(
                        onPressed: () {
                          // Recenter map on bus location and re-enable follow mode.
                          _animateRecenterTo(displayedBusLatLng, zoom: 16, enableFollow: true);
                        },
                        heroTag: 'recenter',
                        mini: true,
                        backgroundColor: Colors.white,
                        elevation: 4,
                        child: Icon(
                          Icons.my_location,
                          color: _isFollowMode ? const Color(0xFF16A34A) : const Color(0xFF2563EB),
                          size: 20,
                        ),
                      ),
                      const SizedBox(height: 12),
                      // Info FAB
                      FloatingActionButton(
                        onPressed: () {
                          _showInfoBottomSheet(
                            context,
                            widget.busId,
                            speed,
                            etaResult,
                            _routeStatus,
                            _routeStops.length,
                            scheduledTime,
                            stopName,
                            timestamp,
                          );
                        },
                        heroTag: 'info',
                        mini: true,
                        backgroundColor: Colors.white,
                        elevation: 4,
                        child: const Icon(
                          Icons.info_outline,
                          color: Color(0xFF2563EB),
                          size: 20,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            );
          },
        );
      },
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

class ParentAcademicsPage extends StatelessWidget {
  const ParentAcademicsPage({Key? key}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.school, size: 48, color: Colors.purple.shade200),
          const SizedBox(height: 16),
          const Text('Academic Information'),
          const SizedBox(height: 8),
          Text(
            'Assignments, Grades & Attendance',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}

class ParentProfilePage extends StatelessWidget {
  const ParentProfilePage({Key? key}) : super(key: key);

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
          Text(user?.name ?? 'Parent'),
          const SizedBox(height: 8),
          Text(
            user?.email ?? 'email@example.com',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}
