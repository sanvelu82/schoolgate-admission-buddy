import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import 'bus_tracking_screen.dart';
import 'bus_student_list_screen.dart';
import 'bus_scan_screen.dart';
import 'view_fuel_bills_screen.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

class BusDashboardScreen extends StatelessWidget {
  final String busId;
  final String busNumber;

  const BusDashboardScreen({
    Key? key,
    required this.busId,
    required this.busNumber,
  }) : super(key: key);

  void _showFuelBillForm(BuildContext context) {
    final p = context.palette;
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
                    padding: const EdgeInsets.symmetric(vertical: 16),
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
                  child: Text('Save Log', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: p.onAccent)),
                ),
              ),
              const SizedBox(height: 20),
            ],
          ),
        ),
      )),
    );
  }

  void _showServiceBillForm(BuildContext context) {
    final p = context.palette;
    final typeController = TextEditingController();
    final productsController = TextEditingController();
    final costController = TextEditingController();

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
                'Log Service for ${busNumber.toUpperCase()}',
                style: TextStyle(fontSize: 21, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.4),
              ),
              const SizedBox(height: 20),
              TextField(
                controller: typeController,
                decoration: InputDecoration(
                  labelText: 'Type of Service (e.g. Oil Change)',
                  prefixIcon: const Icon(Icons.build),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: productsController,
                maxLines: 3,
                decoration: InputDecoration(
                  labelText: 'Products Bought & Details',
                  alignLabelWithHint: true,
                  prefixIcon: const Padding(
                    padding: EdgeInsets.only(bottom: 40), // Align icon with top of multiline
                    child: Icon(Icons.shopping_bag),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: costController,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: 'Total Cost (₹)',
                  prefixIcon: const Icon(Icons.currency_rupee),
                ),
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: p.accent,
                    foregroundColor: p.onAccent,
                    padding: const EdgeInsets.symmetric(vertical: 16),
                    shape: const StadiumBorder(),
                  ),
                  onPressed: () async {
                    if (typeController.text.isEmpty || costController.text.isEmpty) return;
                    try {
                      await FirebaseFirestore.instance.collection('serviceBills').add({
                        'busId': busId,
                        'busNumber': busNumber,
                        'serviceType': typeController.text,
                        'products': productsController.text,
                        'totalCost': double.tryParse(costController.text) ?? 0.0,
                        'date': FieldValue.serverTimestamp(),
                        'loggedBy': context.read<AuthService>().currentUser?.name ?? 'Admin',
                      });
                      Navigator.pop(context);
                      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Service Bill Logged Successfully!')));
                    } catch (e) {
                      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Error: $e')));
                    }
                  },
                  child: const Text('Save Service Log', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                ),
              ),
              const SizedBox(height: 20),
            ],
          ),
        ),
      )),
    );
  }

  Widget _buildDashboardCard({
    required AppPalette p,
    required BuildContext context,
    required String title,
    required IconData icon,
    required Color color,
    required VoidCallback onTap,
    String? caption,
  }) {
    return ZestCard(
      onTap: onTap,
      padding: const EdgeInsets.all(12),
      child: Row(
        children: [
          ZestRingIcon(icon: icon, color: p.accent, size: 42),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text((caption ?? '').toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 9.5, fontWeight: FontWeight.w600, color: p.textTertiary, letterSpacing: 0.5)),
                const SizedBox(height: 3),
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.3)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      backgroundColor: p.background,
      appBar: ZestTopBar(title: 'Bus dashboard'),
      body: ListView(
        physics: const BouncingScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(kZestGutter, 8, kZestGutter, 32),
        children: [
          ZestScoreHeader(
            icon: Icons.directions_bus_rounded,
            color: p.accent,
            title: 'Bus ${busNumber.toUpperCase()}',
            subtitle: 'Quick actions',
          ),
          const SizedBox(height: 22),
          ZestHeroCard(
            title: 'Bus Tracking',
            subtitle: 'See this bus live on the map',
            icon: Icons.location_on_rounded,
            trailingIcon: Icons.open_in_new_rounded,
            onTap: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => BusTrackingScreen(targetBusId: busId, targetBusNumber: busNumber)),
              );
            },
          ),
          const SizedBox(height: 10),
          ZestPillButton(
            label: 'Scan students',
            icon: Icons.qr_code_scanner_rounded,
            onPressed: () {
              Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => BusScanScreen(busId: busId, busNumber: busNumber)),
              );
            },
          ),
          const SizedBox(height: 10),
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 2.05,
            children: [
              _buildDashboardCard(
                p: p,
                context: context,
                title: 'Fuel Bill Entry',
                caption: 'Log a refill',
                icon: Icons.local_gas_station_rounded,
                color: p.warning,
                onTap: () => _showFuelBillForm(context),
              ),
              _buildDashboardCard(
                p: p,
                context: context,
                title: 'View Fuel Bills',
                caption: 'History',
                icon: Icons.receipt_long_rounded,
                color: p.info,
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => ViewFuelBillsScreen(busId: busId, busNumber: busNumber)),
                  );
                },
              ),
              _buildDashboardCard(
                p: p,
                context: context,
                title: 'Student List',
                caption: 'Riders & attendance',
                icon: Icons.people_alt_rounded,
                color: p.accent,
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => BusStudentListScreen(busId: busId, busNumber: busNumber)),
                  );
                },
              ),
              _buildDashboardCard(
                p: p,
                context: context,
                title: 'Service',
                caption: 'Log maintenance',
                icon: Icons.build_rounded,
                color: p.success,
                onTap: () => _showServiceBillForm(context),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
