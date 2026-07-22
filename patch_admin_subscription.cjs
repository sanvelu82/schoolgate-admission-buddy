const fs = require('fs');
const file = 'schoolgate_app/lib/screens/transport_admin_home_screen.dart';
let code = fs.readFileSync(file, 'utf8');

const subscribeCode = `
    // Subscribe to admin tracking alerts
    try {
      FirebaseMessaging.instance.subscribeToTopic('admin_alerts');
    } catch (e) {
      print('Failed to subscribe to admin alerts: $e');
    }
`;

if (!code.includes('subscribeToTopic(\'admin_alerts\')')) {
  // Find initState
  if (code.includes('void initState() {')) {
    code = code.replace('void initState() {', "import 'package:firebase_messaging/firebase_messaging.dart';\n\n  void initState() {");
    code = code.replace('super.initState();', 'super.initState();' + subscribeCode);
    fs.writeFileSync(file, code);
    console.log("Patched successfully.");
  } else {
    console.log("Could not find initState");
  }
} else {
  console.log("Already patched.");
}
