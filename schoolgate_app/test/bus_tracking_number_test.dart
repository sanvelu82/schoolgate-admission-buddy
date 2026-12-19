// ignore_for_file: subtype_of_sealed_class
import 'dart:async';
import 'dart:io';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:schoolgate_app/models/auth_user.dart';
import 'package:schoolgate_app/screens/bus_tracking_screen.dart';
import 'package:schoolgate_app/services/auth_service.dart';
import 'package:schoolgate_app/services/firebase_service.dart';
import 'package:schoolgate_app/theme/app_theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _Auth extends ChangeNotifier implements AuthService {
  _Auth(this.currentUser);
  @override
  final AuthUser? currentUser;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Doc extends Fake implements DocumentSnapshot<Map<String, dynamic>> {
  _Doc(this._data);
  final Map<String, dynamic>? _data;
  @override
  bool get exists => _data != null;
  @override
  Map<String, dynamic>? data() => _data;
}

class _Ref extends Fake implements DocumentReference<Map<String, dynamic>> {
  _Ref(this.record);
  final Future<Map<String, dynamic>?> Function() record;
  @override
  Future<DocumentSnapshot<Map<String, dynamic>>> get([GetOptions? options]) async => _Doc(await record());
  @override
  Stream<DocumentSnapshot<Map<String, dynamic>>> snapshots(
          {bool includeMetadataChanges = false, ListenSource source = ListenSource.defaultSource}) =>
      const Stream.empty();
}

class _Collection extends Fake implements CollectionReference<Map<String, dynamic>> {
  _Collection(this.record);
  final Future<Map<String, dynamic>?> Function(String id) record;
  @override
  DocumentReference<Map<String, dynamic>> doc([String? path]) => _Ref(() => record(path!));
}

class _Service extends Fake implements FirebaseService {
  _Service(this.bus);
  final Future<Map<String, dynamic>?> Function(String id) bus;

  @override
  CollectionReference get buses => _Collection(bus);
  @override
  CollectionReference get staff => _Collection((_) async => null);
  @override
  CollectionReference get parents => _Collection((_) async => null);
  @override
  Stream<Map<String, dynamic>?> streamBusLocation(String busId) => Stream.value(
      {'latitude': 11.0, 'longitude': 77.0, 'speed': 0, 'timestamp': DateTime.now().toIso8601String()});
  @override
  Future<List<String>> resolveRouteIdsForBusCachedFirst(String busId) async => [];
  @override
  Future<Map<String, dynamic>> getParentTrackingContext({required String parentId, required String busId}) async => {};
}

void main() {
  void Function(FlutterErrorDetails)? report;
  // The test font is far wider than the app's, and would not fit the screen.
  setUpAll(() async {
    final font = FontLoader('GeneralSans');
    for (final weight in const ['Regular', 'Medium', 'Semibold', 'Bold']) {
      font.addFont(File('assets/fonts/GeneralSans-$weight.otf').readAsBytes().then(ByteData.sublistView));
    }
    await font.load();
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> open(WidgetTester tester, String role, Future<Map<String, dynamic>?> Function(String id) bus,
      {String? knownNumber}) async {
    tester.view.physicalSize = const Size(390, 844) * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    // Tests have no internet, so the map pictures fail to load. Anything else still fails the test.
    report = FlutterError.onError;
    FlutterError.onError = (details) {
      if (!'${details.exception}'.contains('google.com/vt/')) report!(details);
    };
    await tester.pumpWidget(MultiProvider(
      providers: [
        Provider<FirebaseService>.value(value: _Service(bus)),
        ChangeNotifierProvider<AuthService>(
            create: (_) => _Auth(AuthUser(id: 'X1', name: 'Demo', email: '', role: role))),
      ],
      child: MaterialApp(
        theme: AppTheme.light(),
        home: BusTrackingScreen(targetBusId: 'tn00old1', targetBusNumber: knownNumber),
      ),
    ));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 50));
    }
  }

  /// Takes the screen away so its timers stop.
  Future<void> close(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
    FlutterError.onError = report!;
  }

  final oldNumber = find.textContaining('TN00OLD1');
  final newNumber = find.textContaining('TN00NEW1');

  for (final role in ['teacher', 'transport_admin']) {
    testWidgets('$role sees the current number of a renamed bus, not its record ID', (tester) async {
      final asked = <String>[];
      await open(tester, role, (id) async {
        asked.add(id);
        return {'busNumber': 'TN00NEW1'};
      });
      expect(asked, ['tn00old1']);
      expect(newNumber, findsWidgets);
      expect(oldNumber, findsNothing);
      await close(tester);
    });
  }

  testWidgets('the number already known shows first, then the one on the bus record', (tester) async {
    final record = Completer<Map<String, dynamic>?>();
    await open(tester, 'teacher', (_) => record.future, knownNumber: 'TN00BEFORE');
    expect(find.textContaining('TN00BEFORE'), findsWidgets);
    expect(oldNumber, findsNothing);
    record.complete({'busNumber': 'TN00NEW1'});
    await tester.pump(const Duration(milliseconds: 50));
    await tester.pump(const Duration(milliseconds: 50));
    expect(newNumber, findsWidgets);
    expect(find.textContaining('TN00BEFORE'), findsNothing);
    await close(tester);
  });

  testWidgets('if the bus record cannot be read, tracking still opens', (tester) async {
    await open(tester, 'teacher', (_) => Future.error(FirebaseException(plugin: 'cloud_firestore', code: 'unavailable')));
    expect(oldNumber, findsWidgets);
    expect(tester.takeException(), isNull);
    await close(tester);
  });
}
