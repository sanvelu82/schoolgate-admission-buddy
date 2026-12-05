import 'package:flutter/foundation.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'dart:async';
import 'dart:convert';
import '../models/index.dart';

class AuthService extends ChangeNotifier {
  static const String _parentsCollection = 'parents';
  static const String _driversCollection = 'drivers';
  static const String _staffCollection = 'staff';
  static const String _devParentId = 'PARENT001';
  static const String _devParentPin = '123456';
  static const String _devDriverId = 'DRIVER001';
  static const String _devDriverPin = '654321';
  static const String _deviceIdPreferenceKey = 'schoolgate_device_id';
  static const String _sessionUserPreferenceKey = 'schoolgate_session_user';
  static const String _sessionDocPathPreferenceKey = 'schoolgate_session_doc_path';
  static const String _sessionNoncePreferenceKey = 'schoolgate_session_nonce';
  static const String _sessionDeviceIdPreferenceKey = 'schoolgate_session_device_id';
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  final Uuid _uuid = const Uuid();

  StreamSubscription<DocumentSnapshot<Map<String, dynamic>>>? _sessionGuardSubscription;
  String? _activeSessionNonce;
  String? _activeSessionDocPath;
  String? _activeDeviceId;

  bool _isAuthenticated = false;
  bool _isInitializing = true;
  AuthUser? _currentUser;
  String? _errorMessage;
  bool _isLoggingOut = false;

  bool get isAuthenticated => _isAuthenticated;
  bool get isInitializing => _isInitializing;
  bool get isLoggingOut => _isLoggingOut;
  AuthUser? get currentUser => _currentUser;
  String? get errorMessage => _errorMessage;

  AuthService() {
    unawaited(_restoreSession());
  }

  Future<bool> loginWithPIN({
    required String userId,
    required String pin,
    required String role, // 'parent' or 'staff'
  }) async {
    try {
      _errorMessage = null;

      final normalizedRole = role.trim().toLowerCase();
      if (normalizedRole != 'parent' && normalizedRole != 'staff') {
        _errorMessage = 'Invalid role selected.';
        notifyListeners();
        return false;
      }

      if (!_isSixDigitPin(pin)) {
        _errorMessage = 'PIN must be exactly 6 digits.';
        notifyListeners();
        return false;
      }

      final localFallbackSuccess = _tryLocalDevLogin(
        userId: userId,
        pin: pin,
        role: normalizedRole,
      );
      if (localFallbackSuccess) {
        notifyListeners();
        return true;
      }

      final userDoc = await _findUserDocument(
        role: normalizedRole,
        userId: userId,
      );

      if (userDoc == null) {
        _errorMessage =
            normalizedRole == 'parent' ? 'Parent not found.' : 'Staff not found.';
        notifyListeners();
        return false;
      }

      final data = userDoc.data() as Map<String, dynamic>;
      final isValid = _validateRolePin(
        role: normalizedRole,
        data: data,
        inputPin: pin,
      );

      if (!isValid) {
        _errorMessage = 'Invalid ID or PIN.';
        notifyListeners();
        return false;
      }

      final actualRole = normalizedRole == 'staff' ? (data['role']?.toString().toLowerCase() ?? 'driver') : normalizedRole;

      final sessionClaim = await _claimSingleDeviceSession(
        userReference: userDoc.reference,
        role: actualRole,
      );
      if (!sessionClaim.allowed) {
        _errorMessage = sessionClaim.errorMessage;
        notifyListeners();
        return false;
      }

      final displayName =
          (data['name'] ?? data['fullName'] ?? data['parentName'] ?? data['driverName'] ?? '')
              .toString()
              .trim();
      final emailValue = (data['email'] ?? '').toString().trim();

      _isAuthenticated = true;
      _currentUser = AuthUser(
        id: userDoc.id,
        name: displayName.isEmpty
            ? (normalizedRole == 'parent' ? 'Parent' : 'Staff')
            : displayName,
        email: emailValue.isEmpty ? '$userId@schoolgate.local' : emailValue,
        role: actualRole,
        lastLogin: DateTime.now(),
        classes: (data['classes'] as List<dynamic>?)?.map((e) => e.toString()).toList(),
        assignedBusId: data['assignedBusId']?.toString(),
        assignedBusNumber: data['assignedBusNumber']?.toString(),
        needsTransport: data['needsTransport'] as bool?,
        // Staff photo only; parents' photos are not shown in the app.
        photoUrl: normalizedRole == 'parent'
            ? null
            : (data['photo'] ?? data['photoUrl'] ?? data['profilePhoto'])?.toString(),
      );

      // Non-blocking best-effort last login update.
      _updateLastLogin(
        role: actualRole,
        docId: userDoc.id,
      );

      await _persistSession();

      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = 'Login failed: $e';
      notifyListeners();
      return false;
    }
  }

