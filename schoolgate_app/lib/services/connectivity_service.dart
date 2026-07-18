import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';

/// Lightweight connectivity monitor that checks actual Firestore reachability.
/// Exposes a stream of online/offline state and triggers sync on reconnect.
class ConnectivityService {
  static final ConnectivityService _instance = ConnectivityService._internal();
  factory ConnectivityService() => _instance;
  ConnectivityService._internal();

  final StreamController<bool> _controller = StreamController<bool>.broadcast();
  Stream<bool> get onlineStream => _controller.stream;

  bool _isOnline = true;
  bool get isOnline => _isOnline;

  Timer? _checkTimer;
  VoidCallback? _onReconnect;

  /// Start periodic connectivity checks.
  /// [onReconnect] is called when transitioning from offline → online.
  void startMonitoring({VoidCallback? onReconnect}) {
    _onReconnect = onReconnect;
    _checkTimer?.cancel();
    _checkTimer = Timer.periodic(const Duration(seconds: 10), (_) => _checkConnectivity());
    // Run an immediate check
    _checkConnectivity();
  }

  void stopMonitoring() {
    _checkTimer?.cancel();
    _checkTimer = null;
  }

  Future<void> _checkConnectivity() async {
    try {
      // Attempt a lightweight Firestore operation to verify actual connectivity
      await FirebaseFirestore.instance
          .collection('_connectivity_check')
          .doc('ping')
          .get(const GetOptions(source: Source.server))
          .timeout(const Duration(seconds: 5));
      _setOnline(true);
    } catch (_) {
      _setOnline(false);
    }
  }

  void _setOnline(bool online) {
    final wasOffline = !_isOnline;
    _isOnline = online;
    _controller.add(online);
    // Trigger sync callback on offline → online transition
    if (online && wasOffline && _onReconnect != null) {
      _onReconnect!();
    }
  }

  /// Force a connectivity check right now (e.g., before a scan)
  Future<bool> checkNow() async {
    try {
      await FirebaseFirestore.instance
          .collection('_connectivity_check')
          .doc('ping')
          .get(const GetOptions(source: Source.server))
          .timeout(const Duration(seconds: 3));
      _setOnline(true);
      return true;
    } catch (_) {
      _setOnline(false);
      return false;
    }
  }

  void dispose() {
    _checkTimer?.cancel();
    _controller.close();
  }
}

typedef VoidCallback = void Function();
