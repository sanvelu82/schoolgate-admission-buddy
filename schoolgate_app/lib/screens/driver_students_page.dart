import 'dart:async';
import 'dart:io';
import 'dart:typed_data';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:geolocator/geolocator.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/connectivity_service.dart';
import '../services/local_storage_service.dart';
import 'driver_qr_attendance_page.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';
import '../utils/photo.dart';
import '../utils/attendance_status.dart';

class DriverStudentsPage extends StatefulWidget {
  final String? busId;
  final Position? lastPosition;
  final bool isAdmin;
  final VoidCallback? onExport;

  /// Admin screens only: long-press a student in the Absent list to mark them
  /// present. Off by default, so the driver's page never has it.
  final bool canMarkPresent;

  const DriverStudentsPage({
    Key? key,
    required this.busId,
    this.lastPosition,
    this.isAdmin = false,
    this.onExport,
    this.canMarkPresent = false,
  }) : super(key: key);

  @override
  State<DriverStudentsPage> createState() => _DriverStudentsPageState();
}

class _DriverStudentsPageState extends State<DriverStudentsPage> {
  AppPalette get p => context.palette;
  bool _isLoading = true;
  String _tripType = 'morning'; // 'morning' or 'evening'
  DateTime _selectedDate = DateTime.now();
  List<Map<String, dynamic>> _busStudents = [];
  Set<String> _morningScans = {};
  Set<String> _eveningScans = {};
  Set<String> _morningOtherBusScans = {};
  Set<String> _eveningOtherBusScans = {};
  List<Map<String, dynamic>> _morningGuestStudents = [];
  List<Map<String, dynamic>> _eveningGuestStudents = [];
  Map<String, List<Map<String, dynamic>>> _studentsByStop = {};
  Set<String> _emergencyPickups = {};
  String _activeFilter = 'Total';
  bool _isMarking = false; // one manual mark at a time

  // Track connectivity for offline sync
  StreamSubscription<bool>? _connectivitySub;
  bool _isOnline = true;

  @override
  void initState() {
    super.initState();
    _tripType = DateTime.now().hour < 12 ? 'morning' : 'evening';
    _fetchData();
    
    // Start connectivity monitoring
    final connectivity = ConnectivityService();
    connectivity.startMonitoring(onReconnect: () {
      if (mounted) {
        context.read<FirebaseService>().syncOfflineScans();
        _fetchData(); // Refresh data after sync
      }
    });
    _connectivitySub = connectivity.onlineStream.listen((online) {
      if (mounted) setState(() => _isOnline = online);
    });
  }

  @override
  void dispose() {
    _connectivitySub?.cancel();
    super.dispose();
  }

