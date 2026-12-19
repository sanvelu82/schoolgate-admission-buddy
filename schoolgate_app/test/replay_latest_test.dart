import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/utils/replay_latest.dart';

Future<void> settle() => Future<void>.delayed(Duration.zero);

void main() {
  // Like Firestore snapshots(): can be listened to again, never repeats itself.
  late int opened, closed;
  late StreamController<int> source;
  setUp(() {
    opened = closed = 0;
    source = StreamController<int>.broadcast(onListen: () => opened++, onCancel: () => closed++);
  });

  test('a listener that joins late gets the latest value, once', () async {
    final s = replayLatest(source.stream);
    final first = <int>[], late = <int>[];
    final s1 = s.listen(first.add);
    source.add(1);
    source.add(2);
    await settle();
    final s2 = s.listen(late.add);
    await settle();
    expect(late, [2]);
    expect(first, [1, 2]); // not repeated to those already listening

    source.add(3);
    await settle();
    expect(first, [1, 2, 3]);
    expect(late, [2, 3]);
    await s1.cancel();
    await s2.cancel();
  });

  test('opens the source once and keeps it open when the old listener leaves after the new one joins', () async {
    final s = replayLatest(source.stream);
    final s1 = s.listen((_) {});
    final late = <int>[];
    final s2 = s.listen(late.add);
    await s1.cancel();
    expect([opened, closed], [1, 0]);
    source.add(7);
    await settle();
    expect(late, [7]);
    await s2.cancel();
    expect([opened, closed], [1, 1]);
  });

  test('can be listened to again after everyone has left', () async {
    final s = replayLatest(source.stream);
    final s1 = s.listen((_) {});
    source.add(1);
    await settle();
    await s1.cancel();
    final back = <int>[];
    final s2 = s.listen(back.add);
    await settle();
    expect(back, [1]);
    source.add(2);
    await settle();
    expect(back, [1, 2]);
    expect([opened, closed], [2, 1]);
    await s2.cancel();
  });

  test('passes errors on', () async {
    final errors = <Object>[];
    final sub = replayLatest(source.stream).listen((_) {}, onError: errors.add);
    source.addError('no permission');
    await settle();
    expect(errors, ['no permission']);
    await sub.cancel();
  });
}