  Future<void> logout() async {
    _isLoggingOut = true;
    notifyListeners();
    
    // Firestore writes only complete after the server acks them, so offline
    // these could hang forever and leave the logout spinner on screen.
    // The writes stay queued locally and sync when the device is back online.
    const remoteTimeout = Duration(seconds: 6);
    await _clearLocalDeviceToken().timeout(remoteTimeout, onTimeout: () {});
    await _releaseSingleDeviceSession().timeout(remoteTimeout, onTimeout: () {});
    try {
      await _clearPersistedSession();
    } catch (e) {
      debugPrint('Logout: clearing persisted session failed: $e');
    }
    _isAuthenticated = false;
    _currentUser = null;
    _errorMessage = null;
    
    _isLoggingOut = false;
    notifyListeners();
  }

  @override
  void dispose() {
    _sessionGuardSubscription?.cancel();
    super.dispose();
  }

  Future<bool> validatePIN(String pin) async {
    return _isSixDigitPin(pin);
  }

  Future<DocumentSnapshot?> _findUserDocument({
    required String role,
    required String userId,
  }) async {
    final collection = _firestore.collection(
      role == 'parent' ? _parentsCollection : _staffCollection,
    );

    // 1) Fast path: direct doc id lookup.
    final byDocId = await collection.doc(userId).get();
    if (byDocId.exists) {
      return byDocId;
    }

    // 2) Fallback: query common identifier fields.
    final idFields = role == 'parent'
      ? <String>['id', 'parentId', 'parentID', 'parentIdNumber', 'userId', 'phone']
      : <String>['id', 'staffId', 'driverId', 'driverID', 'driverIdNumber', 'userId', 'phone'];

    for (final field in idFields) {
      final snapshot = await collection.where(field, isEqualTo: userId).limit(1).get();
      if (snapshot.docs.isNotEmpty) {
        return snapshot.docs.first;
      }
    }

    if (role == 'staff') {
      final drivers = _firestore.collection(_driversCollection);

      final byDocIdInDrivers = await drivers.doc(userId).get();
      if (byDocIdInDrivers.exists) {
        return byDocIdInDrivers;
      }

      for (final field in const ['id', 'driverId', 'driverID', 'driverIdNumber', 'userId', 'phone']) {
        final snapshot = await drivers
            .where(field, isEqualTo: userId)
            .limit(1)
            .get();
        if (snapshot.docs.isNotEmpty) {
          return snapshot.docs.first;
        }
      }
    }

    return null;
  }

  bool _validateRolePin({
    required String role,
    required Map<String, dynamic> data,
    required String inputPin,
  }) {
    if (role == 'parent') {
      return _validateParentPin(data, inputPin);
    }
    return _validateStaffPin(data, inputPin);
  }

  bool _validateParentPin(Map<String, dynamic> data, String inputPin) {
    // Preferred: explicit parent PIN fields.
    final explicitPin = _firstNonEmptyString(data, <String>[
      'pin',
      'parentPin',
      'mpin',
      'parentPIN',
    ]);
    if (explicitPin != null && _isSixDigitPin(explicitPin)) {
      return explicitPin == inputPin;
    }

    // Fallback: last 6 digits of phone value.
    final phone = _firstNonEmptyString(data, <String>[
      'phone',
      'phoneNumber',
      'mobile',
      'contactNumber',
      'parentPhone',
    ]);
    if (phone == null) {
      return false;
    }

    final digits = phone.replaceAll(RegExp(r'\D'), '');
    if (digits.length < 6) {
      return false;
    }
    final derivedPin = digits.substring(digits.length - 6);
    return derivedPin == inputPin;
  }

  bool _validateStaffPin(Map<String, dynamic> data, String inputPin) {
    final storedPin = _firstNonEmptyString(data, <String>[
      'pin',
      'staffPin',
      'teacherPin',
      'driverPin',
      'mpin',
      'driverPIN',
      'password',
    ]);
    if (storedPin != null) {
      return storedPin == inputPin;
    }

    final phone = _firstNonEmptyString(data, <String>['phone', 'phoneNumber', 'mobile', 'contactNumber']);
    if (phone == null) {
      return false;
    }

    final digits = phone.replaceAll(RegExp(r'\D'), '');
    if (digits.length < 6) {
      return false;
    }
    return digits.substring(digits.length - 6) == inputPin;
  }

