const fs = require('fs');
const file = 'schoolgate_app/lib/services/notification_service.dart';
let code = fs.readFileSync(file, 'utf8');

const ttsImport = `import 'dart:convert';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:shared_preferences/shared_preferences.dart';`;

const ttsHandler = `
    if (message.data['type'] == 'admin_voice_alert') {
      final driverName = message.data['driverName'] ?? 'Driver';
      final busId = message.data['busId'] ?? 'A Bus';
      final started = message.data['started'] == 'true';
      
      final prefs = await SharedPreferences.getInstance();
      final userJson = prefs.getString('session_user_v2');
      String adminName = 'Admin';
      if (userJson != null) {
        try {
          final userData = jsonDecode(userJson);
          adminName = userData['name']?.toString().split(' ').first ?? 'Admin';
        } catch (_) {}
      }

      final hour = DateTime.now().hour;
      final greeting = hour < 12 ? 'Good Morning' : (hour < 17 ? 'Good Afternoon' : 'Good Evening');
      final action = started ? 'started' : 'stopped';
      
      final speechText = "$greeting Admin Mr $adminName, $busId has $action sharing Location";
      
      final flutterTts = FlutterTts();
      await flutterTts.awaitSpeakCompletion(true);
      await flutterTts.setVolume(1.0);
      await flutterTts.speak(speechText);
      return;
    }`;

if (!code.includes('flutter_tts')) {
  code = code.replace("import 'package:firebase_messaging/firebase_messaging.dart';", ttsImport + "\nimport 'package:firebase_messaging/firebase_messaging.dart';");
  
  // Insert into background handler
  code = code.replace('// Message delivery in background/terminated state is handled by the OS tray.', '// Message delivery in background/terminated state is handled by the OS tray.\n' + ttsHandler);
  
  // Insert into foreground handler
  code = code.replace('final isBusArrival =', ttsHandler + '\n\n    final isBusArrival =');
  
  fs.writeFileSync(file, code);
  console.log("Patched successfully.");
} else {
  console.log("Already patched.");
}
