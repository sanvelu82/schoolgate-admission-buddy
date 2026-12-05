import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/utils/live_bus_location.dart';

LiveLocation at(String time, double lat) => {'latitude': lat, 'longitude': 78.0, 'timestamp': time};

/// A made-up location database: set a key and every watcher of it is told.
class FakeDb {
  final values = <String, LiveLocation?>{};
  final _watchers = <String, List<StreamController<LiveLocation?>>>{};
  final watched = <String>{};

  Stream<LiveLocation?> watch(String key) {
    late final StreamController<LiveLocation?> controller;
    controller = StreamController<LiveLocation?>(
      onListen: () {
        watched.add(key);
        (_watchers[key] ??= []).add(controller);
        controller.add(values[key]);
      },
      onCancel: () {
        watched.remove(key);
        _watchers[key]?.remove(controller);
      },
    );
    return controller.stream;
  }

  void set(String key, LiveLocation? value) {
    values[key] = value;
    for (final c in List.of(_watchers[key] ?? [])) {
      c.add(value);
    }
  }
}

Future<void> settle() => Future<void>.delayed(const Duration(milliseconds: 10));

void main() {
  const id = 'tn29as5047';

  group('keys', () {
    test('the main key is the current number, not the ID in capitals', () {
      expect(primaryBusKey(' TN29AS5046 '), 'TN29AS5046');
      expect(backupBusKeys(id, 'TN29AS5046'), ['tn29as5047', 'tn29as5046']);
    });

    test('a lowercase-only number is never listed twice', () {
      expect(backupBusKeys('abc1', 'abc1'), isEmpty);
    });

    test('empty and invalid keys are skipped', () {
      expect(primaryBusKey(''), isNull);
      expect(primaryBusKey('TN/29'), isNull);
      expect(backupBusKeys('', null), isEmpty);
    });
  });

  group('choosing an entry', () {
    final main = at('2026-11-28T08:00:00', 1);

    test('capital wins when both are current', () {
      expect(pickLiveLocation(main, [at('2026-11-28T08:00:00', 2)])!['latitude'], 1);
      expect(pickLiveLocation(main, [at('2026-11-28T08:01:30', 2)])!['latitude'], 1);
    });

    test('lowercase is used when capital is missing or clearly stale', () {
      expect(pickLiveLocation(null, [at('2026-11-28T08:00:00', 2)])!['latitude'], 2);
      expect(pickLiveLocation(main, [at('2026-11-28T08:05:00', 2)])!['latitude'], 2);
      expect(pickLiveLocation({'busId': id}, [at('2026-11-28T07:00:00', 3)])!['latitude'], 3);
    });

    test('nothing to show gives null', () {
      expect(pickLiveLocation(null, [null, {}]), isNull);
    });
  });

  group('watching', () {
    Stream<LiveLocation?> start(FakeDb db, Stream<BusKeyRecord> record, {Duration? timeout}) =>
        watchLiveBusLocation(
          busId: id,
          busRecord: record,
          watchKey: db.watch,
          recordTimeout: timeout ?? const Duration(seconds: 5),
        );

    test('finds a bus that has only the capital key', () async {
      final db = FakeDb()..values['TN29AS5046'] = at('2026-11-28T08:00:00', 1);
      final seen = <LiveLocation?>[];
      final record = StreamController<BusKeyRecord>();
      final sub = start(db, record.stream).listen(seen.add);
      await settle();
      expect(seen, isEmpty, reason: 'no "no data" before the number is known');
      record.add((id: id, number: 'TN29AS5046'));
      await settle();
      expect(seen.last!['latitude'], 1);
      await sub.cancel();
      expect(db.watched, isEmpty, reason: 'all listeners released');
    });

    test('works from the lowercase backup, then switches to capital', () async {
      final db = FakeDb()..values[id] = at('2026-11-28T08:00:00', 2);
      final seen = <LiveLocation?>[];
      final sub = start(db, Stream.value((id: id, number: 'TN29AS5046'))).listen(seen.add);
      await settle();
      expect(seen.last!['latitude'], 2);
      db.set('TN29AS5046', at('2026-11-28T08:00:05', 1));
      await settle();
      expect(seen.last!['latitude'], 1);
      await sub.cancel();
    });

    test('follows a rename while open', () async {
      final db = FakeDb()
        ..values['TN29AS5046'] = at('2026-11-28T08:00:00', 1)
        ..values['TN01ZZ0001'] = at('2026-11-28T09:00:00', 9);
      final seen = <LiveLocation?>[];
      final record = StreamController<BusKeyRecord>();
      final sub = start(db, record.stream).listen(seen.add);
      record.add((id: id, number: 'TN29AS5046'));
      await settle();
      record.add((id: id, number: 'TN01ZZ0001'));
      await settle();
      expect(seen.last!['latitude'], 9);
      expect(db.watched, isNot(contains('TN29AS5046')));
      await sub.cancel();
    });

    test('says there is no data when no key has any', () async {
      final seen = <LiveLocation?>[];
      final sub = start(FakeDb(), Stream.value((id: id, number: 'TN29AS5046'))).listen(seen.add);
      await settle();
      expect(seen, isNotEmpty);
      expect(seen.last, isNull);
      await sub.cancel();
    });

    test('still uses the backup if the bus record cannot be read', () async {
      final db = FakeDb();
      final seen = <LiveLocation?>[];
      final record = StreamController<BusKeyRecord>();
      final sub = start(db, record.stream, timeout: const Duration(milliseconds: 20)).listen(seen.add);
      await Future<void>.delayed(const Duration(milliseconds: 60));
      expect(seen, [null]);
      db.set(id, at('2026-11-28T08:00:00', 2));
      await settle();
      expect(seen.last!['latitude'], 2);
      await sub.cancel();
    });

    test('can be listened to again after cancelling', () async {
      final db = FakeDb()..values[id] = at('2026-11-28T08:00:00', 2);
      final stream = start(db, const Stream<BusKeyRecord>.empty());
      final first = await stream.first;
      await settle();
      final second = await stream.first;
      expect([first!['latitude'], second!['latitude']], [2, 2]);
    });
  });
}
