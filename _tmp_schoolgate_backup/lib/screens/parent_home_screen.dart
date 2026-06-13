import 'dart:math';

import 'package:flutter/material.dart';
import 'package:firebase_database/firebase_database.dart';
import 'package:google_maps_flutter/google_maps_flutter.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';

class ParentHomeScreen extends StatefulWidget {
  const ParentHomeScreen({Key? key}) : super(key: key);

  @override
  State<ParentHomeScreen> createState() => _ParentHomeScreenState();
}

class _ParentHomeScreenState extends State<ParentHomeScreen> {
  int _selectedIndex = 0;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Schoolgate Parent'),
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
    if (!mounted) {
      return;
    }

    if (resolvedBusId != null && resolvedBusId.isNotEmpty) {
      _busIdController.text = resolvedBusId;
      setState(() => _activeBusId = resolvedBusId);
    }
    setState(() => _loadingBusId = false);
  }

  void _trackSelectedBus() {
    final value = _busIdController.text.trim();
    if (value.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Enter a Bus ID to start tracking.')),
      );
      return;
    }
    setState(() => _activeBusId = value);
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _busIdController,
                  decoration: const InputDecoration(
                    labelText: 'Bus ID',
                    hintText: 'Enter or confirm assigned bus ID',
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
                    child: Text('Select a bus ID to view live tracking.'),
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

class _LiveBusMap extends StatelessWidget {
  final String busId;
  final String? parentId;

  const _LiveBusMap({required this.busId, required this.parentId});

  @override
  Widget build(BuildContext context) {
    final firebaseService = context.read<FirebaseService>();
    return FutureBuilder<Map<String, dynamic>>(
      future: parentId == null
          ? Future.value(<String, dynamic>{})
          : firebaseService.getParentTrackingContext(parentId: parentId!, busId: busId),
      builder: (context, trackingContextSnapshot) {
        if (trackingContextSnapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final trackingContext = trackingContextSnapshot.data ?? <String, dynamic>{};
        final stopLat = _toDouble(trackingContext['stopLatitude']);
        final stopLng = _toDouble(trackingContext['stopLongitude']);
        final stopName = trackingContext['stopName']?.toString();
        final scheduledTime = trackingContext['scheduledStopTime']?.toString();
        final stopLatLng = (stopLat != null && stopLng != null) ? LatLng(stopLat, stopLng) : null;

        return StreamBuilder<DataSnapshot>(
          stream: firebaseService.streamBusLocation(busId),
          builder: (context, snapshot) {
            if (snapshot.hasError) {
              return const Center(child: Text('Failed to load live bus location.'));
            }
            if (snapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
            }

            final raw = snapshot.data?.value;
            if (raw == null || raw is! Map) {
              return const Center(child: Text('No live location data yet.'));
            }

            final data = Map<String, dynamic>.from(raw as Map);
            final latitude = _toDouble(data['latitude']);
            final longitude = _toDouble(data['longitude']);
            if (latitude == null || longitude == null) {
              return const Center(child: Text('Invalid bus location data.'));
            }

            final latLng = LatLng(latitude, longitude);
            final heading = _toDouble(data['heading']) ?? 0;
            final speed = _toDouble(data['speed']);
            final timestamp = data['timestamp']?.toString() ?? 'Unknown';
            final etaResult = _buildEta(
              now: DateTime.now(),
              scheduledStopTimeRaw: scheduledTime,
              busLocation: latLng,
              stopLocation: stopLatLng,
              speedKmh: speed,
            );

            final markers = <Marker>{
              Marker(
                markerId: MarkerId('bus-$busId'),
                position: latLng,
                infoWindow: InfoWindow(
                  title: 'Bus $busId',
                  snippet: 'Live location',
                ),
                rotation: heading,
              ),
            };
            if (stopLatLng != null) {
              markers.add(
                Marker(
                  markerId: const MarkerId('parent-stop'),
                  position: stopLatLng,
                  infoWindow: InfoWindow(
                    title: stopName ?? 'Your stop',
                    snippet: scheduledTime == null ? null : 'Scheduled: $scheduledTime',
                  ),
                  icon: BitmapDescriptor.defaultMarkerWithHue(BitmapDescriptor.hueAzure),
                ),
              );
            }

            return Column(
              children: [
                Expanded(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(12),
                    child: GoogleMap(
                      initialCameraPosition: CameraPosition(target: latLng, zoom: 15),
                      myLocationEnabled: false,
                      myLocationButtonEnabled: false,
                      zoomControlsEnabled: true,
                      markers: markers,
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text('Bus: $busId'),
                            Text('Speed: ${speed?.toStringAsFixed(1) ?? '--'} km/h'),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Text('ETA: ${etaResult.etaLabel}'),
                        Text('ETA Mode: ${etaResult.modeLabel}'),
                        if (scheduledTime != null && scheduledTime.isNotEmpty)
                          Text('Scheduled stop time: $scheduledTime'),
                        if (stopName != null && stopName.isNotEmpty)
                          Text('Stop: $stopName'),
                        const SizedBox(height: 4),
                        Text('Updated: $timestamp'),
                      ],
                    ),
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
    required LatLng busLocation,
    required LatLng? stopLocation,
    required double? speedKmh,
  }) {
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
    required LatLng? stopLocation,
    required LatLng busLocation,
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
