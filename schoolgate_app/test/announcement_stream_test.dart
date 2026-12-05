import 'dart:async';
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
}
