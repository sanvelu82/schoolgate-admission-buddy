import 'dart:async';
import 'dart:convert';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'firebase_service.dart';
import 'notification_center.dart';

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  // Message delivery in background/terminated state is handled by the OS tray.
  // Keep a copy in this phone's notification list.
  await NotificationCenter.record(message);

  if (message.data['type'] == 'admin_voice_alert') {
    final prefs = await SharedPreferences.getInstance();
    final userJson = prefs.getString('schoolgate_session_user');

    // ── ROLE CHECK ──────────────────────────────────────────────────────────
    // Only play the admin voice alert if the CURRENTLY logged-in user is
    // actually a transport admin. Prevents the alert firing on a parent's
    // device that previously had the admin logged in.
    String? userRole;
    String adminName = 'Admin';
    if (userJson != null) {
      try {
        final userData = jsonDecode(userJson);
        userRole = userData['role']?.toString().toLowerCase();
        adminName = userData['name']?.toString().split(' ').first ?? 'Admin';
      } catch (_) {}
    }

    final isAdmin = userRole == 'transport_admin' ||
        userRole == 'transportadmin' ||
        userRole == 'admin';

    if (!isAdmin) return; // Not an admin — do not speak.

    final busId = message.data['busId'] ?? 'A Bus';
    final started = message.data['started'] == 'true';

    final hour = DateTime.now().hour;
    final greeting =
        hour < 12 ? 'Good Morning' : (hour < 17 ? 'Good Afternoon' : 'Good Evening');
    final action = started ? 'started' : 'stopped';

    final speechText = '$greeting Mr $adminName, $busId has $action sharing Location';

    final flutterTts = FlutterTts();
    await flutterTts.awaitSpeakCompletion(true);
    await flutterTts.setVolume(1.0);
    await flutterTts.speak(speechText);
  }
}

class NotificationService {
  /// Set by main.dart: opens the notification list (when a notification is tapped).
  static void Function()? onOpenCenter;

  /// A notification started the app before anyone was logged in / the UI was
  /// ready; the list opens as soon as the home screen is showing.
  static bool pendingOpenCenter = false;

  static void _requestOpenCenter() {
    final open = onOpenCenter;
    if (open == null) {
      pendingOpenCenter = true;
      return;
    }
    open();
  }

  final FirebaseMessaging _messaging = FirebaseMessaging.instance;
  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();
  StreamSubscription<String>? _tokenRefreshSubscription;
  StreamSubscription<RemoteMessage>? _foregroundMessageSubscription;
  String? _lastKnownToken;

  static const String _arrivalChannelId = 'bus_arrival_alerts_v3';
  static const String _parentAlertChannelId = 'parent_bus_alert_v4';
  // Wrong-bus boarding, for transport admins: the admin_warning sound. Must match
  // WRONG_BUS_NOTIFICATION_CHANNEL_ID in functions/src/wrongBusLogic.ts.
  static const String _wrongBusChannelId = 'wrong_bus_alert';
  // Fee receipts: phone's normal sound, never the bus-stop sound.
  // Must match FEE_NOTIFICATION_CHANNEL_ID in functions/src/feeLogic.ts.
  static const String _feeChannelId = 'fee_updates';
  // Homework pushes: normal sound. Must match HOMEWORK_NOTIFICATION_CHANNEL_ID
  // in functions/src/homeworkLogic.ts.
  static const String _homeworkChannelId = 'homework_updates';
  // Academic calendar (events, holidays, reminders): normal sound. Must match
  // CALENDAR_NOTIFICATION_CHANNEL_ID in functions/src/calendarLogic.ts.
  static const String _calendarChannelId = 'calendar_updates';
  // School announcements: normal sound. Must match
  // ANNOUNCEMENT_NOTIFICATION_CHANNEL_ID in functions/src/announcementLogic.ts.
  static const String _announcementChannelId = 'school_announcements';

  /// Returns a stable integer notification ID from a string key so that
  /// Android *replaces* the existing notification instead of stacking a new one.
  /// Using a timestamp-based ID (old behaviour) caused spam because each
  /// delivery created a brand-new entry in the tray.
  static int _stableId(String key) {
    // Simple deterministic hash that stays in the 31-bit positive int range.
    int hash = 0;
    for (final char in key.codeUnits) {
      hash = (hash * 31 + char) & 0x7FFFFFFF;
    }
    return hash == 0 ? 1 : hash; // avoid 0 which cancels all notifications
  }

