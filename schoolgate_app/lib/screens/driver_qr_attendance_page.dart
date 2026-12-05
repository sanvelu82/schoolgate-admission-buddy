import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:audioplayers/audioplayers.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/local_storage_service.dart';
import '../services/connectivity_service.dart';
import '../utils/bus_match.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

class DriverQrAttendancePage extends StatefulWidget {
  final String? busId;
  final Position? lastPosition;
  final String tripType;

  const DriverQrAttendancePage({
    Key? key,
    required this.busId,
    required this.lastPosition,
    required this.tripType,
  }) : super(key: key);

  @override
  State<DriverQrAttendancePage> createState() => _DriverQrAttendancePageState();
}

class _DriverQrAttendancePageState extends State<DriverQrAttendancePage> {
  AppPalette get p => context.palette;
  final MobileScannerController _scannerController = MobileScannerController();
  final FlutterTts _flutterTts = FlutterTts();
  final AudioPlayer _audioPlayer = AudioPlayer();
  
  bool _isProcessing = false;
  final Set<String> _recentlyScanned = {};
  
  late LocalStorageService _localStorage;
  late FirebaseService _firebaseService;
  late ConnectivityService _connectivityService;
  
  List<Map<String, dynamic>> _allStudentsCache = [];

  /// The bus's current number, which can differ from its record ID.
  String? _busNumber;
  late Future<void> _busNumberLoad;

  @override
  void initState() {
    super.initState();
    _localStorage = LocalStorageService();
    _firebaseService = context.read<FirebaseService>();
    _connectivityService = ConnectivityService();
    
    _initTts();
    _preloadStudents();
    _busNumberLoad = _loadBusNumber();
  }

  /// Reads the bus's current number and keeps a copy for offline scans.
  Future<void> _loadBusNumber() async {
    final busId = (widget.busId ?? '').trim();
    if (busId.isEmpty) return;

    SharedPreferences? prefs;
    final cacheKey = 'bus_number_$busId';
    try {
      prefs = await SharedPreferences.getInstance();
      _busNumber ??= prefs.getString(cacheKey);
    } catch (e) {
      debugPrint('Bus number cache unavailable: $e');
    }

    try {
      final doc = await _firebaseService.buses.doc(busId).get().timeout(const Duration(seconds: 4));
      final data = doc.data() as Map<String, dynamic>?;
      final number = data?['busNumber']?.toString().trim();
      if (number != null && number.isNotEmpty) {
        _busNumber = number;
        await prefs?.setString(cacheKey, number);
      }
    } catch (e) {
      debugPrint('Failed to load bus number (offline?): $e');
    }
  }
  
  Future<void> _initTts() async {
    await _flutterTts.setLanguage("en-US");
    await _flutterTts.setSpeechRate(0.5);
    await _flutterTts.setVolume(1.0);
    await _flutterTts.setPitch(1.0);
  }
  
  Future<void> _preloadStudents() async {
    try {
      _allStudentsCache = await _firebaseService.getAllStudents();
    } catch (e) {
      debugPrint('Failed to preload students (offline?): $e');
      // If offline, we could fallback to local cache, but for now we'll do best-effort
    }
  }

  @override
  void dispose() {
    _scannerController.dispose();
    _flutterTts.stop();
    _audioPlayer.dispose();
    super.dispose();
  }

