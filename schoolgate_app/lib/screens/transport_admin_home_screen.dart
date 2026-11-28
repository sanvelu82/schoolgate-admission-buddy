import 'package:flutter/material.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:provider/provider.dart';
import 'dart:async';
import 'package:audioplayers/audioplayers.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'bus_tracking_screen.dart';
import 'bus_dashboard_screen.dart';
import '../theme/app_theme.dart';
import '../widgets/theme_mode_switch.dart';
import '../widgets/zest.dart';

class TransportAdminHomeScreen extends StatefulWidget {
  const TransportAdminHomeScreen({Key? key}) : super(key: key);

  @override
  State<TransportAdminHomeScreen> createState() => _TransportAdminHomeScreenState();
}

class _TransportAdminHomeScreenState extends State<TransportAdminHomeScreen> {
  AppPalette get p => context.palette;
  int _selectedIndex = 0;
  Map<String, String> _driverNames = {};
  StreamSubscription? _alertSubscription;
  final AudioPlayer _audioPlayer = AudioPlayer();
  final DateTime _initTime = DateTime.now();

  bool _isInitialAlertLoad = true;

  @override
  void initState() {
    super.initState();
    // Subscribe to admin tracking alerts only for this admin session.
    try {
      FirebaseMessaging.instance.subscribeToTopic('admin_alerts');
    } catch (e) {
      print('Failed to subscribe to admin alerts: $e');
    }

    _alertSubscription = FirebaseFirestore.instance
        .collection('adminAlerts')
        .where('isRead', isEqualTo: false)
        .snapshots()
        .listen((snapshot) {
      if (_isInitialAlertLoad) {
        _isInitialAlertLoad = false;
        return; // Skip playing sound for existing alerts on initial load
      }

      for (var change in snapshot.docChanges) {
        if (change.type == DocumentChangeType.added) {
          final data = change.doc.data();
          if (data != null) {
            _audioPlayer.play(AssetSource('admin_warning.mp3'));
            ScaffoldMessenger.of(context).showSnackBar(
              SnackBar(
                content: Text(data['message'] ?? 'Wrong Bus Alert', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                backgroundColor: p.danger,
                duration: const Duration(seconds: 10),
              ),
            );
          }
        }
      }
    });

    _loadDriverNames();
  }

  @override
  void dispose() {
    _alertSubscription?.cancel();
    _audioPlayer.dispose();
    // Unsubscribe from admin topic when leaving this screen (e.g., logout).
    // This prevents a previously-admin device from receiving admin alerts
    // after switching to a parent or other role.
    try {
      FirebaseMessaging.instance.unsubscribeFromTopic('admin_alerts');
    } catch (_) {}
    super.dispose();
  }

  Future<void> _loadDriverNames() async {
    try {
      final names = await context.read<FirebaseService>().getAllDriverNames();
      debugPrint('LOADED DRIVER NAMES MAP: $names');
      if (mounted) {
        setState(() => _driverNames = names);
      }
    } catch (e) {
      debugPrint('Failed to load driver names: $e');
    }
  }

  void _showFuelBillForm(String busId, String busNumber) {
    final amountController = TextEditingController();
    final litresController = TextEditingController();
    final odometerController = TextEditingController();

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (context) => ZestFormTheme(child: Container(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
          left: 20, right: 20, top: 24,
        ),
        decoration: BoxDecoration(
          color: p.surface,
          borderRadius: const BorderRadius.only(topLeft: Radius.circular(30), topRight: Radius.circular(30)),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Log Fuel for ${busNumber.toUpperCase()}',
                style: TextStyle(fontSize: 21, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.4),
              ),
              const SizedBox(height: 20),
              TextField(
                controller: amountController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: 'Amount (₹)',
                  prefixIcon: const Icon(Icons.currency_rupee),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: litresController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: 'Litres',
                  prefixIcon: const Icon(Icons.local_gas_station),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: odometerController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: 'Odometer Reading',
                  prefixIcon: const Icon(Icons.speed),
                ),
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: p.accent,
                    foregroundColor: p.onAccent,
                    padding: const EdgeInsets.symmetric(vertical: 18),
                    shape: const StadiumBorder(),
                  ),
                  onPressed: () async {
                    if (amountController.text.isEmpty) return;
                    try {
                      await FirebaseFirestore.instance.collection('fuelBills').add({
                        'busId': busId,
                        'busNumber': busNumber,
                        'amount': double.tryParse(amountController.text) ?? 0.0,
                        'litres': double.tryParse(litresController.text) ?? 0.0,
                        'odometer': double.tryParse(odometerController.text) ?? 0.0,
                        'date': FieldValue.serverTimestamp(),
                        'loggedBy': context.read<AuthService>().currentUser?.name ?? 'Admin',
                      });
                      Navigator.pop(context);
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Fuel Bill Logged Successfully!')));
                    } catch (e) {
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
                    }
                  },
                  child: const Text('Save Fuel Bill', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                ),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      )),
    );
  }

  Widget _buildHomeTab(BuildContext context) {
    final firebaseService = context.read<FirebaseService>();
    final adminName = context.read<AuthService>().currentUser?.name ?? 'Admin';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        ZestHeader(
          child: ZestGreetingHeader(
                name: adminName,
                subtitle: 'Transport Admin · Sri Vinayaga Vidyalaya',
                actions: [
                  ZestCircleButton(icon: Icons.person_outline_rounded, onTap: () => setState(() => _selectedIndex = 1)),
                ],
              ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(kZestGutter, 2, kZestGutter, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Tracking Toggle
              StreamBuilder<DocumentSnapshot>(
                stream: FirebaseFirestore.instance.collection('app_settings').doc('global').snapshots(),
                builder: (context, snapshot) {
                  final isEnabled = snapshot.data?.data() is Map<String, dynamic> 
                      ? ((snapshot.data!.data() as Map<String, dynamic>)['parentTrackingEnabled'] ?? true) as bool
                      : true;
                  return ZestHeroCard(
                    title: 'Parent Tracking View',
                    subtitle: isEnabled ? 'Parents can see live bus location' : 'Live location hidden from parents',
                    icon: Icons.visibility_rounded,
                    trailing: Switch(
                      value: isEnabled,
                      activeColor: p.accent,
                      activeTrackColor: Colors.white,
                      inactiveThumbColor: Colors.white,
                      inactiveTrackColor: Colors.white24,
                      trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
                      onChanged: (val) {
                        FirebaseFirestore.instance.collection('app_settings').doc('global').set(
                          {'parentTrackingEnabled': val},
                          SetOptions(merge: true),
                        );
                      },
                    ),
                  );
                },
              ),
              const SizedBox(height: 24),
              const ZestSectionTitle('Buses', action: 'Tap a bus for details'),
            ],
          ),
        ),

        // Bus List
        Expanded(
          child: StreamBuilder<QuerySnapshot>(
            stream: firebaseService.buses.snapshots(),
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return Center(child: Text('Error: ${snapshot.error}', style: TextStyle(color: p.textTertiary)));
              }
              if (snapshot.connectionState == ConnectionState.waiting) {
                return Center(child: CircularProgressIndicator(color: p.accent));
              }
              final docs = snapshot.data?.docs ?? [];
              if (docs.isEmpty) {
                return const ZestEmptyState(icon: Icons.directions_bus_rounded, title: 'No buses found');
              }

              return ListView.builder(
                padding: const EdgeInsets.fromLTRB(kZestGutter, 14, kZestGutter, 120),
                itemCount: docs.length,
                itemBuilder: (context, index) {
                  final doc = docs[index];
                  final data = doc.data() as Map<String, dynamic>;
                  final busId = doc.id;
                  final busNumber = data['busNumber']?.toString()
                      ?? data['registrationNumber']?.toString()
                      ?? data['vehicleNumber']?.toString()
                      ?? data['number']?.toString()
                      ?? busId;
                  final rawIdOrPhone = data['driverName']?.toString() 
                      ?? data['driver']?.toString() 
                      ?? data['driverId']?.toString() 
                      ?? data['driver_id']?.toString()
                      ?? data['driverPhone']?.toString()
                      ?? data['phone']?.toString()
                      ?? data['assignedDriver']?.toString()
                      ?? '';
                      
                  String driverDisplayName = 'No driver';
                  
                  // First, try to get the driver assigned to this bus ID (web portal logic)
                  final busAssignedDriver = _driverNames['bus_$busId'];
                  
                  if (busAssignedDriver != null && busAssignedDriver.isNotEmpty) {
                    driverDisplayName = busAssignedDriver;
                  } else if (rawIdOrPhone.isNotEmpty) {
                    final cleanPhone = rawIdOrPhone.replaceAll(RegExp(r'\D'), '');
                    driverDisplayName = _driverNames[rawIdOrPhone] ?? _driverNames[cleanPhone] ?? rawIdOrPhone;
                    if (driverDisplayName.isEmpty) driverDisplayName = 'No driver';
                  }
                  
                  final isActive = data['isActive'] == true || data['status'] == 'active';

                  final colors = [p.textPrimary];
                  final cardColor = colors[index % colors.length];

                  final gpsBlocked = data['stopLocationUpload'] == true;
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 14),
                    child: ZestCard(
                      onTap: () {
                        Navigator.push(
                          context,
                          MaterialPageRoute(builder: (_) => BusDashboardScreen(busId: busId, busNumber: busNumber)),
                        );
                      },
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            children: [
                              ZestRingIcon(icon: Icons.directions_bus_rounded, color: cardColor, progress: isActive ? 0.85 : 0.3, size: 52),
                              const SizedBox(width: 14),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      busNumber.toUpperCase(),
                                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.2),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      'Driver: $driverDisplayName',
                                      style: TextStyle(fontSize: 13, color: p.textSecondary, letterSpacing: 0),
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ],
                                ),
                              ),
                              ZestChip(
                                label: isActive ? 'Active' : 'Offline',
                                color: isActive ? p.success : p.textSecondary,
                                background: isActive ? p.successSoft : p.surfaceAlt,
                              ),
                            ],
                          ),
                          const SizedBox(height: 14),
                          Divider(height: 1, color: p.border.withOpacity(0.7)),
                          const SizedBox(height: 12),
                          Row(
                            children: [
                              Expanded(
                                child: _busAction(
                                  icon: Icons.local_gas_station_rounded,
                                  label: 'Log Fuel',
                                  color: p.warning,
                                  onTap: () => _showFuelBillForm(busId, busNumber),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: _busAction(
                                  icon: gpsBlocked ? Icons.play_arrow_rounded : Icons.stop_rounded,
                                  label: gpsBlocked ? 'Resume GPS' : 'Stop GPS',
                                  color: gpsBlocked ? p.danger : p.textSecondary,
                                  onTap: () async {
                                    try {
                                      final currentBlockState = data['stopLocationUpload'] == true;
                                      await FirebaseFirestore.instance.collection('buses').doc(busId).update({
                                        'stopLocationUpload': !currentBlockState,
                                      });
                                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                                        content: Text(!currentBlockState ? 'Location upload blocked for $busNumber' : 'Location upload resumed for $busNumber'),
                                        backgroundColor: !currentBlockState ? p.danger : p.success,
                                      ));
                                    } catch (e) {
                                      debugPrint('Error toggling location upload: $e');
                                    }
                                  },
                                ),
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
            ),
          ),
        ],
      );
  }

  Widget _busAction({required IconData icon, required String label, required Color color, required VoidCallback onTap}) {
    return Material(
      color: p.surfaceAlt,
      shape: const StadiumBorder(),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: SizedBox(
          height: 42,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 17, color: color),
              const SizedBox(width: 6),
              Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: color == p.textSecondary ? p.textPrimary : color, letterSpacing: 0)),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildProfileTab(BuildContext context) {
    final adminName = context.read<AuthService>().currentUser?.name ?? 'Admin';
    final adminEmail = context.read<AuthService>().currentUser?.email ?? 'admin@school.com';

    return ZestProfileView(
      name: adminName,
      role: 'Transport Admin',
      rows: [
        (Icons.person_rounded, 'Full name', adminName),
        (Icons.email_rounded, 'Email', adminEmail),
      ],
      appearance: const ThemeModeSwitch(),
      onLogout: () async {
        await context.read<AuthService>().logout();
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: p.background,
      body: _selectedIndex == 0 ? _buildHomeTab(context) : _buildProfileTab(context),
      bottomNavigationBar: ZestBottomBar(
        currentIndex: _selectedIndex,
        onTap: (index) => setState(() => _selectedIndex = index),
        items: const [
          ZestNavItem(icon: Icons.home_outlined, activeIcon: Icons.home_rounded, label: 'Home'),
          ZestNavItem(icon: Icons.person_outline_rounded, activeIcon: Icons.person_rounded, label: 'Profile'),
        ],
      ),
    );
  }
}
