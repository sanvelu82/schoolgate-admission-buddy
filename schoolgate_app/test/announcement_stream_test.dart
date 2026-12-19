import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/models/school_announcement.dart';

SchoolAnnouncement ann(String id, DateTime at) =>
    SchoolAnnouncement(id: id, title: 'T$id', message: 'm', category: 'general', audienceLabel: 'All', createdAt: at);

void main() {
  final now = DateTime.now();

  test('merges sources newest first, without duplicates, and drops anything past 30 days', () async {
    final a = StreamController<List<SchoolAnnouncement>>();
    final b = StreamController<List<SchoolAnnouncement>>();
    final merged = mergeAnnouncementStreams([a.stream, b.stream]);
    final results = <List<String>>[];
    final sub = merged.listen((l) => results.add(l.map((x) => x.id).toList()));

    a.add([ann('1', now.subtract(const Duration(hours: 5))), ann('old', now.subtract(const Duration(days: 40)))]);
    await Future<void>.delayed(Duration.zero);
    expect(results, isEmpty); // waits until every source has answered

    b.add([ann('2', now.subtract(const Duration(hours: 1))), ann('1', now.subtract(const Duration(hours: 5)))]);
    await Future<void>.delayed(Duration.zero);
    expect(results.last, ['2', '1']);
    await sub.cancel();
  });

  test('can be listened to again after the listener leaves (scrolled off and back)', () async {
    final a = StreamController<List<SchoolAnnouncement>>.broadcast();
    final merged = mergeAnnouncementStreams([a.stream]);

    final first = <int>[];
    final sub1 = merged.listen((l) => first.add(l.length));
    a.add([ann('1', now)]);
    await Future<void>.delayed(Duration.zero);
    expect(first, [1]);
    await sub1.cancel();

    // Previously: StateError "Stream has already been listened to".
    final second = <int>[];
    final sub2 = merged.listen((l) => second.add(l.length));
    await Future<void>.delayed(Duration.zero);
    expect(second, [1]); // last list replayed immediately
    a.add([ann('1', now), ann('2', now)]);
    await Future<void>.delayed(Duration.zero);
    expect(second.last, 2);
    await sub2.cancel();
  });

  test('two listeners at once share one set of sources', () async {
    final a = StreamController<List<SchoolAnnouncement>>.broadcast();
    final merged = mergeAnnouncementStreams([a.stream]);
    var x = 0, y = 0;
    final s1 = merged.listen((_) => x++);
    final s2 = merged.listen((_) => y++);
    a.add([ann('1', now)]);
    await Future<void>.delayed(Duration.zero);
    expect([x, y], [1, 1]);
    await s1.cancel();
    await s2.cancel();
  });

  test('a listener that joins while another is still listening gets the latest list', () async {
    final a = StreamController<List<SchoolAnnouncement>>.broadcast();
    final merged = mergeAnnouncementStreams([a.stream]);
    final s1 = merged.listen((_) {});
    a.add([ann('1', now)]);
    await Future<void>.delayed(Duration.zero);

    final late = <int>[];
    final s2 = merged.listen((l) => late.add(l.length));
    await Future<void>.delayed(Duration.zero);
    expect(late, [1]);
    await s1.cancel();
    await s2.cancel();
  });

  // First login on a new phone: the announcements arrive before the children,
  // then the child selector is added on top and every card below moves down.
  // Flutter builds the moved card before it removes the old one, so for a
  // moment both listen to the same stream.
  testWidgets('a card keeps its data when rows are added above it in the list', (tester) async {
    final a = StreamController<List<SchoolAnnouncement>>.broadcast();
    final merged = mergeAnnouncementStreams([a.stream]);
    Widget home({required bool children}) => MaterialApp(
          home: ListView(children: [
            if (children) ...[const Text('Child selector'), const SizedBox(height: 12)],
            const Text('Bus card'),
            StreamBuilder<List<SchoolAnnouncement>>(
              stream: merged,
              builder: (_, snap) => Text('Announcements: ${snap.data?.length ?? 'none'}'),
            ),
          ]),
        );

    await tester.pumpWidget(home(children: false));
    a.add([ann('1', now)]);
    await tester.pump();
    await tester.pump();
    expect(find.text('Announcements: 1'), findsOneWidget);

    await tester.pumpWidget(home(children: true));
    await tester.pump();
    await tester.pump();
    expect(find.text('Child selector'), findsOneWidget);
    expect(find.text('Announcements: 1'), findsOneWidget);
  });
}
