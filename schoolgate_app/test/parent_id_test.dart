import 'dart:async';
import 'dart:io';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/models/parent_card.dart';
import 'package:schoolgate_app/screens/parent_id_screen.dart';
import 'package:schoolgate_app/services/pickup_code_service.dart';
import 'package:schoolgate_app/services/school_profile.dart';
import 'package:schoolgate_app/theme/app_theme.dart';
import 'package:schoolgate_app/widgets/parent_id_card.dart';
import 'package:schoolgate_app/widgets/zest.dart';
import 'package:shared_preferences/shared_preferences.dart';

final now = DateTime(2026, 12, 19);

Map<String, dynamic> student(String name, {String number = 'SVVP9999', String completion = '2031', Map<String, dynamic> more = const {}}) => {
      'studentFullName': name,
      'parentIdNumber': number,
      'completionYear': completion,
      'fatherName': 'KUMAR RAJ',
      'motherName': 'Meena Raj',
      'fatherMobile': '9000000001',
      'motherMobile': '9000000002',
      'street': 'Test Street',
      'cityVillage': 'Testpur',
      ...more,
    };

/// A pretend school server.
class FakeServer {
  Map<String, dynamic> status = {'state': 'none'};
  Object? fail;
  final calls = <Map<String, dynamic>>[];

  Future<Map<dynamic, dynamic>> call(Map<String, dynamic> data) async {
    calls.add(data);
    if (fail != null) throw fail!;
    if (data['action'] == 'create') {
      final at = DateTime.now().millisecondsSinceEpoch;
      status = {'state': 'active', 'codeId': 'c1', 'usedAtMs': 0};
      return {'state': 'active', 'code': '048213', 'codeId': 'c1', 'createdAtMs': at, 'expiresAtMs': at + 3 * 3600 * 1000};
    }
    if (data['action'] == 'cancel') status = {...status, 'state': 'cancelled'};
    return status;
  }
}

class _Failure extends FirebaseFunctionsException {
  _Failure(String code, String message) : super(code: code, message: message);
}

/// The app's own letters: the test letters are much wider than any real ones.
Future<void> _font(String family, List<String> files) async {
  final loader = FontLoader(family);
  for (final f in files) {
    loader.addFont(Future.value(ByteData.sublistView(File('assets/fonts/$f').readAsBytesSync())));
  }
  await loader.load();
}

