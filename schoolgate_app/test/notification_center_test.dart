import 'dart:convert';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/services/notification_center.dart';
import 'package:shared_preferences/shared_preferences.dart';

RemoteMessage msg(String id, String title, {String type = 'announcement', String body = 'Body'}) => RemoteMessage(
      messageId: id,
      data: {'type': type, 'announcementId': 'a-$id'},
      notification: RemoteNotification(title: title, body: body),
    );

Future<void> loginAs(String userId, [Map<String, Object> extra = const {}]) async {
  SharedPreferences.setMockInitialValues({
    'schoolgate_session_user': jsonEncode({'id': userId, 'role': 'parent'}),
    ...extra,
  });
  await NotificationCenter.instance.ensureLoaded();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('a received push is saved unread, newest first, with routing hints', () async {
    await loginAs('P1');
    await NotificationCenter.record(msg('m1', 'First'));
    await NotificationCenter.record(msg('m2', 'Second', type: 'homework'));
    final items = NotificationCenter.instance.items;
    expect(items.map((n) => n.title), ['Second', 'First']);
    expect(items.every((n) => !n.read), isTrue);
    expect(NotificationCenter.instance.unread, 2);
    expect(items.last.data['announcementId'], 'a-m1');
  });

  test('the same message is stored once (tap after foreground delivery)', () async {
    await loginAs('P1');
    await NotificationCenter.record(msg('m1', 'First'));
    await NotificationCenter.record(msg('m1', 'First'));
    expect(NotificationCenter.instance.items.length, 1);
  });

  test('read state, mark all, delete and clear persist', () async {
    await loginAs('P1');
    await NotificationCenter.record(msg('m1', 'A'));
    await NotificationCenter.record(msg('m2', 'B'));
    await NotificationCenter.instance.markRead('m1');
    expect(NotificationCenter.instance.unread, 1);

    // Survives an app restart: reload from storage.
    await NotificationCenter.instance.ensureLoaded();
    expect(NotificationCenter.instance.items.firstWhere((n) => n.id == 'm1').read, isTrue);
    expect(NotificationCenter.instance.unread, 1);

    await NotificationCenter.instance.markAllRead();
    expect(NotificationCenter.instance.unread, 0);
    await NotificationCenter.instance.remove('m2');
    expect(NotificationCenter.instance.items.map((n) => n.id), ['m1']);
    await NotificationCenter.instance.clear();
    expect(NotificationCenter.instance.items, isEmpty);
  });

  test('each logged-in user has a separate list', () async {
    await loginAs('P1');
    await NotificationCenter.record(msg('m1', 'For P1'));
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('schoolgate_session_user', jsonEncode({'id': 'T9', 'role': 'teacher'}));
    await NotificationCenter.instance.ensureLoaded();
    expect(NotificationCenter.instance.items, isEmpty);
    await NotificationCenter.record(msg('m2', 'For T9'));
    await prefs.setString('schoolgate_session_user', jsonEncode({'id': 'P1', 'role': 'parent'}));
    await NotificationCenter.instance.ensureLoaded();
    expect(NotificationCenter.instance.items.map((n) => n.title), ['For P1']);
  });

  test('nothing is saved when nobody is logged in, and internal alerts are skipped', () async {
    SharedPreferences.setMockInitialValues({});
    await NotificationCenter.instance.ensureLoaded();
    await NotificationCenter.record(msg('m1', 'No user'));
    expect(NotificationCenter.instance.items, isEmpty);
    await loginAs('P1');
    await NotificationCenter.record(msg('v1', 'Voice', type: 'admin_voice_alert'));
    expect(NotificationCenter.instance.items, isEmpty);
  });

  test('keeps at most 100 and drops entries older than 30 days', () async {
    final old = DateTime.now().subtract(const Duration(days: 31)).millisecondsSinceEpoch;
    final fresh = DateTime.now().subtract(const Duration(days: 2)).millisecondsSinceEpoch;
    await loginAs('P1', {
      'notif_center_v1_P1': jsonEncode([
        {'id': 'old', 't': 'Old', 'b': '', 'y': 'general', 'at': old, 'r': 0},
        {'id': 'fresh', 't': 'Fresh', 'b': '', 'y': 'general', 'at': fresh, 'r': 1},
      ]),
    });
    expect(NotificationCenter.instance.items.map((n) => n.id), ['fresh']);

    for (var i = 0; i < 105; i++) {
      await NotificationCenter.record(msg('n$i', 'Msg $i'));
    }
    expect(NotificationCenter.instance.items.length, NotificationCenter.maxItems);
    expect(NotificationCenter.instance.items.first.title, 'Msg 104');
  });

  test('the same alert arriving by two routes is stored once', () async {
    await loginAs('A1');
    await NotificationCenter.add(id: 'alert_x', title: 'Wrong Bus', body: 'Ravi 5-A boarded B2', type: 'bus_alert');
    await NotificationCenter.record(msg('push-1', 'Wrong Bus')); // different id, same title but other body
    await NotificationCenter.add(id: 'push-2', title: 'Wrong Bus', body: 'Ravi 5-A boarded B2', type: 'general');
    await NotificationCenter.add(id: 'alert_x', title: 'Wrong Bus', body: 'changed', type: 'bus_alert');
    expect(NotificationCenter.instance.items.where((n) => n.body == 'Ravi 5-A boarded B2').length, 1);
    expect(NotificationCenter.instance.items.where((n) => n.id == 'alert_x').length, 1);
  });
}
