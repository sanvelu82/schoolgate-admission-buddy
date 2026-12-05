import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';

import '../theme/app_theme.dart';
import '../widgets/zest.dart';
import 'driver_students_page.dart';

/// Lets the transport admin scan students for one bus, using the same page as
/// the driver: trip switch, counts, scan button and student list.
class BusScanScreen extends StatefulWidget {
  final String busId;
  final String busNumber;

  const BusScanScreen({super.key, required this.busId, required this.busNumber});

  @override
  State<BusScanScreen> createState() => _BusScanScreenState();
}

class _BusScanScreenState extends State<BusScanScreen> {
  Position? _position;

  @override
  void initState() {
    super.initState();
    _loadPosition();
  }

  /// The scan position decides whether parents are told the child is at school
  /// or on the bus. Used only if location access is already allowed.
  Future<void> _loadPosition() async {
    try {
      final permission = await Geolocator.checkPermission();
      if (permission != LocationPermission.always && permission != LocationPermission.whileInUse) return;
      final position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
        timeLimit: const Duration(seconds: 10),
      );
      if (mounted) setState(() => _position = position);
    } catch (e) {
      debugPrint('Bus scan: position unavailable: $e');
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.palette.background,
      appBar: ZestTopBar(title: 'Scan ${widget.busNumber.toUpperCase()}'),
      body: DriverStudentsPage(busId: widget.busId, lastPosition: _position, canMarkPresent: true),
    );
  }
}
