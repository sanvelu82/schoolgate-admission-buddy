import 'dart:async';

/// Shares one live [source] between any number of listeners and gives every
/// new listener the latest value straight away.
///
/// Firestore's `snapshots()` sends its first answer only once, to whoever is
/// listening at that moment. When a card moves inside a list (for example the
/// child selector appears above it after a first login), Flutter starts the
/// moved card before it removes the old one. The moved card then joins a stream
/// that has already answered, and without this it would stay empty.
///
/// [source] is opened with the first listener and closed with the last. It must
/// allow listening again after that, as Firestore snapshots do.
Stream<T> replayLatest<T>(Stream<T> source) {
  final listeners = <MultiStreamController<T>>{};
  StreamSubscription<T>? sub;
  var hasLatest = false;
  late T latest;

  return Stream<T>.multi((listener) {
    if (hasLatest) listener.add(latest);
    listeners.add(listener);
    listener.onCancel = () {
      listeners.remove(listener);
      if (listeners.isNotEmpty) return null;
      final closing = sub;
      sub = null;
      return closing?.cancel();
    };
    sub ??= source.listen(
      (value) {
        latest = value;
        hasLatest = true;
        for (final l in listeners.toList()) {
          l.add(value);
        }
      },
      onError: (Object error, StackTrace stack) {
        for (final l in listeners.toList()) {
          l.addError(error, stack);
        }
      },
    );
  }, isBroadcast: true);
}