  String? _firstNonEmptyString(Map<String, dynamic> data, List<String> keys) {
    for (final key in keys) {
      final value = data[key];
      if (value == null) {
        continue;
      }
      final normalized = value.toString().trim();
      if (normalized.isNotEmpty) {
        return normalized;
      }
    }
    return null;
  }

  bool _isSixDigitPin(String pin) {
    final normalized = pin.trim();
    return RegExp(r'^\d{6}$').hasMatch(normalized);
  }

  Future<void> _updateLastLogin({
    required String role,
    required String docId,
  }) async {
    try {
      if (role == 'parent') {
        await _firestore.collection(_parentsCollection).doc(docId).update(<String, dynamic>{
          'lastLogin': FieldValue.serverTimestamp(),
        });
        return;
      }

      // Staff records may live in either staff or drivers collection.
      try {
        await _firestore.collection(_staffCollection).doc(docId).update(<String, dynamic>{
          'lastLogin': FieldValue.serverTimestamp(),
        });
        return;
      } catch (_) {
        await _firestore.collection(_driversCollection).doc(docId).update(<String, dynamic>{
          'lastLogin': FieldValue.serverTimestamp(),
        });
      }
    } catch (_) {
      // Ignore write failures to keep login flow resilient.
    }
  }

  Future<_SessionClaimResult> _claimSingleDeviceSession({
    required DocumentReference<Object?> userReference,
    required String role,
  }) async {
    try {
      final deviceId = await _getOrCreateDeviceId();
      final snapshot = await userReference.get();
      final data = snapshot.data() as Map<String, dynamic>? ?? <String, dynamic>{};
      final activeDeviceId = (data['activeDeviceId'] ?? '').toString().trim();

      // If another device appears active, allow secure takeover after successful PIN validation.
      // This prevents stale lockouts caused by app reinstall/device-id changes.
      if (activeDeviceId.isNotEmpty && activeDeviceId != deviceId) {
        debugPrint('Session takeover: replacing activeDeviceId=$activeDeviceId with $deviceId');
      }

      final sessionNonce = '${DateTime.now().microsecondsSinceEpoch}-${deviceId.substring(0, 6)}';
      await userReference.set(<String, dynamic>{
        'activeDeviceId': deviceId,
        'activeSessionNonce': sessionNonce,
        'activeSessionRole': role,
        'activeSessionUpdatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));

      _activeDeviceId = deviceId;
      _activeSessionNonce = sessionNonce;
      _activeSessionDocPath = userReference.path;
      _startSessionGuard(userReference: userReference, expectedNonce: sessionNonce, expectedDeviceId: deviceId);

      return const _SessionClaimResult(allowed: true);
    } catch (e) {
      return _SessionClaimResult(
        allowed: false,
        errorMessage: 'Could not verify single-device login: $e',
      );
    }
  }

  void _startSessionGuard({
    required DocumentReference<Object?> userReference,
    required String expectedNonce,
    required String expectedDeviceId,
  }) {
    _sessionGuardSubscription?.cancel();
    _sessionGuardSubscription = userReference
        .withConverter<Map<String, dynamic>>(
          fromFirestore: (snapshot, _) => snapshot.data() ?? <String, dynamic>{},
          toFirestore: (value, _) => value,
        )
        .snapshots()
        .listen((snapshot) {
      if (!_isAuthenticated) {
        return;
      }

      final data = snapshot.data() ?? <String, dynamic>{};
      final liveDeviceId = (data['activeDeviceId'] ?? '').toString().trim();
      final liveNonce = (data['activeSessionNonce'] ?? '').toString().trim();

      final wasKickedOut = liveDeviceId != expectedDeviceId || liveNonce != expectedNonce;
      if (!wasKickedOut) {
        return;
      }

      unawaited(_clearLocalDeviceToken());

      _isAuthenticated = false;
      _currentUser = null;
      _errorMessage = 'Logged out: this account was opened on another device.';
      _activeSessionNonce = null;
      _activeSessionDocPath = null;
      _activeDeviceId = null;
      _sessionGuardSubscription?.cancel();
      _sessionGuardSubscription = null;
      unawaited(_clearPersistedSession());
      notifyListeners();
    });
  }

  Future<void> _clearLocalDeviceToken() async {
    try {
      final user = _currentUser;
      if (user == null) return;
      
      final token = await FirebaseMessaging.instance.getToken();
      if (token == null || token.isEmpty) return;

      // Every non-parent role logs in from the staff collection.
      final collectionName = user.role == 'parent' ? 'parents' : 'staff';
      final collection = _firestore.collection(collectionName);
      
      final direct = await collection.doc(user.id).get();
      if (direct.exists) {
        await direct.reference.update({
          'fcmToken': FieldValue.delete(),
          'fcmTokens': FieldValue.arrayRemove([token]),
        });
      }

      for (final field in const ['id', 'parentId', 'parentID', 'parentIdNumber', 'userId', 'phone']) {
        final result = await collection.where(field, isEqualTo: user.id).limit(10).get();
        for (final doc in result.docs) {
          await doc.reference.update({
            'fcmToken': FieldValue.delete(),
            'fcmTokens': FieldValue.arrayRemove([token]),
          });
        }
      }
      
      await FirebaseMessaging.instance.deleteToken();
      // Also unsubscribe from admin topic — guards against the case where
      // a transport admin logs out and a parent logs in on the same device.
      try {
        await FirebaseMessaging.instance.unsubscribeFromTopic('admin_alerts');
      } catch (_) {}
      print('DEBUG: FCM token successfully cleared on logout.');
    } catch (e) {
      print('DEBUG: Failed to clear local device FCM token: $e');
    }
  }

  Future<void> _releaseSingleDeviceSession() async {
    final docPath = _activeSessionDocPath;
    final expectedNonce = _activeSessionNonce;
    final expectedDeviceId = _activeDeviceId;

    _sessionGuardSubscription?.cancel();
    _sessionGuardSubscription = null;

    if (docPath == null || expectedNonce == null || expectedDeviceId == null) {
      _activeSessionNonce = null;
      _activeSessionDocPath = null;
      _activeDeviceId = null;
      return;
    }

    try {
      final docRef = _firestore.doc(docPath);
      await _firestore.runTransaction((transaction) async {
        final snapshot = await transaction.get(docRef);
        final data = snapshot.data() as Map<String, dynamic>? ?? <String, dynamic>{};
        final liveDeviceId = (data['activeDeviceId'] ?? '').toString().trim();
        final liveNonce = (data['activeSessionNonce'] ?? '').toString().trim();
        if (liveDeviceId == expectedDeviceId && liveNonce == expectedNonce) {
          transaction.set(docRef, <String, dynamic>{
            'activeDeviceId': FieldValue.delete(),
            'activeSessionNonce': FieldValue.delete(),
            'activeSessionRole': FieldValue.delete(),
            'activeSessionUpdatedAt': FieldValue.serverTimestamp(),
          }, SetOptions(merge: true));
        }
      });
    } catch (_) {
      // Best effort: logout should proceed even if cleanup fails.
    }

    _activeSessionNonce = null;
    _activeSessionDocPath = null;
    _activeDeviceId = null;
  }

  Future<String> _getOrCreateDeviceId() async {
    final prefs = await SharedPreferences.getInstance();
    final existing = prefs.getString(_deviceIdPreferenceKey);
    if (existing != null && existing.trim().isNotEmpty) {
      return existing.trim();
    }

    final hardwareId = await _resolveStableHardwareDeviceId();
    if (hardwareId != null && hardwareId.isNotEmpty) {
      await prefs.setString(_deviceIdPreferenceKey, hardwareId);
      return hardwareId;
    }

    final created = _uuid.v4();
    await prefs.setString(_deviceIdPreferenceKey, created);
    return created;
  }

  Future<void> _restoreSession() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final rawUser = prefs.getString(_sessionUserPreferenceKey);
      if (rawUser == null || rawUser.trim().isEmpty) {
        return;
      }

      final decoded = jsonDecode(rawUser);
      if (decoded is! Map<String, dynamic>) {
        await _clearPersistedSession();
        return;
      }

      final restoredUser = AuthUser.fromJson(decoded);
      final docPath = prefs.getString(_sessionDocPathPreferenceKey);
      final nonce = prefs.getString(_sessionNoncePreferenceKey);
      final deviceId = prefs.getString(_sessionDeviceIdPreferenceKey);

      if (docPath != null && docPath.isNotEmpty && nonce != null && nonce.isNotEmpty && deviceId != null && deviceId.isNotEmpty) {
        final stillValid = await _validatePersistedSession(
          docPath: docPath,
          expectedNonce: nonce,
          expectedDeviceId: deviceId,
        );
        if (!stillValid) {
          await _clearPersistedSession();
          return;
        }

        _activeSessionDocPath = docPath;
        _activeSessionNonce = nonce;
        _activeDeviceId = deviceId;
        _startSessionGuard(
          userReference: _firestore.doc(docPath),
          expectedNonce: nonce,
          expectedDeviceId: deviceId,
        );
      }

      _isAuthenticated = true;
      _currentUser = restoredUser;
      _errorMessage = null;
    } catch (_) {
      await _clearPersistedSession();
    } finally {
      _isInitializing = false;
      notifyListeners();
    }
  }

