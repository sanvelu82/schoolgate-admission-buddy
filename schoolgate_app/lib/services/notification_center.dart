import 'dart:convert';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// One notification received on this phone.
class AppNotification {
  final String id;
  final String title;
  final String body;
  final String type; // announcement | homework | calendar | fee_payment | bus_arrival | general …
  final int receivedAt; // ms since epoch
  final bool read;
  final Map<String, String> data; // small routing hints only (ids, class…)

  const AppNotification({
    required this.id,
    required this.title,
    required this.body,
    required this.type,
    required this.receivedAt,
    this.read = false,
    this.data = const {},
  });

  AppNotification asRead() =>
      AppNotification(id: id, title: title, body: body, type: type, receivedAt: receivedAt, read: true, data: data);

  Map<String, dynamic> toJson() => {
        'id': id,
        't': title,
        'b': body,
        'y': type,
        'at': receivedAt,
        'r': read ? 1 : 0,
        if (data.isNotEmpty) 'd': data,
      };

  static AppNotification? fromJson(dynamic j) {
    if (j is! Map) return null;
    final id = j['id']?.toString();
    final at = j['at'];
    if (id == null || id.isEmpty || at is! int) return null;
    return AppNotification(
      id: id,
      title: (j['t'] ?? '').toString(),
      body: (j['b'] ?? '').toString(),
      type: (j['y'] ?? 'general').toString(),
      receivedAt: at,
      read: j['r'] == 1,
      data: (j['d'] is Map)
          ? (j['d'] as Map).map((k, v) => MapEntry(k.toString(), v.toString()))
          : const {},
    );
  }
}

/// Notification history, stored ONLY on this phone (no Firestore reads or
/// writes). Kept per logged-in user, newest first, at most [maxItems] from the
/// last [keepDays] days. Works from the background isolate too, because it
/// goes through SharedPreferences (reloaded before every write).
///
/// A push is recorded when it arrives while the app is open, or when the
/// person taps it in the system tray. (Android shows pushes that arrive while
/// the app is closed itself and does not run app code for them.)
class NotificationCenter extends ChangeNotifier {
  NotificationCenter._();
  static final NotificationCenter instance = NotificationCenter._();

  static const int maxItems = 100;
  static const int keepDays = 30;
  static const Duration dupWindow = Duration(minutes: 10);
  static const _sessionKey = 'schoolgate_session_user';

  String? _userKey;
  List<AppNotification> _items = const [];

  List<AppNotification> get items => _items;
  int get unread => _items.where((n) => !n.read).length;

  static String _storageKey(String userKey) => 'notif_center_v1_$userKey';

  static String? _currentUser(SharedPreferences prefs) {
    try {
      final raw = prefs.getString(_sessionKey);
      if (raw == null) return null;
      final id = (jsonDecode(raw) as Map)['id']?.toString();
      return (id == null || id.isEmpty) ? null : id;
    } catch (_) {
      return null;
    }
  }

  static List<AppNotification> _read(SharedPreferences prefs, String userKey) {
    try {
      final raw = prefs.getString(_storageKey(userKey));
      if (raw == null) return [];
      final cutoff = DateTime.now().subtract(const Duration(days: keepDays)).millisecondsSinceEpoch;
      return (jsonDecode(raw) as List)
          .map(AppNotification.fromJson)
          .whereType<AppNotification>()
          .where((n) => n.receivedAt >= cutoff)
          .toList()
        ..sort((a, b) => b.receivedAt.compareTo(a.receivedAt));
    } catch (_) {
      return [];
    }
  }

  Future<void> _write(SharedPreferences prefs, String userKey, List<AppNotification> list) async {
    final trimmed = list.length > maxItems ? list.sublist(0, maxItems) : list;
    await prefs.setString(_storageKey(userKey), jsonEncode(trimmed.map((n) => n.toJson()).toList()));
    if (_userKey == userKey) {
      _items = trimmed;
      notifyListeners();
    }
  }

  /// Loads the history of whoever is logged in (reloads when the user changes).
  Future<void> ensureLoaded() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final user = _currentUser(prefs);
    if (user == null) {
      if (_userKey != null || _items.isNotEmpty) {
        _userKey = null;
        _items = const [];
        notifyListeners();
      }
      return;
    }
    _userKey = user;
    _items = _read(prefs, user);
    notifyListeners();
  }

  /// Saves a received push for the logged-in user. Safe to call twice for the
  /// same message (matched by id).
  static Future<void> record(RemoteMessage message) async {
    final type = message.data['type']?.toString() ?? 'general';
    if (type == 'admin_voice_alert') return; // internal, not a user notification
    final title = message.notification?.title ?? message.data['title']?.toString() ?? '';
    final body = message.notification?.body ?? message.data['body']?.toString() ?? '';
    if (title.isEmpty && body.isEmpty) return;

    final id = message.messageId ?? '';
    final keep = <String, String>{
      for (final k in const ['announcementId', 'eventId', 'className', 'section', 'category', 'eventType', 'alertId'])
        if (message.data[k] != null) k: message.data[k].toString(),
    };
    await add(id: id, title: title, body: body, type: type, data: keep);
  }

  /// Saves one notification for the logged-in user. Ignored when the same id
  /// is already stored, or when the same title and text arrived in the last
  /// [dupWindow] (the same alert reaching the phone by two routes).
  static Future<void> add({
    String id = '',
    required String title,
    required String body,
    required String type,
    Map<String, String> data = const {},
    DateTime? at,
  }) async {
    final now = at ?? DateTime.now();
    if (id.isEmpty) id = '${type}_${title.hashCode}_${body.hashCode}_${now.millisecondsSinceEpoch ~/ 60000}';
    final prefs = await SharedPreferences.getInstance();
    await prefs.reload();
    final user = _currentUser(prefs);
    if (user == null) return;
    final list = instance._userKey == user ? List.of(instance._items) : _read(prefs, user);
    final cutoff = now.millisecondsSinceEpoch - dupWindow.inMilliseconds;
    if (list.any((n) => n.id == id || (n.title == title && n.body == body && n.receivedAt >= cutoff))) return;
    list.insert(0, AppNotification(id: id, title: title, body: body, type: type, receivedAt: now.millisecondsSinceEpoch, data: data));
    await instance._write(prefs, user, list);
  }

  Future<void> _mutate(List<AppNotification> Function(List<AppNotification>) change) async {
    final user = _userKey;
    if (user == null) return;
    final prefs = await SharedPreferences.getInstance();
    await _write(prefs, user, change(List.of(_items)));
  }

  Future<void> markRead(String id) => _mutate((l) => [for (final n in l) n.id == id && !n.read ? n.asRead() : n]);
  Future<void> markAllRead() => _mutate((l) => [for (final n in l) n.read ? n : n.asRead()]);
  Future<void> remove(String id) => _mutate((l) => l.where((n) => n.id != id).toList());
  Future<void> clear() => _mutate((_) => []);
}