  @override
  void didUpdateWidget(DriverStudentsPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.busId != widget.busId) {
      _fetchData();
    }
  }

  Future<void> _fetchData() async {
    if (widget.busId == null || widget.busId!.trim().isEmpty) {
      setState(() => _isLoading = false);
      return;
    }

    setState(() => _isLoading = true);
    try {
      final firebase = context.read<FirebaseService>();
      
      // Fetch students for this bus
      final students = await firebase.getStudentsForBus(widget.busId!);
      
      // Group by stop
      final grouped = <String, List<Map<String, dynamic>>>{};
      for (final s in students) {
        final stop = s['pickupLocation']?.toString().trim() ?? 'Unknown Stop';
        grouped.putIfAbsent(stop, () => []).add(s);
      }
      
      // Sort students in each stop by name
      for (final list in grouped.values) {
        list.sort((a, b) => (a['studentFullName']?.toString() ?? '')
            .compareTo(b['studentFullName']?.toString() ?? ''));
      }

      // Fetch scans for selected date
      final morningScansList = await firebase.getTodayAttendanceForBus(widget.busId!, 'morning', targetDate: _selectedDate);
      final eveningScansList = await firebase.getTodayAttendanceForBus(widget.busId!, 'evening', targetDate: _selectedDate);
      
      final morningGuestScansList = await firebase.getTodayGuestScans('morning', targetDate: _selectedDate);
      final eveningGuestScansList = await firebase.getTodayGuestScans('evening', targetDate: _selectedDate);
      final pickupsList = await firebase.getTodayEmergencyPickups(targetDate: _selectedDate);
      
      final allStudents = await firebase.getAllStudents();
      
      final mScans = <String>{};
      final pScans = <String>{};
      for (final scan in morningScansList) {
        final sid = scan['studentId']?.toString();
        if (sid != null && sid.isNotEmpty) mScans.add(sid);
        if (scan['isPermittedGuest'] == true) {
           pScans.add(sid ?? '');
        }
      }
      
      final eScans = <String>{};
      for (final scan in eveningScansList) {
        final sid = scan['studentId']?.toString();
        if (sid != null && sid.isNotEmpty) eScans.add(sid);
        if (scan['isPermittedGuest'] == true) {
           pScans.add(sid ?? '');
        }
      }
      
      final mOtherBusScans = <String>{};
      for (final scan in morningGuestScansList) {
        if (scan['busId']?.toString() != widget.busId) {
          final sid = scan['studentId']?.toString();
          if (sid != null && sid.isNotEmpty) mOtherBusScans.add(sid);
        }
      }
      
      final eOtherBusScans = <String>{};
      for (final scan in eveningGuestScansList) {
        if (scan['busId']?.toString() != widget.busId) {
          final sid = scan['studentId']?.toString();
          if (sid != null && sid.isNotEmpty) eOtherBusScans.add(sid);
        }
      }

      final mGuestStudents = <Map<String, dynamic>>[];
      final eGuestStudents = <Map<String, dynamic>>[];
      
      for (final sid in pScans) {
        if (sid.isEmpty) continue;
        try {
           final student = allStudents.firstWhere((s) => s['docId'] == sid || s['id'] == sid);
           if (mScans.contains(sid)) mGuestStudents.add(student);
           if (eScans.contains(sid)) eGuestStudents.add(student);
        } catch (_) {}
      }
      
      final ePickups = <String>{};
      for (final p in pickupsList) {
        final studentsList = p['students'];
        if (studentsList is List) {
          for (final s in studentsList) {
            if (s is Map) {
              final sid = s['id']?.toString() ?? s['registrationNumber']?.toString();
              if (sid != null && sid.isNotEmpty) ePickups.add(sid);
            }
          }
        }
      }
      
      // Start caching photos in background
      _cacheStudentPhotos(students);
      _cacheStudentPhotos([...mGuestStudents, ...eGuestStudents]);

      if (mounted) {
        setState(() {
          _busStudents = students;
          _studentsByStop = grouped;
          _morningScans = mScans;
          _eveningScans = eScans;
          _morningOtherBusScans = mOtherBusScans;
          _eveningOtherBusScans = eOtherBusScans;
          _morningGuestStudents = mGuestStudents;
          _eveningGuestStudents = eGuestStudents;
          _emergencyPickups = ePickups;
          _isLoading = false;
        });
      }
    } catch (e) {
      debugPrint('Error fetching student data: $e');
      if (mounted) {
        setState(() => _isLoading = false);
      }
    }
  }

  /// Asks for confirmation, then saves a Present record for the selected trip.
  Future<void> _confirmMarkPresent(Map<String, dynamic> student) async {
    final studentId = student['docId']?.toString() ?? '';
    final busId = widget.busId ?? '';
    if (!widget.canMarkPresent || _isMarking || studentId.isEmpty || busId.isEmpty) return;

    final blocker = manualMarkBlocker(
      status: _getStudentStatus(student),
      selectedDate: _selectedDate,
      now: DateTime.now(),
    );
    if (blocker != null) {
      _showMessage(blocker, p.warning);
      return;
    }

    // Fixed now, so switching tabs cannot change which trip is saved.
    final trip = _tripType;
    final tripName = trip == 'morning' ? 'Morning Trip' : 'Evening Trip';
    final name = student['studentFullName']?.toString() ?? 'this student';
    HapticFeedback.mediumImpact();

    _isMarking = true;
    try {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: const Text('Mark as present?'),
          content: Text('$name\n$tripName, today\n\nThe parent will get the usual attendance message.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(dialogContext, true), child: const Text('Mark present')),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;

      final firebase = context.read<FirebaseService>();
      final adminId = context.read<AuthService>().currentUser?.id ?? '';
      if (!await ConnectivityService().checkNow()) {
        _showMessage('No internet connection. Nothing was saved.', p.danger);
        return;
      }

      // The driver may have scanned the student since this list was loaded. A
      // second record would send the parent a second message.
      final latest = await firebase.getTodayAttendanceForBus(busId, trip);
      final alreadyMarked = latest.any((scan) => scan['studentId']?.toString() == studentId);
      if (!alreadyMarked) {
        await firebase.recordDriverAttendanceScan(
          driverId: adminId,
          busId: busId,
          qrPayload: studentId,
          tripType: trip,
          markedManually: true,
        );
      }
      if (!mounted) return;
      setState(() => (trip == 'morning' ? _morningScans : _eveningScans).add(studentId));
      _showMessage(alreadyMarked ? '$name was already marked present' : '$name marked present', p.success);
    } catch (e) {
      debugPrint('Manual attendance failed: $e');
      if (mounted) _showMessage('Could not mark present. Check the list before trying again.', p.danger);
    } finally {
      _isMarking = false;
    }
  }

  void _showMessage(String message, Color color) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message), backgroundColor: color));
  }

  Future<void> _cacheStudentPhotos(List<Map<String, dynamic>> students) async {
    if (!mounted) return;
    try {
      final localStorage = LocalStorageService();
      for (final s in students) {
        final sid = s['docId']?.toString();
        final photoUrl = s['photoUrl']?.toString();
        if (sid == null || photoUrl == null || photoUrl.isEmpty) continue;
        
        // Check if already cached
        final existing = await localStorage.getStudentPhoto(sid);
        if (existing != null && existing.isNotEmpty) continue;
        
        // Download and cache
        try {
          // Small face-cropped thumbnail (a few KB) instead of the full upload.
          final request = await HttpClient().getUrl(Uri.parse(thumbUrl(photoUrl, 192)));
          final response = await request.close();
          if (response.statusCode == 200) {
            final bytes = await consolidateHttpClientResponseBytes(response);
            await localStorage.cacheStudentPhoto(studentId: sid, photoBytes: bytes);
            if (mounted) setState(() {}); // Trigger rebuild to show photo
          }
        } catch (e) {
          debugPrint('Failed to cache photo for $sid: $e');
        }
      }
    } catch (e) {
      debugPrint('Error in photo caching: $e');
    }
  }

  /// Whether the student appears in either set, by document ID or alternate ID.
  bool _inAny(Map<String, dynamic> student, List<Set<String>> sets) {
    final ids = [student['docId']?.toString(), student['id']?.toString()].whereType<String>();
    return ids.any((id) => sets.any((set) => set.contains(id)));
  }

  bool _scannedMorning(Map<String, dynamic> s) => _inAny(s, [_morningScans, _morningOtherBusScans]);
  bool _scannedEvening(Map<String, dynamic> s) => _inAny(s, [_eveningScans, _eveningOtherBusScans]);

  String _getStudentStatus(Map<String, dynamic> student) => attendanceStatus(
        tripType: _tripType,
        scannedMorning: _scannedMorning(student),
        scannedEvening: _scannedEvening(student),
        emergencyPickup: _inAny(student, [_emergencyPickups]),
      );

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return Center(child: CircularProgressIndicator(color: p.accent));
    }

    if (widget.busId == null || widget.busId!.trim().isEmpty) {
      return const ZestEmptyState(icon: Icons.directions_bus_rounded, title: 'No bus assigned', message: 'Ask the transport admin to assign your bus.');
    }

    int present = 0;
    int absent = 0;
    int missing = 0;
    int emergency = 0;

    for (final s in _busStudents) {
      final status = _getStudentStatus(s);
      if (status == 'Present') present++;
      else if (status == 'Absent') absent++;
      else if (status == 'Missing') missing++;
      else if (status == 'Emergency Pickup') emergency++;
    }

    Map<String, List<Map<String, dynamic>>> filteredStudentsByStop = {};
    for (final stop in _studentsByStop.keys) {
      final students = _studentsByStop[stop]!.where((s) {
        if (_activeFilter == 'Total') return true;
        return _getStudentStatus(s) == _activeFilter;
      }).toList();
      if (students.isNotEmpty) {
        filteredStudentsByStop[stop] = students;
      }
    }

    return Column(
      children: [
        // Top Controls
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 4, 18, 4),
          child: Column(
            children: [
              // Admin Date Selector
              if (widget.isAdmin)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 4),
                  decoration: BoxDecoration(
                    color: p.surface,
                    borderRadius: BorderRadius.circular(24),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      IconButton(
                        icon: Icon(Icons.chevron_left, color: p.accent),
                        onPressed: () {
                          setState(() => _selectedDate = _selectedDate.subtract(const Duration(days: 1)));
                          _fetchData();
                        },
                      ),
                      GestureDetector(
                        onTap: () async {
                          final picked = await showDatePicker(
                            context: context,
                            initialDate: _selectedDate,
                            firstDate: DateTime(2020),
                            lastDate: DateTime.now(),
                          );
                          if (picked != null) {
                            setState(() => _selectedDate = picked);
                            _fetchData();
                          }
                        },
                        child: Row(
                          children: [
                            Icon(Icons.calendar_today, size: 16, color: p.accent),
                            const SizedBox(width: 8),
                            Text(
                              "${_selectedDate.day}/${_selectedDate.month}/${_selectedDate.year}",
                              style: TextStyle(fontWeight: FontWeight.w600, color: p.textPrimary),
                            ),
                          ],
                        ),
                      ),
                      IconButton(
                        icon: Icon(Icons.chevron_right, color: p.accent),
                        onPressed: _selectedDate.day == DateTime.now().day && 
                                   _selectedDate.month == DateTime.now().month && 
                                   _selectedDate.year == DateTime.now().year
                            ? null
                            : () {
                                setState(() => _selectedDate = _selectedDate.add(const Duration(days: 1)));
                                _fetchData();
                              },
                      ),
                    ],
                  ),
                ),
              // Online/Offline Indicator
              if (!_isOnline)
                Container(
                  margin: const EdgeInsets.only(bottom: 12),
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                  decoration: BoxDecoration(
                    color: p.warningSoft,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.wifi_off_rounded, size: 16, color: p.warning),
                      const SizedBox(width: 8),
                      Text('Offline Mode (Scans will be saved)', style: TextStyle(color: p.warning, fontSize: 12, fontWeight: FontWeight.bold)),
                    ],
                  ),
                ),

              // Toggle
              ZestSegmented<String>(
                options: const [('morning', 'Morning Trip'), ('evening', 'Evening Trip')],
                value: _tripType,
                onChanged: (v) => setState(() {
                  _tripType = v;
                  _activeFilter = 'Total';
                }),
              ),
              const SizedBox(height: 12),
              // Stats. Boxes wrap onto a second row so none is hidden off-screen.
              LayoutBuilder(
                builder: (context, constraints) {
                  final evening = _tripType == 'evening';
                  final columns = evening ? 4 : 3;
                  final width = (constraints.maxWidth - 8 * (columns - 1)) / columns;
                  return Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      _buildStatColumn('Total', _busStudents.length.toString(), p.info, width),
                      _buildStatColumn('Present', present.toString(), p.success, width),
                      if (evening) _buildStatColumn('Missing', missing.toString(), p.danger, width),
                      _buildStatColumn('Absent', absent.toString(), p.textTertiary, width),
                      if (evening && emergency > 0)
                        _buildStatColumn('Emergency\nPickup', emergency.toString(), p.warning, width),
                    ],
                  );
                },
              ),
              if (_tripType == 'evening' && _morningScans.isEmpty && _morningOtherBusScans.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Text(
                    'No morning scans for this bus on this day, so Missing cannot be worked out.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 12, color: p.textSecondary),
                  ),
                ),
            ],
          ),
        ),

        // FAB replacement - big scan button
        if (!widget.isAdmin)
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 12, 18, 6),
          child: GestureDetector(
            onTap: () async {
              await Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => DriverQrAttendancePage(
                    busId: widget.busId,
                    lastPosition: widget.lastPosition,
                    tripType: _tripType,
                  ),
                ),
              );
              // Refresh when returning
              _fetchData();
            },
            child: AbsorbPointer(
              child: ZestPillButton(
                label: 'Scan student',
                icon: Icons.qr_code_scanner_rounded,
                onPressed: () {},
              ),
            ),
          ),
        ),

        if (widget.canMarkPresent && _activeFilter == AttendanceStatus.absent && filteredStudentsByStop.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(18, 6, 18, 0),
            child: Text(
              'Press and hold a student to mark them present',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, color: p.textSecondary),
            ),
          ),

        // List
        Expanded(
          child: _busStudents.isEmpty
              ? const ZestEmptyState(icon: Icons.people_alt_rounded, title: 'No students yet', message: 'No students assigned to this bus.')
              : (_activeFilter != 'Total' && filteredStudentsByStop.isEmpty)
              ? SingleChildScrollView(
                  child: ZestEmptyState(icon: Icons.checklist_rounded, title: 'No students in $_activeFilter'),
                )
              : ListView.builder(
                  padding: const EdgeInsets.fromLTRB(18, 8, 18, 24),
                  itemCount: filteredStudentsByStop.keys.length + 1,
                  itemBuilder: (context, index) {
                    if (index == filteredStudentsByStop.keys.length) {
                      final guestList = _tripType == 'morning' ? _morningGuestStudents : _eveningGuestStudents;
                      if (guestList.isEmpty || _activeFilter != 'Total') return const SizedBox.shrink();
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const SizedBox(height: 8),
                          Padding(
                            padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
                            child: Row(
                              children: [
                                Icon(Icons.people_outline, size: 20, color: p.accent),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    "Other Bus Student Here",
                                    style: TextStyle(fontWeight: FontWeight.w600, fontSize: 17, color: p.textPrimary, letterSpacing: -0.3),
                                  ),
                                ),
                              ],
                            ),
                          ),
                          ...guestList.map((s) => _buildStudentCard(s)).toList(),
                          const SizedBox(height: 24),
                        ],
                      );
                    }

                    final stopName = filteredStudentsByStop.keys.elementAt(index);
                    final studentsInStop = filteredStudentsByStop[stopName]!;
                    
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Stop Header
                        Padding(
                          padding: const EdgeInsets.fromLTRB(4, 12, 4, 10),
                          child: Row(
                            children: [
                              Icon(Icons.location_on_rounded, size: 18, color: p.accent),
                              const SizedBox(width: 6),
                              Expanded(
                                child: Text(
                                  stopName,
                                  style: TextStyle(fontWeight: FontWeight.w600, fontSize: 17, color: p.textPrimary, letterSpacing: -0.3),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(12)),
                                child: Text('${studentsInStop.length}', style: TextStyle(fontWeight: FontWeight.w600, color: p.textSecondary)),
                              )
                            ],
                          ),
                        ),
                        // Students in this stop
                        ...studentsInStop.map((s) => _buildStudentCard(s)).toList(),
                        const SizedBox(height: 12),
                      ],
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildStatColumn(String label, String value, Color color, double width) {
    final cleanLabel = label.replaceAll('\n', ' ');
    final isActive = _activeFilter == cleanLabel;
    return GestureDetector(
      onTap: () {
        setState(() {
          _activeFilter = isActive ? 'Total' : cleanLabel;
        });
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 200),
        width: width,
        padding: const EdgeInsets.fromLTRB(10, 12, 10, 12),
        decoration: BoxDecoration(
          color: isActive ? p.accent : p.surface,
          borderRadius: BorderRadius.circular(20),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(width: 7, height: 7, decoration: BoxDecoration(color: isActive ? p.onAccent : color, shape: BoxShape.circle)),
                const SizedBox(width: 5),
                Expanded(
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(cleanLabel, maxLines: 1, style: TextStyle(fontSize: 12, color: isActive ? p.onAccent : p.textSecondary, fontWeight: FontWeight.w500, letterSpacing: 0)),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: isActive ? p.onAccent : p.textPrimary, letterSpacing: -0.6, height: 1)),
          ],
        ),
      ),
    );
  }Widget _buildStudentCard(Map<String, dynamic> student) {
    final sid = student['docId']?.toString();
    final alternativeId = student['id']?.toString();
    final name = student['studentFullName']?.toString() ?? 'Unknown';
    final reg = student['registrationNumber']?.toString() ?? 'N/A';
    final cls = '${student['classApplyingFor'] ?? ''} ${student['section'] ?? ''}'.trim();
    
    bool isScannedNow = false;
    bool wasScannedMorning = false;
    
    bool isScannedOnOtherBus = false;
    
    if (_tripType == 'morning') {
      isScannedNow = (sid != null && _morningScans.contains(sid)) || (alternativeId != null && _morningScans.contains(alternativeId));
      wasScannedMorning = isScannedNow || (sid != null && _morningOtherBusScans.contains(sid)) || (alternativeId != null && _morningOtherBusScans.contains(alternativeId));
      isScannedOnOtherBus = (sid != null && _morningOtherBusScans.contains(sid)) || (alternativeId != null && _morningOtherBusScans.contains(alternativeId));
    } else {
      isScannedNow = (sid != null && _eveningScans.contains(sid)) || (alternativeId != null && _eveningScans.contains(alternativeId));
      wasScannedMorning = (sid != null && _morningScans.contains(sid)) || (alternativeId != null && _morningScans.contains(alternativeId)) ||
                          (sid != null && _morningOtherBusScans.contains(sid)) || (alternativeId != null && _morningOtherBusScans.contains(alternativeId));
      isScannedOnOtherBus = (sid != null && _eveningOtherBusScans.contains(sid)) || (alternativeId != null && _eveningOtherBusScans.contains(alternativeId));
    }
    
    // Determine card color
    Color bgColor = p.surface;
    Color borderColor = Colors.transparent;
    
    if (isScannedNow) {
      bgColor = p.successSoft;
      borderColor = p.success;
    } else if (isScannedOnOtherBus) {
      bgColor = p.warningSoft;
      borderColor = p.warning;
    } else if (_tripType == 'evening' && wasScannedMorning) {
      final isPickedUp = (sid != null && _emergencyPickups.contains(sid)) || (alternativeId != null && _emergencyPickups.contains(alternativeId));
      if (isPickedUp) {
        bgColor = p.warningSoft;
        borderColor = p.warning;
      } else {
        bgColor = p.dangerSoft;
        borderColor = p.danger;
      }
    } else if (_tripType == 'evening' && !wasScannedMorning && isScannedNow) {
      bgColor = p.infoSoft;
      borderColor = p.info;
    } else if (_tripType == 'evening' && wasScannedMorning) {
      // Missing in evening!
      bgColor = p.dangerSoft;
      borderColor = p.danger;
    }

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: bgColor,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: borderColor == Colors.transparent ? Colors.transparent : borderColor.withOpacity(0.55), width: 1.2),
      ),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        // Only in the Absent list on the admin screens.
        onLongPress: widget.canMarkPresent && _activeFilter == AttendanceStatus.absent
            ? () => _confirmMarkPresent(student)
            : null,
        leading: FutureBuilder<List<int>?>(
          future: sid != null ? LocalStorageService().getStudentPhoto(sid) : Future.value(null),
          builder: (context, snapshot) {
            final hasPhoto = snapshot.hasData && snapshot.data != null;
            return CircleAvatar(
              radius: 22,
              backgroundColor: isScannedNow ? p.success.withOpacity(0.18) : isScannedOnOtherBus ? p.warning.withOpacity(0.18) : (_tripType == 'evening' && wasScannedMorning ? p.danger.withOpacity(0.18) : p.surfaceAlt),
              backgroundImage: hasPhoto ? MemoryImage(Uint8List.fromList(snapshot.data!)) : null,
              child: hasPhoto ? null : Text(
                name.isNotEmpty ? name[0].toUpperCase() : '?',
                style: TextStyle(
                  color: isScannedNow ? p.success : isScannedOnOtherBus ? p.warning : (_tripType == 'evening' && wasScannedMorning ? p.danger : p.textSecondary),
                  fontWeight: FontWeight.w600
                ),
              ),
            );
          }
        ),
        title: Text(name, style: TextStyle(fontWeight: FontWeight.w500, fontSize: 15, color: p.textPrimary, letterSpacing: -0.2)),
        subtitle: Text('Reg: $reg • Class: $cls', style: TextStyle(fontSize: 12, color: p.textSecondary, letterSpacing: 0)),
        trailing: isScannedNow
            ? ZestCheckCircle(checked: true, color: p.success)
            : isScannedOnOtherBus
                ? Icon(Icons.directions_bus, color: p.warning)
                : (_tripType == 'evening' && wasScannedMorning)
                    ? Icon(Icons.warning_rounded, color: p.danger)
                    : const ZestCheckCircle(checked: false),
      ),
    );
  }

  Widget _buildGuestStudentCard(Map<String, dynamic> student) {
    final sid = student['docId']?.toString();
    final name = student['studentFullName']?.toString() ?? 'Unknown';
    final reg = student['registrationNumber']?.toString() ?? 'N/A';
    final cls = '${student['classApplyingFor'] ?? ''} ${student['section'] ?? ''}'.trim();
    
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      decoration: BoxDecoration(
        color: p.accentSoft,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: p.accent.withOpacity(0.55), width: 1.2),
      ),
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
        leading: FutureBuilder<List<int>?>(
          future: sid != null ? LocalStorageService().getStudentPhoto(sid) : Future.value(null),
          builder: (context, snapshot) {
            final hasPhoto = snapshot.hasData && snapshot.data != null;
            return CircleAvatar(
              backgroundColor: p.accentSoft,
              backgroundImage: hasPhoto ? MemoryImage(Uint8List.fromList(snapshot.data!)) : null,
              child: hasPhoto ? null : Text(
                name.isNotEmpty ? name[0].toUpperCase() : '?',
                style: TextStyle(
                  color: p.accent,
                  fontWeight: FontWeight.bold
                ),
              ),
            );
          }
        ),
        title: Text(name, style: TextStyle(fontWeight: FontWeight.w500, fontSize: 15, color: p.textPrimary, letterSpacing: -0.2)),
        subtitle: Text('Reg: $reg • Class: $cls', style: TextStyle(fontSize: 12, color: p.textSecondary, letterSpacing: 0)),
        trailing: ZestCheckCircle(checked: true, color: p.accent),
      ),
    );
  }
}