  Future<void> _handleScan(BarcodeCapture capture) async {
    if (_isProcessing || capture.barcodes.isEmpty) return;

    final barcode = capture.barcodes.first;
    final payload = barcode.rawValue;
    if (payload == null || payload.trim().isEmpty) return;

    // Prevent rapid re-scanning
    if (_recentlyScanned.contains(payload)) return;
    _recentlyScanned.add(payload);
    Future.delayed(const Duration(seconds: 5), () => _recentlyScanned.remove(payload));

    setState(() => _isProcessing = true);
    
    try {
      await _processPayload(payload);
    } catch (e) {
      debugPrint('Error processing scan: $e');
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: const Text('Error processing barcode. Please try again.'), backgroundColor: p.danger),
      );
    } finally {
      if (mounted) setState(() => _isProcessing = false);
    }
  }

  Future<void> _processPayload(String payload) async {
    final trimmedPayload = payload.trim();
    String? assignmentId;
    String? studentId;

    // Parse JSON
    if (trimmedPayload.startsWith('{')) {
      try {
        final decoded = jsonDecode(trimmedPayload);
        if (decoded is Map<String, dynamic>) {
          assignmentId = decoded['assignmentId']?.toString();
          studentId = decoded['studentId']?.toString();
        }
      } catch (_) {}
    }

    // Parse Fallback regex
    if (assignmentId == null) {
      final fromPrefix = RegExp(r'ASSIGN(?:MENT)?[:=]([A-Za-z0-9_-]+)', caseSensitive: false).firstMatch(trimmedPayload);
      if (fromPrefix != null) assignmentId = fromPrefix.group(1);
    }
    if (studentId == null) {
      final fromPrefix = RegExp(r'STUDENT[:=]([A-Za-z0-9_-]+)', caseSensitive: false).firstMatch(trimmedPayload);
      if (fromPrefix != null) studentId = fromPrefix.group(1);
    }
    
    // If no explicit prefix or JSON was found, assume the entire payload is the student ID
    if (studentId == null && assignmentId == null) {
      if (trimmedPayload.isNotEmpty) {
        studentId = trimmedPayload;
      } else {
        _flutterTts.speak("Invalid barcode format.");
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Invalid barcode format')));
        return;
      }
    }

    // Check if student belongs to this bus
    Map<String, dynamic>? studentData;
    if (studentId != null && _allStudentsCache.isNotEmpty) {
      try {
        studentData = _allStudentsCache.firstWhere((s) => s['docId'] == studentId || s['id'] == studentId);
      } catch (_) {}
    }
    
    final studentName = studentData?['studentFullName']?.toString() ?? 'Student';
    final studentVan = studentData?['vanNumber']?.toString();
    bool matchesThisBus() => studentBelongsToBus(studentBus: studentVan, busKeys: [widget.busId, _busNumber]);

    await _busNumberLoad;
    bool belongsToBus = matchesThisBus();
    if (!belongsToBus) {
      // Re-read once before alerting: the first read may have failed, or the
      // bus may have been renamed while the scanner was open.
      await _loadBusNumber();
      belongsToBus = matchesThisBus();
    }
    if (!mounted) return;

    if (!belongsToBus) {
      final gradeSection = '${studentData?['classApplyingFor'] ?? ''} - ${studentData?['section'] ?? ''}'.trim();
      final assignedBus = studentData?['vanNumber']?.toString() ?? 'Unknown';
      
      _firebaseService.sendAdminWrongBusAlert(
        studentName: studentName,
        gradeSection: gradeSection == '-' ? 'Unknown Grade' : gradeSection,
        assignedBus: assignedBus,
        currentBus: _busNumber ?? widget.busId ?? 'Unknown',
        studentId: studentId,
      );

      _audioPlayer.play(AssetSource('admin_warning.mp3'));
      await _flutterTts.speak("Student is not belong to this Buses, Please verify to accept.");
      final permit = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (context) => AlertDialog(
          title: Row(
            children: [
              Icon(Icons.warning_amber_rounded, color: p.warning, size: 28),
              const SizedBox(width: 8),
              const Text('Wrong Bus Alert'),
            ],
          ),
          content: Text('$studentName belongs to Bus ${studentData?['vanNumber']?.toString() ?? 'Unknown'}.\n\nDo you want to permit them on this bus?'),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: Text('Cancel', style: TextStyle(color: p.textTertiary, fontSize: 16)),
            ),
            ElevatedButton(
              onPressed: () => Navigator.of(context).pop(true),
              style: ElevatedButton.styleFrom(backgroundColor: p.warning),
              child: const Text('Permit', style: TextStyle(fontSize: 16)),
            ),
          ],
        ),
      );
      
      if (permit != true) {
        return; // Driver cancelled
      }
    }

    // Proceed to mark attendance
    await _recordAttendance(
      payload: trimmedPayload,
      studentId: studentId,
      assignmentId: assignmentId,
      studentName: studentName,
      isPermittedGuest: !belongsToBus,
    );
  }

  Future<void> _recordAttendance({
    required String payload,
    String? studentId,
    String? assignmentId,
    required String studentName,
    required bool isPermittedGuest,
  }) async {
    final driverId = context.read<AuthService>().currentUser?.id ?? '';
    final busId = widget.busId ?? '';
    
    final isOnline = await _connectivityService.checkNow();
    
    if (isOnline) {
      // Save directly to Firebase
      try {
        await _firebaseService.recordDriverAttendanceScan(
          driverId: driverId,
          busId: busId,
          qrPayload: payload,
          latitude: widget.lastPosition?.latitude,
          longitude: widget.lastPosition?.longitude,
          speedKmh: widget.lastPosition != null ? (widget.lastPosition!.speed * 3.6) : null,
          tripType: widget.tripType,
          isPermittedGuest: isPermittedGuest,
        );
        _flutterTts.speak("$studentName, attendance marked successfully");
        _showSuccess(studentName, isOnline: true);
      } catch (e) {
        // Fallback to offline on error
        await _saveOffline(driverId, busId, payload, studentId, assignmentId, studentName, isPermittedGuest);
      }
    } else {
      // Save offline
      await _saveOffline(driverId, busId, payload, studentId, assignmentId, studentName, isPermittedGuest);
    }
  }
  
  Future<void> _saveOffline(String driverId, String busId, String payload, String? studentId, String? assignmentId, String studentName, bool isPermitted) async {
    await _localStorage.insertOfflineScan(
      driverId: driverId,
      busId: busId,
      qrPayload: payload,
      studentId: studentId,
      assignmentId: assignmentId,
      studentName: studentName,
      latitude: widget.lastPosition?.latitude,
      longitude: widget.lastPosition?.longitude,
      speedKmh: widget.lastPosition != null ? (widget.lastPosition!.speed * 3.6) : null,
      tripType: widget.tripType,
      isPermittedGuest: isPermitted,
    );
    _flutterTts.speak("$studentName, attendance saved offline");
    _showSuccess(studentName, isOnline: false);
  }

  void _showSuccess(String studentName, {required bool isOnline}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            const Icon(Icons.check_circle, color: Colors.white),
            const SizedBox(width: 8),
            Expanded(child: Text(isOnline ? '$studentName marked present' : '$studentName saved offline')),
          ],
        ),
        backgroundColor: isOnline ? p.success : p.warning,
        duration: const Duration(seconds: 2),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final frame = _isProcessing ? p.warning : p.accent;
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        children: [
          MobileScanner(
            controller: _scannerController,
            onDetect: _handleScan,
          ),

          // Scanner frame
          Center(
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 200),
              width: 260,
              height: 260,
              decoration: BoxDecoration(
                border: Border.all(color: frame, width: 3),
                borderRadius: BorderRadius.circular(36),
              ),
            ),
          ),

          if (_isProcessing)
            Center(
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 18),
                decoration: BoxDecoration(color: const Color(0xE61C1D21), borderRadius: BorderRadius.circular(24)),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(color: p.accent, strokeWidth: 3),
                    const SizedBox(height: 14),
                    const Text('Processing…', style: TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600)),
                  ],
                ),
              ),
            ),

          // Top bar: back, centred title, flip camera
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Row(
                children: [
                  _glassButton(Icons.arrow_back_rounded, () => Navigator.of(context).maybePop()),
                  const Expanded(
                    child: Text(
                      'Scan barcode',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w600, letterSpacing: -0.2),
                    ),
                  ),
                  _glassButton(Icons.flip_camera_ios_rounded, () => _scannerController.switchCamera()),
                ],
              ),
            ),
          ),

          // Info card
          Positioned(
            bottom: 32,
            left: 18,
            right: 18,
            child: SafeArea(
              top: false,
              child: Container(
                padding: const EdgeInsets.fromLTRB(16, 16, 20, 16),
                decoration: BoxDecoration(
                  color: const Color(0xF22A2C32),
                  borderRadius: BorderRadius.circular(26),
                ),
                child: Row(
                  children: [
                    ZestRingIcon(
                      icon: widget.tripType == 'morning' ? Icons.wb_sunny_rounded : Icons.nights_stay_rounded,
                      color: p.accent,
                      fill: const Color(0xFF393B43),
                      size: 52,
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(
                            widget.tripType == 'morning' ? 'Morning trip' : 'Evening trip',
                            style: const TextStyle(color: Colors.white, fontSize: 17, fontWeight: FontWeight.w600, letterSpacing: -0.3),
                          ),
                          const SizedBox(height: 3),
                          const Text(
                            'Point camera at student barcode to mark attendance',
                            style: TextStyle(color: Color(0xFFA3A5AD), fontSize: 13, height: 1.3),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          )
        ],
      ),
    );
  }

  Widget _glassButton(IconData icon, VoidCallback onTap) {
    return Material(
      color: const Color(0x99000000),
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: SizedBox(width: 44, height: 44, child: Icon(icon, color: Colors.white, size: 21)),
      ),
    );
  }
}
