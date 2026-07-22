const fs = require('fs');
const file = 'schoolgate_app/lib/screens/driver_home_screen.dart';
let code = fs.readFileSync(file, 'utf8');

const importStr = "import 'package:cloud_firestore/cloud_firestore.dart';";
const notifyFunc = `
  Future<void> _notifyAdminTracking(bool started) async {
    try {
      final auth = context.read<AuthService>();
      final driverName = auth.currentUser?.name ?? 'Driver';
      
      await FirebaseFirestore.instance.collection('admin_notifications').add({
        'type': 'tracking_toggled',
        'busId': _busId,
        'driverName': driverName,
        'started': started,
        'timestamp': FieldValue.serverTimestamp(),
      });
    } catch (e) {
      print('Failed to notify admin: $e');
    }
  }
`;

if (!code.includes('_notifyAdminTracking')) {
  // Add function above _toggleGpsTracking
  code = code.replace('Future<void> _toggleGpsTracking() async {', notifyFunc + '\n  Future<void> _toggleGpsTracking() async {');
  
  // Call it in stop
  code = code.replace('setState(() {\n      _isGpsActive = false;', '_notifyAdminTracking(false);\n    setState(() {\n      _isGpsActive = false;');
  
  // Call it in start
  code = code.replace('_positionSubscription = Geolocator.getPositionStream(', '_notifyAdminTracking(true);\n\n    _positionSubscription = Geolocator.getPositionStream(');
  
  fs.writeFileSync(file, code);
  console.log("Patched successfully.");
} else {
  console.log("Already patched.");
}
