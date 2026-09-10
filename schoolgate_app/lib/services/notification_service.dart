import 'dart:async';
import 'dart:convert';
import 'package:flutter_tts/flutter_tts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'firebase_service.dart';

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  // Message delivery in background/terminated state is handled by the OS tray.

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
  final FirebaseMessaging _messaging = FirebaseMessaging.instance;
  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();
  StreamSubscription<String>? _tokenRefreshSubscription;
  StreamSubscription<RemoteMessage>? _foregroundMessageSubscription;
  String? _lastKnownToken;

  static const String _arrivalChannelId = 'bus_arrival_alerts_v3';
  static const String _parentAlertChannelId = 'parent_bus_alert_v4';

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

  Future<void> initialize() async {
    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const settings = InitializationSettings(android: androidInit);
    await _localNotifications.initialize(settings);

    final androidPlugin = _localNotifications
        .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin>();

    // Delete old channels to force recreation with new sound settings
    await androidPlugin?.deleteNotificationChannel(_arrivalChannelId);
    await androidPlugin?.deleteNotificationChannel(_parentAlertChannelId);

    // Create fresh channels with correct sound
    await androidPlugin?.createNotificationChannel(_arrivalChannel);
    await androidPlugin?.createNotificationChannel(_parentAlertChannel);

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
  }

  Future<void> _handleForegroundMessage(RemoteMessage message) async {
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

    final isBusArrival = message.data['type'] == 'bus_arrival' ||
        title.toLowerCase().contains('reached') ||
        title.toLowerCase().contains('arriv') ||
        body.toLowerCase().contains('arriv');

    if (isBusArrival) {
      final stopName = message.data['stopName']?.toString() ?? 'Stop';
      final prefs = await SharedPreferences.getInstance();
      final cacheKey = 'stop_alert_time_$stopName';
      
      final lastAlertMs = prefs.getInt(cacheKey);
      final nowMs = DateTime.now().millisecondsSinceEpoch;
      
      // 4 hours cooldown
      if (lastAlertMs != null && nowMs - lastAlertMs < 4 * 60 * 60 * 1000) {
        return; // Already notified recently (via tracking screen or previous FCM)
      }
      await prefs.setInt(cacheKey, nowMs);
    }

    await _showLocalNotification(
      title: title,
      body: body,
      isBusArrival: isBusArrival,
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
    
    // 4 hours cooldown
    if (lastAlertMs != null && nowMs - lastAlertMs < 4 * 60 * 60 * 1000) {
      return;
    }
    
    await prefs.setInt(cacheKey, nowMs);

    return _showLocalNotification(
      title: 'Bus reached $stopName',
      body: 'Bus is near your selected stop ($distanceMeters m).',
      isBusArrival: true,
    );
  }

  Future<void> _showLocalNotification({
    required String title,
    required String body,
    bool isBusArrival = false,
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

    final details = NotificationDetails(android: androidDetails);
    await _localNotifications.show(
      DateTime.now().millisecondsSinceEpoch % 100000,
      title,
      body,
      details,
    );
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