  static const AndroidNotificationChannel _arrivalChannel =
      AndroidNotificationChannel(
    _arrivalChannelId,
    'Bus Arrival Alerts',
    description: 'Notifications for bus stop arrival updates.',
    importance: Importance.max,
    playSound: true,
  );

  static const AndroidNotificationChannel _parentAlertChannel =
      AndroidNotificationChannel(
    _parentAlertChannelId,
    'Parent Bus Alert',
    description: 'Alert sound when bus arrives at stop.',
    importance: Importance.max,
    playSound: true,
    sound: RawResourceAndroidNotificationSound('notification'),
    enableVibration: true,
  );

  // Android never changes the sound of a channel that already exists on a phone:
  // to use another sound, give the channel a new id. The sound file must also be
  // listed in android/app/src/main/res/raw/keep.xml.
  static const AndroidNotificationChannel _wrongBusChannel =
      AndroidNotificationChannel(
    _wrongBusChannelId,
    'Wrong Bus Alert',
    description: 'A student is boarding a bus that is not theirs.',
    importance: Importance.max,
    playSound: true,
    sound: RawResourceAndroidNotificationSound('admin_warning'),
    enableVibration: true,
  );

  static const AndroidNotificationChannel _feeChannel =
      AndroidNotificationChannel(
    _feeChannelId,
    'Fee Updates',
    description: 'Fee payment receipts.',
    importance: Importance.high,
    playSound: true, // default notification sound
  );

  static const AndroidNotificationChannel _homeworkChannel =
      AndroidNotificationChannel(
    _homeworkChannelId,
    'Homework',
    description: 'Daily homework from school.',
    importance: Importance.high,
    playSound: true, // default notification sound
  );

  static const AndroidNotificationChannel _calendarChannel =
      AndroidNotificationChannel(
    _calendarChannelId,
    'School Calendar',
    description: 'Holidays, exams, PTMs and school events.',
    importance: Importance.high,
    playSound: true, // default notification sound
  );

  static const AndroidNotificationChannel _announcementChannel =
      AndroidNotificationChannel(
    _announcementChannelId,
    'School Announcements',
    description: 'Messages from the school: fees, transport, closures and more.',
    importance: Importance.high,
    playSound: true, // default notification sound
  );

  Future<void> initialize() async {
    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const settings = InitializationSettings(android: androidInit);
    await _localNotifications.initialize(
      settings,
      // Tapping a notification the app showed itself opens the notification list.
      onDidReceiveNotificationResponse: (_) => _requestOpenCenter(),
    );

    final androidPlugin = _localNotifications
        .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>();

    // Delete old channels to force recreation with new sound settings
    await androidPlugin?.deleteNotificationChannel(_arrivalChannelId);
    await androidPlugin?.deleteNotificationChannel(_parentAlertChannelId);

    // Create fresh channels with correct sound
    await androidPlugin?.createNotificationChannel(_arrivalChannel);
    await androidPlugin?.createNotificationChannel(_parentAlertChannel);
    await androidPlugin?.createNotificationChannel(_wrongBusChannel);
    await androidPlugin?.createNotificationChannel(_feeChannel);
    await androidPlugin?.createNotificationChannel(_homeworkChannel);
    await androidPlugin?.createNotificationChannel(_calendarChannel);
    await androidPlugin?.createNotificationChannel(_announcementChannel);

    // Request permission for Android 13+ (POST_NOTIFICATIONS)
    await androidPlugin?.requestNotificationsPermission();

    await _messaging.requestPermission(alert: true, badge: true, sound: true);
    await _messaging.setForegroundNotificationPresentationOptions(
      alert: true,
      badge: true,
      sound: true,
    );
    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

    await _foregroundMessageSubscription?.cancel();
    _foregroundMessageSubscription =
        FirebaseMessaging.onMessage.listen(_handleForegroundMessage);

    // Tapping a push from the system tray (app in background) → save + open the list.
    FirebaseMessaging.onMessageOpenedApp.listen((message) async {
      await NotificationCenter.record(message);
      _requestOpenCenter();
    });
    // App was closed and a tapped push started it.
    final initial = await _messaging.getInitialMessage();
    if (initial != null) {
      await NotificationCenter.record(initial);
      pendingOpenCenter = true;
    }
  }

