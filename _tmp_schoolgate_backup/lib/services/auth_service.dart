import 'package:flutter/foundation.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/index.dart';

class AuthService extends ChangeNotifier {
  static const String _parentsCollection = 'parents';
  static const String _driversCollection = 'drivers';
  final FirebaseFirestore _firestore = FirebaseFirestore.instance;

  bool _isAuthenticated = false;
  AuthUser? _currentUser;
  String? _errorMessage;

  bool get isAuthenticated => _isAuthenticated;
  AuthUser? get currentUser => _currentUser;
  String? get errorMessage => _errorMessage;

  Future<bool> loginWithPIN({
    required String userId,
    required String pin,
    required String role, // 'parent' or 'driver'
  }) async {
    try {
      _errorMessage = null;

      final normalizedRole = role.trim().toLowerCase();
      if (normalizedRole != 'parent' && normalizedRole != 'driver') {
        _errorMessage = 'Invalid role selected.';
        notifyListeners();
        return false;
      }

      if (!_isSixDigitPin(pin)) {
        _errorMessage = 'PIN must be exactly 6 digits.';
        notifyListeners();
        return false;
      }

      final userDoc = await _findUserDocument(
        role: normalizedRole,
        userId: userId,
      );

      if (userDoc == null) {
        _errorMessage =
            normalizedRole == 'parent' ? 'Parent not found.' : 'Driver not found.';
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

      final displayName =
          (data['name'] ?? data['fullName'] ?? data['parentName'] ?? data['driverName'] ?? '')
              .toString()
              .trim();
      final emailValue = (data['email'] ?? '').toString().trim();

      _isAuthenticated = true;
      _currentUser = AuthUser(
        id: userDoc.id,
        name: displayName.isEmpty
            ? (normalizedRole == 'parent' ? 'Parent' : 'Driver')
            : displayName,
        email: emailValue.isEmpty ? '$userId@schoolgate.local' : emailValue,
        role: normalizedRole,
        lastLogin: DateTime.now(),
      );

      // Non-blocking best-effort last login update.
      _updateLastLogin(
        role: normalizedRole,
        docId: userDoc.id,
      );

      notifyListeners();
      return true;
    } catch (e) {
      _errorMessage = 'Login failed: $e';
      notifyListeners();
      return false;
    }
  }

  Future<void> logout() async {
    _isAuthenticated = false;
    _currentUser = null;
    _errorMessage = null;
    notifyListeners();
  }

  Future<bool> validatePIN(String pin) async {
    return _isSixDigitPin(pin);
  }

  Future<DocumentSnapshot?> _findUserDocument({
    required String role,
    required String userId,
  }) async {
    final collection = _firestore.collection(
      role == 'parent' ? _parentsCollection : _driversCollection,
    );

    // 1) Fast path: direct doc id lookup.
    final byDocId = await collection.doc(userId).get();
    if (byDocId.exists) {
      return byDocId;
    }

    // 2) Fallback: query common identifier fields.
    final idFields = role == 'parent'
        ? <String>['id', 'parentId', 'parentID', 'userId']
        : <String>['id', 'driverId', 'driverID', 'userId'];

    for (final field in idFields) {
      final snapshot = await collection.where(field, isEqualTo: userId).limit(1).get();
      if (snapshot.docs.isNotEmpty) {
        return snapshot.docs.first;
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
    return _validateDriverPin(data, inputPin);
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

  bool _validateDriverPin(Map<String, dynamic> data, String inputPin) {
    final storedPin = _firstNonEmptyString(data, <String>[
      'pin',
      'driverPin',
      'mpin',
      'driverPIN',
      'password',
    ]);
    if (storedPin == null) {
      return false;
    }
    return storedPin == inputPin;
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
      final collection = _firestore.collection(
        role == 'parent' ? _parentsCollection : _driversCollection,
      );
      await collection.doc(docId).update(<String, dynamic>{
        'lastLogin': FieldValue.serverTimestamp(),
      });
    } catch (_) {
      // Ignore write failures to keep login flow resilient.
    }
  }
}
