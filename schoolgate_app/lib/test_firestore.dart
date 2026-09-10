import 'package:flutter/material.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'firebase_options.dart';

void main() async {
  WidgetsFlutterBinding.ensureInitialized();
  try {
    await Firebase.initializeApp(
      options: DefaultFirebaseOptions.currentPlatform,
    );
  } catch (e) {}
  
  try {
    final snapshot = await FirebaseFirestore.instance.collection('pickups').limit(5).get();
    print('DEBUG: Found ${snapshot.docs.length} pickups.');
    for (var doc in snapshot.docs) {
      print('DEBUG: doc id: ${doc.id}');
      print('DEBUG: ${doc.data()}');
    }
  } catch (e) {
    print('DEBUG: Error $e');
  }
}
