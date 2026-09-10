import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:geolocator/geolocator.dart';
import 'package:provider/provider.dart';
import 'package:flutter_tts/flutter_tts.dart';

import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/local_storage_service.dart';
import '../services/connectivity_service.dart';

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
  final MobileScannerController _scannerController = MobileScannerController();
  final FlutterTts _flutterTts = FlutterTts();
  
  bool _isProcessing = false;
  final Set<String> _recentlyScanned = {};
  
  late LocalStorageService _localStorage;
  late FirebaseService _firebaseService;
  late ConnectivityService _connectivityService;
  
  List<Map<String, dynamic>> _allStudentsCache = [];

  @override
  void initState() {
    super.initState();
    _localStorage = LocalStorageService();
    _firebaseService = context.read<FirebaseService>();
    _connectivityService = ConnectivityService();
    
    _initTts();
    _preloadStudents();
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
        const SnackBar(content: Text('Error processing barcode. Please try again.'), backgroundColor: Colors.red),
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
    final studentVan = (studentData?['vanNumber']?.toString() ?? '').toLowerCase().trim();
    final currentBusId = (widget.busId ?? '').toLowerCase().trim();
    
    bool belongsToBus = false;
    if (studentVan.isNotEmpty && currentBusId.isNotEmpty) {
      belongsToBus = studentVan == currentBusId || studentVan.contains(currentBusId) || currentBusId.contains(studentVan);
    } else {
      // If we can't verify (e.g. offline and no cache), assume they belong to avoid blocking, 
      // or we can prompt. Let's assume belongs for safety, or we could strict check.
      belongsToBus = true; // Fallback
    }

    if (!belongsToBus) {
      await _flutterTts.speak("Student is not belong to this Buses, Please verify to accept.");
      final permit = await showDialog<bool>(
        context: context,
        barrierDismissible: false,
        builder: (context) => AlertDialog(
          title: const Row(
            children: [
              Icon(Icons.warning_amber_rounded, color: Colors.orange, size: 28),
              SizedBox(width: 8),
              Text('Wrong Bus Alert'),
            ],
          ),
          content: Text('$studentName belongs to Bus ${studentData?['vanNumber']?.toString() ?? 'Unknown'}.\n\nDo you want to permit them on this bus?'),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Cancel', style: TextStyle(color: Colors.grey, fontSize: 16)),
            ),
            ElevatedButton(
              onPressed: () => Navigator.of(context).pop(true),
              style: ElevatedButton.styleFrom(backgroundColor: Colors.orange),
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
        backgroundColor: isOnline ? Colors.green : Colors.orange.shade700,
        duration: const Duration(seconds: 2),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        leading: const BackButton(color: Colors.white),
        title: const Text('Scan barcode', style: TextStyle(color: Colors.white)),
        actions: [
          IconButton(
            icon: const Icon(Icons.flip_camera_ios, color: Colors.white),
            onPressed: () => _scannerController.switchCamera(),
          ),
        ],
      ),
      body: Stack(
        children: [
          MobileScanner(
            controller: _scannerController,
            onDetect: _handleScan,
          ),
          
          // Scanner Overlay Guide
          Center(
            child: Container(
              width: 250,
              height: 250,
              decoration: BoxDecoration(
                border: Border.all(color: _isProcessing ? Colors.orange : Colors.pink, width: 3),
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
          
          if (_isProcessing)
            const Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  CircularProgressIndicator(color: Colors.pink),
                  SizedBox(height: 16),
                  Text('Processing...', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
                ],
              ),
            ),
            
          // Info Box
          Positioned(
            bottom: 40,
            left: 20,
            right: 20,
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: Colors.black54,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    'Trip: ${widget.tripType.toUpperCase()}',
                    style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Point camera at student barcode to mark attendance',
                    style: TextStyle(color: Colors.white70, fontSize: 14),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          )
        ],
      ),
    );
  }
}