  Future<bool> _validatePersistedSession({
    required String docPath,
    required String expectedNonce,
    required String expectedDeviceId,
  }) async {
    try {
      final snapshot = await _firestore.doc(docPath).get();
      if (!snapshot.exists) {
        return false;
      }

      final data = snapshot.data() as Map<String, dynamic>? ?? <String, dynamic>{};
      final liveDeviceId = (data['activeDeviceId'] ?? '').toString().trim();
      final liveNonce = (data['activeSessionNonce'] ?? '').toString().trim();
      return liveDeviceId == expectedDeviceId && liveNonce == expectedNonce;
    } catch (_) {
      return false;
    }
  }

  /// Staff logged in before photos were saved in the session: read the photo
  /// once and remember it (an empty value means "no photo"), so it costs one
  /// read per staff member, not one per app start.
  Future<void> ensureStaffPhoto() async {
    final u = _currentUser;
    if (u == null || u.role == 'parent' || u.photoUrl != null) return;
    try {
      final doc = await _firestore.collection(_staffCollection).doc(u.id).get();
      final d = doc.data();
      final url = (d?['photo'] ?? d?['photoUrl'] ?? d?['profilePhoto'])?.toString() ?? '';
      if (_currentUser?.id != u.id) return;
      _currentUser = AuthUser.fromJson({...u.toJson(), 'photoUrl': url});
      await _persistSession();
      notifyListeners();
    } catch (_) {}
  }

