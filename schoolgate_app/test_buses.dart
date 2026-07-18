import 'package:flutter_test/flutter_test.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_core/firebase_core.dart';
import 'lib/firebase_options.dart';

void main() {
  test('fetch buses', () async {
    TestWidgetsFlutterBinding.ensureInitialized();
    await Firebase.initializeApp(options: DefaultFirebaseOptions.currentPlatform);
    final snap = await FirebaseFirestore.instance.collection('buses').get();
    for (var doc in snap.docs) {
      print('${doc.id}: ${doc.data()}');
    }
  });
}
