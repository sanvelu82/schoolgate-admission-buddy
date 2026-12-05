/// Chooses which `/busLocations/{key}` entry to show for a bus.
///
/// The main key is the bus's current number exactly as saved on the bus record
/// (for example `TN29AS5046`). Lowercase keys are a temporary backup while
/// older driver apps are still in use.
///
/// No Firebase imports here, so the rules can be tested on their own.
library;

import 'dart:async';

typedef LiveLocation = Map<String, dynamic>;

/// A bus record: its permanent ID and its current number.
typedef BusKeyRecord = ({String id, String? number});

/// A backup entry replaces the main one only when it is newer by more than this.
const Duration kBackupNewerBy = Duration(seconds: 120);

bool _isUsableKey(String key) => key.isNotEmpty && !RegExp(r'[.#$\[\]/]').hasMatch(key);

/// The capital-number key, or null until the bus number is known.
String? primaryBusKey(String? busNumber) {
  final key = (busNumber ?? '').trim();
  return _isUsableKey(key) ? key : null;
}

/// Lowercase backup keys. Never includes the main key.
List<String> backupBusKeys(String busId, [String? busNumber]) {
  final primary = primaryBusKey(busNumber);
  final keys = <String>{
    busId.trim().toLowerCase(),
    (busNumber ?? '').trim().toLowerCase(),
  };
  return keys.where((k) => _isUsableKey(k) && k != primary).toList();
}

bool _hasPosition(LiveLocation? data) =>
    data != null &&
    (data['latitude'] ?? data['lat']) != null &&
    (data['longitude'] ?? data['lng']) != null;

DateTime _timeOf(LiveLocation data) =>
    DateTime.tryParse('${data['timestamp'] ?? ''}') ?? DateTime.fromMillisecondsSinceEpoch(0);

/// Main entry first; a backup only if the main one is missing or clearly stale.
LiveLocation? pickLiveLocation(LiveLocation? primary, Iterable<LiveLocation?> backups) {
  LiveLocation? newestBackup;
  for (final backup in backups) {
    if (!_hasPosition(backup)) continue;
    if (newestBackup == null || _timeOf(backup!).isAfter(_timeOf(newestBackup))) {
      newestBackup = backup;
    }
  }
  if (!_hasPosition(primary)) return newestBackup;
  if (newestBackup != null && _timeOf(newestBackup).difference(_timeOf(primary!)) > kBackupNewerBy) {
    return newestBackup;
  }
  return primary;
}

/// Watches the main and backup keys together and emits the chosen entry.
///
/// [busRecord] may emit again when a bus is renamed; the watched keys follow.
/// null is emitted only once it is known that no key has data.
Stream<LiveLocation?> watchLiveBusLocation({
  required String busId,
  required Stream<BusKeyRecord> busRecord,
  required Stream<LiveLocation?> Function(String key) watchKey,
  Duration recordTimeout = const Duration(seconds: 6),
}) {
  late final StreamController<LiveLocation?> controller;
  final subscriptions = <String, StreamSubscription<LiveLocation?>>{};
  final latest = <String, LiveLocation?>{};
  final failed = <String>{};
  StreamSubscription<BusKeyRecord>? recordSubscription;
  Timer? timer;
  String? primary;
  var backups = <String>[];
  var recordSettled = false;

  List<String> wanted() => [if (primary != null) primary!, ...backups];

  void emit() {
    final chosen = pickLiveLocation(latest[primary], backups.map((k) => latest[k]));
    if (chosen != null) {
      controller.add(chosen);
    } else if (recordSettled && wanted().every(latest.containsKey)) {
      if (failed.length == wanted().length) {
        controller.addError(StateError('Could not read the live bus location'));
      } else {
        controller.add(null);
      }
    }
  }

  void sync() {
    final keys = wanted();
    for (final key in subscriptions.keys.toList()) {
      if (!keys.contains(key)) {
        subscriptions.remove(key)!.cancel();
        latest.remove(key);
        failed.remove(key);
      }
    }
    for (final key in keys) {
      subscriptions.putIfAbsent(
        key,
        () => watchKey(key).listen(
          (data) {
            latest[key] = data;
            failed.remove(key);
            emit();
          },
          onError: (Object _) {
            latest[key] = null;
            failed.add(key);
            emit();
          },
        ),
      );
    }
  }

  void settleRecord() {
    timer?.cancel();
    recordSettled = true;
    emit();
  }

  controller = StreamController<LiveLocation?>.broadcast(
    onListen: () {
      primary = null;
      backups = backupBusKeys(busId);
      recordSettled = false;
      sync();
      timer = Timer(recordTimeout, settleRecord);
      recordSubscription = busRecord.listen(
        (record) {
          primary = primaryBusKey(record.number);
          backups = {...backupBusKeys(record.id, record.number), ...backupBusKeys(busId)}
              .where((k) => k != primary)
              .toList();
          sync();
          settleRecord();
        },
        onError: (Object _) => settleRecord(),
      );
    },
    onCancel: () {
      timer?.cancel();
      recordSubscription?.cancel();
      recordSubscription = null;
      for (final subscription in subscriptions.values) {
        subscription.cancel();
      }
      subscriptions.clear();
      latest.clear();
      failed.clear();
    },
  );
  return controller.stream;
}