  Future<void> _persistSession() async {
    final user = _currentUser;
    if (user == null) {
      return;
    }

    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_sessionUserPreferenceKey, jsonEncode(user.toJson()));

    if (_activeSessionDocPath != null && _activeSessionDocPath!.isNotEmpty) {
      await prefs.setString(_sessionDocPathPreferenceKey, _activeSessionDocPath!);
    }
    if (_activeSessionNonce != null && _activeSessionNonce!.isNotEmpty) {
      await prefs.setString(_sessionNoncePreferenceKey, _activeSessionNonce!);
    }
    if (_activeDeviceId != null && _activeDeviceId!.isNotEmpty) {
      await prefs.setString(_sessionDeviceIdPreferenceKey, _activeDeviceId!);
    }
  }

  Future<void> _clearPersistedSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_sessionUserPreferenceKey);
    await prefs.remove(_sessionDocPathPreferenceKey);
    await prefs.remove(_sessionNoncePreferenceKey);
    await prefs.remove(_sessionDeviceIdPreferenceKey);
  }

  Future<String?> _resolveStableHardwareDeviceId() async {
    try {
      if (kIsWeb) {
        return null;
      }

      final deviceInfo = DeviceInfoPlugin();

      switch (defaultTargetPlatform) {
        case TargetPlatform.android:
          final info = await deviceInfo.androidInfo;
          final stable = [
            info.id,
            info.device,
            info.model,
            info.brand,
          ].map((v) => v.trim()).where((v) => v.isNotEmpty).join('|');
          return stable.isEmpty ? null : 'android:$stable';

        case TargetPlatform.iOS:
          final info = await deviceInfo.iosInfo;
          final raw = (info.identifierForVendor ?? '').trim();
          if (raw.isEmpty) {
            return null;
          }
          return 'ios:$raw';

        default:
          return null;
      }
    } catch (_) {
      return null;
    }
  }

  bool _tryLocalDevLogin({
    required String userId,
    required String pin,
    required String role,
  }) {
    final normalizedId = userId.trim();
    if (role == 'parent' && normalizedId == _devParentId && pin == _devParentPin) {
      _isAuthenticated = true;
      _currentUser = AuthUser(
        id: _devParentId,
        name: 'Demo Parent',
        email: 'parent.demo@schoolgate.local',
        role: 'parent',
        lastLogin: DateTime.now(),
      );
      unawaited(_persistSession());
      return true;
    }

    if (role == 'driver' && normalizedId == _devDriverId && pin == _devDriverPin) {
      _isAuthenticated = true;
      _currentUser = AuthUser(
        id: _devDriverId,
        name: 'Demo Driver',
        email: 'driver.demo@schoolgate.local',
        role: 'driver',
        lastLogin: DateTime.now(),
      );
      unawaited(_persistSession());
      return true;
    }

    return false;
  }
}

class _SessionClaimResult {
  final bool allowed;
  final String? errorMessage;

  const _SessionClaimResult({required this.allowed, this.errorMessage});
}