void main() {
  setUpAll(() async {
    await _font('GeneralSans', [for (final w in ['Regular', 'Medium', 'Semibold', 'Bold']) 'GeneralSans-$w.otf']);
    await _font('UniversTypewriter', ['UniversTypewriter.ttf']);
  });
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('only for Sri Vinayaga Vidyalaya', () {
    expect(SchoolProfile.hasPickup('agenticai-recuitment'), isTrue);
    for (final other in ['abc-school', '', null]) {
      expect(SchoolProfile.hasPickup(other), isFalse);
    }
  });

  group('what is on the card', () {
    test('same fields and rules as the printed card', () {
      final card = ParentCard.fromStudents([
        student('Asha', completion: '31', more: {'fatherPhoto': 'https://x/f.jpg', 'fatherEmail': 'kumar@example.com'}),
        student('Ravi', completion: '2034'),
      ], now: now)!;
      expect(card.parentId, 'SVVP9999');
      expect(card.phone, '9000000001');
      expect(card.address, 'Test Street, Testpur');
      expect(card.expiryYear, 2034);
      // Only a parent with a photo, as on the website.
      expect(card.people.map((p) => p.relation), ['Father']);
      expect(card.people.single.gender, 'M');
    });

    test('without any photo both parents can be shown', () {
      expect(ParentCard.fromStudents([student('Asha')], now: now)!.people.map((p) => p.relation), ['Father', 'Mother']);
    });

    test('the year comes from the admission number, else next year', () {
      expect(ParentCard.fromStudents([student('Asha', completion: '', more: {'registrationNumber': 'SV300012'})], now: now)!.expiryYear, 2030);
      expect(ParentCard.fromStudents([student('Asha', completion: '')], now: now)!.expiryYear, 2027);
    });

    test('children with different numbers: the parent\'s own number wins', () {
      final kids = [student('Asha', number: 'SVVP0001'), student('Ravi', number: 'SVVP0002')];
      expect(ParentCard.fromStudents(kids, now: now, ownNumber: 'SVVP0002')!.parentId, 'SVVP0002');
      expect(ParentCard.fromStudents(kids, now: now)!.parentId, 'SVVP0001');
    });

    test('no number, no card; and it survives being saved on the phone', () {
      expect(ParentCard.fromStudents([student('Asha', number: '')], now: now), isNull);
      expect(ParentCard.fromStudents([], now: now), isNull);
      expect(ParentCard.fromJson(null), isNull);
      final card = ParentCard.fromStudents([student('Asha')], now: now)!;
      expect(ParentCard.fromJson(card.toJson())!.toJson(), card.toJson());
    });
  });

  group('the passcode on the phone', () {
    const code = PickupCode(
      code: '048213', codeId: 'c1', visitorName: 'Murugan', relation: 'Uncle', children: ['Asha', 'Ravi'],
      createdAtMs: 1000000, expiresAtMs: 1000000 + 3 * 3600000, clockOffsetMs: 60000,
    );
    test('counts by the school\'s clock, not the phone\'s', () {
      expect(code.leftAt(DateTime.fromMillisecondsSinceEpoch(1000000 - 60000)), const Duration(hours: 3));
      expect(code.leftAt(DateTime.fromMillisecondsSinceEpoch(1000000 + 3 * 3600000)), Duration.zero);
    });
    test('the message says what it is, for whom and until when', () {
      final text = code.shareText('Demo School');
      expect(text, contains('Asha and Ravi: 048 213'));
      expect(text, contains('Murugan'));
      expect(text, contains('Demo School'));
      expect(text, contains('works once'));
    });
    test('unreadable saved data is ignored', () {
      expect(PickupCode.tryParse('{"code":"12"}'), isNull);
      expect(PickupCode.tryParse('x'), isNull);
      expect(PickupCode.tryParse(null), isNull);
    });
  });

  group('Parent ID screen', () {
    final card = ParentCard.fromStudents([student('Asha'), student('Ravi')], now: now);
    late FakeServer server;
    late StreamController<RemoteMessage> messages;
    setUp(() {
      server = FakeServer();
      messages = StreamController<RemoteMessage>.broadcast();
    });

    Future<void> open(WidgetTester t, {Map<String, String> children = const {'a': 'Asha', 'r': 'Ravi'}, ParentCard? c, bool noCard = false, double text = 1}) async {
      t.view.devicePixelRatio = 2;
      t.view.physicalSize = const Size(720, 1520); // a small phone
      addTearDown(t.view.reset);
      await t.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(text)), child: child!),
        home: ParentIdScreen(
          key: UniqueKey(),
          parentId: 'P1', card: noCard ? null : (c ?? card), children: children, service: PickupCodeService(call: server.call), messages: messages.stream,
        ),
      ));
      await t.pump();
      await t.pump();
    }

    Future<void> close(WidgetTester t) => t.pumpWidget(const SizedBox());

    Future<void> create(WidgetTester t) async {
      await t.ensureVisible(find.text('Create pickup passcode'));
      await t.pumpAndSettle();
      await t.tap(find.text('Create pickup passcode'));
      await t.pumpAndSettle();
      await t.enterText(find.byType(TextField), ' Murugan ');
      await t.tap(find.text('Uncle'));
      await t.pump();
      await t.ensureVisible(find.text('Create passcode'));
      await t.pumpAndSettle();
      await t.tap(find.text('Create passcode'));
      await t.pumpAndSettle();
    }

    testWidgets('opens without internet: the card and its QR are there', (t) async {
      server.fail = Exception('offline');
      await open(t);
      expect(find.text('SVVP9999'), findsOneWidget);
      expect(find.text('Kumar Raj'), findsOneWidget);
      expect(find.text('2031 04 30'), findsOneWidget);
      expect(find.byWidgetPredicate((w) => w is CustomPaint && w.painter is QrPainter && (w.painter as QrPainter).data == 'SVVP9999'), findsOneWidget);
      await t.tap(find.text('Mother'));
      await t.pump();
      expect(find.text('Meena Raj'), findsOneWidget);
      // Full screen and back.
      await t.tap(find.text('Make it bigger'));
      await t.pumpAndSettle();
      expect(find.textContaining('Tap to close'), findsOneWidget);
      await t.tapAt(const Offset(5, 5));
      await t.pumpAndSettle();
      expect(find.textContaining('Tap to close'), findsNothing);
      await close(t);
      // Next time it opens on the mother's card.
      await open(t);
      expect(find.text('Meena Raj'), findsOneWidget);
      await close(t);
    });

    testWidgets('makes a passcode for the chosen children and shows it again later, also offline', (t) async {
      await open(t);
      await t.ensureVisible(find.text('Create pickup passcode'));
      await t.pumpAndSettle();
      await t.tap(find.text('Create pickup passcode'));
      await t.pumpAndSettle();
      // Says what is missing.
      await t.ensureVisible(find.text('Create passcode'));
      await t.pumpAndSettle();
      await t.tap(find.text('Create passcode'));
      await t.pump();
      expect(find.text('Enter the name of the person who is coming.'), findsOneWidget);
      await t.enterText(find.byType(TextField), 'Murugan');
      await t.ensureVisible(find.text('Uncle'));
      await t.pumpAndSettle();
      await t.tap(find.text('Uncle'));
      await t.tap(find.text('Ravi'));
      await t.pump();
      await t.ensureVisible(find.text('Create passcode'));
      await t.pumpAndSettle();
      await t.tap(find.text('Create passcode'));
      await t.pumpAndSettle();
      expect(server.calls.last, {'action': 'create', 'visitorName': 'Murugan', 'relation': 'Uncle', 'studentIds': ['a']});

      void shown() {
        for (final d in '048213'.split('')) {
          expect(find.text(d), findsOneWidget);
        }
        expect(find.text('Murugan (Uncle)'), findsOneWidget);
        expect(find.text('Asha'), findsOneWidget);
        expect(find.text('3 h 0 min left'), findsOneWidget);
      }

      shown();
      await close(t);
      server.fail = Exception('offline');
      await open(t);
      shown();
      await close(t);
    });

    testWidgets('no internet while making one: says so, keeps what was typed', (t) async {
      await open(t);
      server.fail = _Failure('unavailable', 'x');
      await create(t);
      expect(find.textContaining('Check your internet'), findsOneWidget);
      expect(find.text(' Murugan '), findsOneWidget);
      server.fail = _Failure('resource-exhausted', 'You made many passcodes. Please try again in an hour.');
      await t.tap(find.text('Create passcode'));
      await t.pumpAndSettle();
      expect(find.text('You made many passcodes. Please try again in an hour.'), findsOneWidget);
      await close(t);
    });

    testWidgets('when the office uses it, the passcode goes and the screen says so', (t) async {
      await open(t);
      await create(t);
      server.status = {'state': 'used', 'codeId': 'c1', 'usedAtMs': DateTime(2026, 12, 19, 16, 5).millisecondsSinceEpoch};
      messages.add(const RemoteMessage(data: {'type': 'emergency_pickup'}));
      await t.pumpAndSettle();
      expect(find.text('Murugan used the passcode at 4:05 PM.'), findsOneWidget);
      expect(find.text('Create pickup passcode'), findsOneWidget);
      expect(await PickupCodeService().saved('P1'), isNull);
      await close(t);
    });

    testWidgets('cancel asks first; a failed cancel keeps the passcode', (t) async {
      await open(t);
      await create(t);
      Future<void> cancel() async {
        await t.ensureVisible(find.text('Cancel this passcode'));
        await t.pumpAndSettle();
        await t.tap(find.text('Cancel this passcode'));
        await t.pumpAndSettle();
        await t.tap(find.text('Cancel passcode'));
        await t.pumpAndSettle();
      }

      server.fail = Exception('offline');
      await cancel();
      expect(find.textContaining('was not cancelled'), findsOneWidget);
      expect(find.text('Murugan (Uncle)'), findsOneWidget);
      await t.pump(const Duration(seconds: 5));
      await t.pumpAndSettle();
      server.fail = null;
      await cancel();
      expect(find.text('The passcode was cancelled.'), findsOneWidget);
      await close(t);
    });

    testWidgets('a passcode made on another phone is mentioned', (t) async {
      server.status = {'state': 'active', 'codeId': 'other'};
      await open(t);
      expect(find.textContaining('made on another phone'), findsOneWidget);
      await close(t);
    });

    testWidgets('one child: not asked which; no parent number: says what to do', (t) async {
      await open(t, children: {'a': 'Asha'}, noCard: true);
      expect(find.text('No Parent ID yet'), findsOneWidget);
      await t.tap(find.text('Create pickup passcode'));
      await t.pumpAndSettle();
      expect(find.text('Which children?'), findsNothing);
      await close(t);
    });

    testWidgets('long names and large letters fit', (t) async {
      final long = ParentCard.fromStudents([
        student('Asha', more: {
          'fatherName': 'Venkatasubramaniyan Ramakrishnan Iyer',
          'street': 'A very long street name that goes on and on near the old temple tank, second cross road',
          'fatherEmail': 'a.very.long.email.address.for.testing@example-school-mail.com',
        }),
      ], now: now);
      await open(t, c: long, text: 1.6, children: {'a': 'Venkatasubramaniyan Ramakrishnan', 'r': 'Ravi'});
      await create(t);
      expect(find.byType(ZestChip), findsOneWidget);
      expect(t.takeException(), isNull);
      await close(t);
    });
  });
}