  Future<void> _handleForegroundMessage(RemoteMessage message) async {
    // Keep a copy in this phone's notification list (local only).
    unawaited(NotificationCenter.record(message));
    final notification = message.notification;
    final title = notification?.title ??
        (message.data['title']?.toString() ?? 'Bus Alert');
    final body = notification?.body ??
        (message.data['body']?.toString() ?? 'Bus status updated');

    if (message.data['type'] == 'admin_voice_alert') {
      final prefs = await SharedPreferences.getInstance();
      final userJson = prefs.getString('schoolgate_session_user');

      // ── ROLE CHECK ────────────────────────────────────────────────────────
      // Only play admin TTS for transport admin roles.
      String? userRole;
      String adminName = 'Admin';
      if (userJson != null) {
        try {
          final userData = jsonDecode(userJson);
          userRole = userData['role']?.toString().toLowerCase();
          adminName = userData['name']?.toString().split(' ').first ?? 'Admin';
        } catch (_) {}
      }

      final isAdmin = userRole == 'transport_admin' ||
          userRole == 'transportadmin' ||
          userRole == 'admin';

      if (!isAdmin) return; // Not an admin — do not speak.

      final busId = message.data['busId'] ?? 'A Bus';
      final started = message.data['started'] == 'true';

      final hour = DateTime.now().hour;
      final greeting =
          hour < 12 ? 'Good Morning' : (hour < 17 ? 'Good Afternoon' : 'Good Evening');
      final action = started ? 'started' : 'stopped';

      final speechText = '$greeting Mr $adminName, $busId has $action sharing Location';

      final flutterTts = FlutterTts();
      await flutterTts.awaitSpeakCompletion(true);
      await flutterTts.setVolume(1.0);
      await flutterTts.speak(speechText);
      return;
    }

    // ── WRONG BUS (transport admin) ──────────────────────────────────────────
    // The admin's home screen is open and already plays admin_warning.mp3, so
    // the tray entry is silent; otherwise the sound would play twice.
    if (message.data['type'] == 'bus_alert') {
      await _showWrongBusNotification(
        title: title,
        body: body,
        stableKey: 'wrongbus_${message.data['alertId'] ?? body}',
      );
      return;
    }

    // ── FEE PAYMENT ──────────────────────────────────────────────────────────
    // Own channel and normal sound; never treated as a bus arrival.
    if (message.data['type'] == 'fee_payment') {
      await _showFeeNotification(
        title: title,
        body: body,
        stableKey: 'fee_${message.data['billId'] ?? title}',
      );
      return;
    }

    // ── HOMEWORK ─────────────────────────────────────────────────────────────
    // Own channel and normal sound. Same key per class-section-day, so a second
    // post that day replaces the earlier notification.
    if (message.data['type'] == 'homework') {
      final now = DateTime.now();
      await _showHomeworkNotification(
        title: title,
        body: body,
        stableKey: 'hw_${message.data['className']}_${message.data['section']}_${now.year}-${now.month}-${now.day}',
      );
      return;
    }

    // ── SCHOOL ANNOUNCEMENT ──────────────────────────────────────────────────
    if (message.data['type'] == 'announcement') {
      await _showChannelNotification(
        channelId: _announcementChannelId,
        channelName: 'School Announcements',
        channelDescription: 'Messages from the school: fees, transport, closures and more.',
        title: title,
        body: body,
        stableKey: 'ann_${message.data['announcementId'] ?? title}',
      );
      return;
    }

    // ── ACADEMIC CALENDAR ────────────────────────────────────────────────────
    // Own channel and normal sound; one notification per event (a re-send of
    // the same event replaces it).
    if (message.data['type'] == 'calendar') {
      await _showChannelNotification(
        channelId: _calendarChannelId,
        channelName: 'School Calendar',
        channelDescription: 'Holidays, exams, PTMs and school events.',
        title: title,
        body: body,
        stableKey: 'cal_${message.data['eventId'] ?? title}',
      );
      return;
    }

    // ── FOREGROUND NOTIFICATION ──────────────────────────────────────────────
    // On Android, FCM messages with a `notification` payload are NOT displayed
    // automatically when the app is in the foreground.  Only the `onMessage`
    // stream fires, so we must always show a local notification here.
    // (setForegroundNotificationPresentationOptions is iOS-only; it is a
    //  no-op on Android.)
    //
    // To prevent spam we apply two guards:
    //  1. A 20-minute per-stop cooldown in SharedPreferences.
    //  2. A stable notification ID so Android replaces the existing notification
    //     in the tray instead of adding a new one every time.

    // Only the real bus-stop alert plays the bus-stop sound. The word check is
    // kept just for old messages that carry no type; typed messages such as
    // attendance scans ("Child Reached School") use the normal sound.
    final messageType = message.data['type']?.toString() ?? '';
    final isBusArrival = messageType == 'bus_arrival' ||
        (messageType.isEmpty &&
            (title.toLowerCase().contains('reached') ||
                title.toLowerCase().contains('arriv') ||
                body.toLowerCase().contains('arriv')));

    if (isBusArrival) {
      final stopName = message.data['stopName']?.toString() ?? 'Stop';
      final prefs = await SharedPreferences.getInstance();
      final cacheKey = 'stop_alert_time_$stopName';

      final lastAlertMs = prefs.getInt(cacheKey);
      final nowMs = DateTime.now().millisecondsSinceEpoch;

      // 20-minute client-side cooldown (mirrors server-side cooldown).
      // Guards against duplicate FCM deliveries (multiple tokens) and race
      // with showStopArrivalAlert() on the live-tracking screen.
      if (lastAlertMs != null && nowMs - lastAlertMs < 20 * 60 * 1000) {
        return; // Already notified recently — suppress this duplicate.
      }
      await prefs.setInt(cacheKey, nowMs);
    }

    await _showLocalNotification(
      title: title,
      body: body,
      isBusArrival: isBusArrival,
      stableKey: message.data['stopId'] ?? message.data['stopName'] ?? title,
    );
  }

