import 'package:flutter/material.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'bus_tracking_screen.dart';
import 'bus_dashboard_screen.dart';

class TransportAdminHomeScreen extends StatefulWidget {
  const TransportAdminHomeScreen({Key? key}) : super(key: key);

  @override
  State<TransportAdminHomeScreen> createState() => _TransportAdminHomeScreenState();
}

class _TransportAdminHomeScreenState extends State<TransportAdminHomeScreen> {
  int _selectedIndex = 0;
  Map<String, String> _driverNames = {};

  @override
  void initState() {
    super.initState();
    // Subscribe to admin tracking alerts only for this admin session.
    try {
      FirebaseMessaging.instance.subscribeToTopic('admin_alerts');
    } catch (e) {
      print('Failed to subscribe to admin alerts: $e');
    }

    _loadDriverNames();
  }

  @override
  void dispose() {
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
      builder: (context) => Container(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
          left: 20, right: 20, top: 24,
        ),
        decoration: const BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.only(topLeft: Radius.circular(24), topRight: Radius.circular(24)),
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Log Fuel for ${busNumber.toUpperCase()}',
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Color(0xFF1A1A2E)),
              ),
              const SizedBox(height: 20),
              TextField(
                controller: amountController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: 'Amount (₹)',
                  prefixIcon: const Icon(Icons.currency_rupee),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: litresController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: 'Litres',
                  prefixIcon: const Icon(Icons.local_gas_station),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: odometerController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: 'Odometer Reading',
                  prefixIcon: const Icon(Icons.speed),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                ),
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF4F46E5),
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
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
                  child: const Text('Save Fuel Bill', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.white)),
                ),
              ),
              const SizedBox(height: 24),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildHomeTab(BuildContext context) {
    final firebaseService = context.read<FirebaseService>();
    final adminName = context.read<AuthService>().currentUser?.name ?? 'Admin';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        // Bright & Beautiful Gradient Header
        Container(
          width: double.infinity,
          padding: const EdgeInsets.only(top: 60, left: 24, right: 24, bottom: 30),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              colors: [Colors.pink.shade600, Colors.pinkAccent.shade200], // Vibrant Pink
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
            ),
            borderRadius: const BorderRadius.only(
              bottomLeft: Radius.circular(30),
              bottomRight: Radius.circular(30),
            ),
            boxShadow: const [
              BoxShadow(color: Colors.black12, blurRadius: 15, offset: Offset(0, 5))
            ],
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Expanded(
                    child: Row(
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
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('SVV HI - TECH', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w900, letterSpacing: 0.3)),
                              const Text('SRI VINAYAGA VIDYALAYA', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700), overflow: TextOverflow.ellipsis),
                              const Text('TRANSPORT PORTAL', style: TextStyle(color: Colors.white70, fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: 1.2)),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                  CircleAvatar(
                    radius: 24,
                    backgroundColor: Colors.white,
                    child: Text(
                      adminName.isNotEmpty ? adminName[0].toUpperCase() : 'A',
                      style: const TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Colors.pink),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              Text('Welcome back, $adminName!', style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.bold)),
              const SizedBox(height: 16),
              // Tracking Toggle
              StreamBuilder<DocumentSnapshot>(
                stream: FirebaseFirestore.instance.collection('app_settings').doc('global').snapshots(),
                builder: (context, snapshot) {
                  final isEnabled = snapshot.data?.data() is Map<String, dynamic> 
                      ? ((snapshot.data!.data() as Map<String, dynamic>)['parentTrackingEnabled'] ?? true) as bool
                      : true;
                  return Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.white.withOpacity(0.2),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text('Parent Tracking View', style: TextStyle(color: Colors.white, fontWeight: FontWeight.bold)),
                        Switch(
                          value: isEnabled,
                          activeColor: Colors.white,
                          activeTrackColor: Colors.green.shade400,
                          onChanged: (val) {
                            FirebaseFirestore.instance.collection('app_settings').doc('global').set(
                              {'parentTrackingEnabled': val},
                              SetOptions(merge: true),
                            );
                          },
                        ),
                      ],
                    ),
                  );
                },
              ),
            ],
          ),
        ),

        // Bus List
        Expanded(
          child: StreamBuilder<QuerySnapshot>(
            stream: firebaseService.buses.snapshots(),
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return Center(child: Text('Error: ${snapshot.error}', style: const TextStyle(color: Colors.grey)));
              }
              if (snapshot.connectionState == ConnectionState.waiting) {
                return const Center(child: CircularProgressIndicator(color: Color(0xFF4F46E5)));
              }
              final docs = snapshot.data?.docs ?? [];
              if (docs.isEmpty) {
                return const Center(child: Text('No buses found', style: TextStyle(color: Colors.grey, fontSize: 18)));
              }

              return ListView.builder(
                padding: const EdgeInsets.fromLTRB(20, 24, 20, 24),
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

                  final colors = [
                    const Color(0xFF4F46E5), const Color(0xFF0EA5E9), const Color(0xFF10B981),
                    const Color(0xFFF59E0B), const Color(0xFFEC4899), const Color(0xFF8B5CF6),
                  ];
                  final cardColor = colors[index % colors.length];

                  return Padding(
                    padding: const EdgeInsets.only(bottom: 16),
                    child: Container(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(20),
                        boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 15, offset: const Offset(0, 5))],
                      ),
                      child: Material(
                        color: Colors.transparent,
                        child: InkWell(
                          borderRadius: BorderRadius.circular(20),
                          onTap: () {
                            Navigator.push(
                              context,
                              MaterialPageRoute(builder: (_) => BusDashboardScreen(busId: busId, busNumber: busNumber)),
                            );
                          },
                          child: Padding(
                            padding: const EdgeInsets.all(20),
                            child: Row(
                              children: [
                                // Vibrant Bus Icon
                                Container(
                                  width: 56,
                                  height: 56,
                                  decoration: BoxDecoration(
                                    color: cardColor.withOpacity(0.1),
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                  child: Icon(Icons.directions_bus_rounded, color: cardColor, size: 28),
                                ),
                                const SizedBox(width: 16),

                                // Bus info
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        busNumber.toUpperCase(),
                                        style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800, color: Color(0xFF1A1A2E), letterSpacing: 0.3),
                                      ),
                                      const SizedBox(height: 6),
                                      Row(
                                        children: [
                                          Icon(Icons.person_rounded, size: 14, color: Colors.grey.shade500),
                                          const SizedBox(width: 4),
                                          Flexible(
                                            child: Text(
                                              driverDisplayName,
                                              style: TextStyle(fontSize: 13, color: Colors.grey.shade600, fontWeight: FontWeight.w500),
                                              overflow: TextOverflow.ellipsis,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                ),

                                // Status & Action
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                      decoration: BoxDecoration(
                                        color: isActive ? Colors.green.shade50 : Colors.grey.shade100,
                                        borderRadius: BorderRadius.circular(20),
                                        border: Border.all(color: isActive ? Colors.green.shade200 : Colors.grey.shade300),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Container(width: 6, height: 6, decoration: BoxDecoration(color: isActive ? Colors.green : Colors.grey, shape: BoxShape.circle)),
                                          const SizedBox(width: 4),
                                          Text(isActive ? 'Active' : 'Offline', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: isActive ? Colors.green.shade700 : Colors.grey.shade600)),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(height: 12),
                                    InkWell(
                                      onTap: () => _showFuelBillForm(busId, busNumber),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                        decoration: BoxDecoration(
                                          color: Colors.orange.shade50,
                                          borderRadius: BorderRadius.circular(8),
                                          border: Border.all(color: Colors.orange.shade200),
                                        ),
                                        child: Row(
                                          children: [
                                            Icon(Icons.local_gas_station, size: 14, color: Colors.orange.shade700),
                                            const SizedBox(width: 4),
                                            Text('Log Fuel', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: Colors.orange.shade700)),
                                          ],
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    InkWell(
                                      onTap: () async {
                                        try {
                                          final currentBlockState = data['stopLocationUpload'] == true;
                                          await FirebaseFirestore.instance.collection('buses').doc(busId).update({
                                            'stopLocationUpload': !currentBlockState,
                                          });
                                          ScaffoldMessenger.of(context).showSnackBar(SnackBar(
                                            content: Text(!currentBlockState ? 'Location upload blocked for $busNumber' : 'Location upload resumed for $busNumber'),
                                            backgroundColor: !currentBlockState ? Colors.red : Colors.green,
                                          ));
                                        } catch (e) {
                                          debugPrint('Error toggling location upload: $e');
                                        }
                                      },
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                        decoration: BoxDecoration(
                                          color: (data['stopLocationUpload'] == true) ? Colors.red.shade50 : Colors.blueGrey.shade50,
                                          borderRadius: BorderRadius.circular(8),
                                          border: Border.all(color: (data['stopLocationUpload'] == true) ? Colors.red.shade200 : Colors.blueGrey.shade200),
                                        ),
                                        child: Row(
                                          children: [
                                            Icon((data['stopLocationUpload'] == true) ? Icons.play_arrow_rounded : Icons.stop_rounded, size: 14, color: (data['stopLocationUpload'] == true) ? Colors.red.shade700 : Colors.blueGrey.shade700),
                                            const SizedBox(width: 4),
                                            Text((data['stopLocationUpload'] == true) ? 'Resume GPS' : 'Stop GPS', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold, color: (data['stopLocationUpload'] == true) ? Colors.red.shade700 : Colors.blueGrey.shade700)),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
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

  Widget _buildProfileTab(BuildContext context) {
    final adminName = context.read<AuthService>().currentUser?.name ?? 'Admin';
    final adminEmail = context.read<AuthService>().currentUser?.email ?? 'admin@school.com';

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          children: [
            const SizedBox(height: 20),
            const CircleAvatar(
              radius: 50,
              backgroundColor: Color(0xFF4F46E5),
              child: Icon(Icons.person, size: 50, color: Colors.white),
            ),
            const SizedBox(height: 16),
            Text(adminName, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold, color: Color(0xFF1A1A2E))),
            const SizedBox(height: 8),
            Text(adminEmail, style: TextStyle(fontSize: 16, color: Colors.grey.shade600)),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              decoration: BoxDecoration(color: Colors.blue.shade50, borderRadius: BorderRadius.circular(20)),
              child: Text('Transport Admin', style: TextStyle(color: Colors.blue.shade700, fontWeight: FontWeight.bold)),
            ),
            const SizedBox(height: 40),
            ListTile(
              leading: Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(color: Colors.red.shade50, borderRadius: BorderRadius.circular(10)),
                child: Icon(Icons.logout, color: Colors.red.shade700),
              ),
              title: const Text('Logout', style: TextStyle(fontWeight: FontWeight.bold)),
              trailing: const Icon(Icons.chevron_right),
              onTap: () async {
                await context.read<AuthService>().logout();
              },
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: _selectedIndex == 0 ? _buildHomeTab(context) : _buildProfileTab(context),
      bottomNavigationBar: BottomNavigationBar(
        currentIndex: _selectedIndex,
        onTap: (index) => setState(() => _selectedIndex = index),
        selectedItemColor: const Color(0xFF4F46E5),
        unselectedItemColor: Colors.grey,
        items: const [
          BottomNavigationBarItem(icon: Icon(Icons.home_rounded), label: 'Home'),
          BottomNavigationBarItem(icon: Icon(Icons.person_rounded), label: 'Profile'),
        ],
      ),
    );
  }
}