  Future<void> showStopArrivalAlert({
    required String stopName,
    required int distanceMeters,
  }) async {
    final prefs = await SharedPreferences.getInstance();
    final cacheKey = 'stop_alert_time_$stopName';

    final lastAlertMs = prefs.getInt(cacheKey);
    final nowMs = DateTime.now().millisecondsSinceEpoch;

    // 20-minute cooldown — prevents duplicate alerts when the tracking screen
    // detects proximity at the same time an FCM push arrives.
    if (lastAlertMs != null && nowMs - lastAlertMs < 20 * 60 * 1000) {
      return;
    }

    await prefs.setInt(cacheKey, nowMs);

    return _showLocalNotification(
      title: 'Bus reached $stopName',
      body: 'Bus is near your selected stop ($distanceMeters m).',
      isBusArrival: true,
      stableKey: stopName,
    );
  }

  Future<void> _showWrongBusNotification({
    required String title,
    required String body,
    required String stableKey,
  }) async {
    final androidDetails = AndroidNotificationDetails(
      _wrongBusChannelId,
      'Wrong Bus Alert',
      channelDescription: 'A student is boarding a bus that is not theirs.',
      importance: Importance.max,
      priority: Priority.high,
      silent: true,
      styleInformation: BigTextStyleInformation(body),
    );
    await _localNotifications.show(
      _stableId(stableKey),
      title,
      body,
      NotificationDetails(android: androidDetails),
    );
  }

  Future<void> _showFeeNotification({
    required String title,
    required String body,
    required String stableKey,
  }) async {
    final androidDetails = AndroidNotificationDetails(
      _feeChannelId,
      'Fee Updates',
      channelDescription: 'Fee payment receipts.',
      importance: Importance.high,
      priority: Priority.high,
      playSound: true, // default sound, not the bus-stop sound
      styleInformation: BigTextStyleInformation(body), // show every line of the receipt
      ticker: 'schoolgate-fee',
    );
    await _localNotifications.show(
      _stableId(stableKey),
      title,
      body,
      NotificationDetails(android: androidDetails),
    );
  }

  Future<void> _showChannelNotification({
    required String channelId,
    required String channelName,
    required String channelDescription,
    required String title,
    required String body,
    required String stableKey,
  }) async {
    final androidDetails = AndroidNotificationDetails(
      channelId,
      channelName,
      channelDescription: channelDescription,
      importance: Importance.high,
      priority: Priority.high,
      playSound: true, // default sound, not the bus-stop sound
      styleInformation: BigTextStyleInformation(body),
    );
    await _localNotifications.show(
      _stableId(stableKey),
      title,
      body,
      NotificationDetails(android: androidDetails),
    );
  }

  Future<void> _showHomeworkNotification({
    required String title,
    required String body,
    required String stableKey,
  }) async {
    final androidDetails = AndroidNotificationDetails(
      _homeworkChannelId,
      'Homework',
      channelDescription: 'Daily homework from school.',
      importance: Importance.high,
      priority: Priority.high,
      playSound: true, // default sound, not the bus-stop sound
      styleInformation: BigTextStyleInformation(body),
      ticker: 'schoolgate-homework',
    );
    await _localNotifications.show(
      _stableId(stableKey),
      title,
      body,
      NotificationDetails(android: androidDetails),
    );
  }

  Future<void> _showLocalNotification({
    required String title,
    required String body,
    bool isBusArrival = false,
    String stableKey = '',
  }) async {
    final channelId = isBusArrival ? _parentAlertChannelId : _arrivalChannelId;

    final androidDetails = AndroidNotificationDetails(
      channelId,
      isBusArrival ? 'Parent Bus Alert' : 'Bus Arrival Alerts',
      channelDescription: isBusArrival
          ? 'Alert sound when bus arrives at stop.'
          : 'Notifications for bus stop arrival updates.',
      importance: Importance.max,
      priority: Priority.high,
      playSound: true,
      sound: isBusArrival ? const RawResourceAndroidNotificationSound('notification') : null,
      enableVibration: true,
      ticker: 'schoolgate-alert',
    );

    // Use a *stable* ID derived from the stop/content key so Android replaces
    // the existing notification in the tray instead of stacking a new one.
    // The old code used millisecondsSinceEpoch % 100000 which produced a
    // unique ID every call — causing spam in the notification drawer.
    final notifId = stableKey.isNotEmpty
        ? _stableId(stableKey)
        : _stableId(title);

    final details = NotificationDetails(android: androidDetails);
    await _localNotifications.show(
      notifId,
      title,
      body,
      details,
    );
  }

  /// Teachers / principal: keep this device's token on their staff document.
  Future<void> syncStaffToken({
    required String staffDocId,
    required FirebaseService firebaseService,
  }) async {
    final token = await _messaging.getToken();
    if (token == null || token.trim().isEmpty) return;
    _lastKnownToken = token;
    await firebaseService.registerStaffFcmToken(staffDocId: staffDocId, token: token);
    await _tokenRefreshSubscription?.cancel();
    _tokenRefreshSubscription = _messaging.onTokenRefresh.listen((newToken) async {
      _lastKnownToken = newToken;
      await firebaseService.registerStaffFcmToken(staffDocId: staffDocId, token: newToken);
    });
  }

  Future<void> syncParentToken({
    required String parentId,
    required FirebaseService firebaseService,
  }) async {
    final token = await _messaging.getToken();
    if (token == null || token.trim().isEmpty) {
      return;
    }

    _lastKnownToken = token;
    await firebaseService.registerParentFcmToken(
      parentId: parentId,
      token: token,
    );

    await _tokenRefreshSubscription?.cancel();
    _tokenRefreshSubscription = _messaging.onTokenRefresh.listen((newToken) async {
      final oldToken = _lastKnownToken;
      _lastKnownToken = newToken;
      // Remove stale old token first, then register new one.
      // Keeps fcmTokens containing exactly 1 token at all times.
      if (oldToken != null && oldToken.isNotEmpty && oldToken != newToken) {
        await firebaseService.unregisterParentFcmToken(
          parentId: parentId,
          token: oldToken,
        );
      }
      await firebaseService.registerParentFcmToken(
        parentId: parentId,
        token: newToken,
      );
    });
  }

  Future<void> clearParentToken({
    required String parentId,
    required FirebaseService firebaseService,
  }) async {
    final token = _lastKnownToken ?? await _messaging.getToken();
    if (token != null && token.trim().isNotEmpty) {
      await firebaseService.unregisterParentFcmToken(
        parentId: parentId,
        token: token,
      );
    }

    // Unsubscribe from admin topic in case this device was previously used as
    // a transport-admin and is now being logged out by a parent. This ensures
    // the device stops receiving admin_voice_alert broadcasts.
    try {
      await _messaging.unsubscribeFromTopic('admin_alerts');
    } catch (_) {}

    await _tokenRefreshSubscription?.cancel();
    await _foregroundMessageSubscription?.cancel();
    _foregroundMessageSubscription = null;
    _tokenRefreshSubscription = null;
    _lastKnownToken = null;
  }
}
