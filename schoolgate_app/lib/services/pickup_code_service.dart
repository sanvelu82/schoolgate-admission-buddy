import 'dart:async';
import 'dart:convert';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:intl/intl.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Who may collect a child. Same list as PICKUP_RELATIONS in functions/src/pickupCodeLogic.ts.
const pickupRelations = ['Uncle', 'Aunt', 'Grandparent', 'Mother', 'Father', 'Guardian', 'Sibling', 'Driver', 'Other'];

/// "Asha", "Asha and Ravi", "Asha, Ravi and Divya"
String joinNames(List<String> names) => names.length < 2
    ? (names.isEmpty ? '' : names.first)
    : '${names.sublist(0, names.length - 1).join(', ')} and ${names.last}';

/// A one-time pickup passcode made on this phone. The six digits exist only here and with the
/// person they were sent to: the server keeps just a scrambled form, and only the server can
/// accept a passcode (functions/src/pickupCodes.ts).
class PickupCode {
  final String code;
  final String codeId;
  final String visitorName;
  final String relation;
  final List<String> children;
  final int createdAtMs;
  final int expiresAtMs;

  /// Server clock minus this phone's clock, so a phone with a wrong time still counts right.
  final int clockOffsetMs;

  const PickupCode({
    required this.code,
    required this.codeId,
    required this.visitorName,
    required this.relation,
    required this.children,
    required this.createdAtMs,
    required this.expiresAtMs,
    this.clockOffsetMs = 0,
  });

  Duration leftAt(DateTime now) {
    final ms = expiresAtMs - (now.millisecondsSinceEpoch + clockOffsetMs);
    return Duration(milliseconds: ms < 0 ? 0 : ms);
  }

  String get until => DateFormat('h:mm a').format(DateTime.fromMillisecondsSinceEpoch(expiresAtMs));

  String get spaced => '${code.substring(0, 3)} ${code.substring(3)}';

  String shareText(String schoolName) => 'Pickup passcode for ${joinNames(children)}: $spaced\n\n'
      '$visitorName, please tell this passcode to the office at $schoolName. It works once, until $until today.';

  Map<String, dynamic> toJson() => {
        'code': code,
        'codeId': codeId,
        'visitorName': visitorName,
        'relation': relation,
        'children': children,
        'createdAtMs': createdAtMs,
        'expiresAtMs': expiresAtMs,
        'clockOffsetMs': clockOffsetMs,
      };

  static PickupCode? tryParse(String? raw) {
    if (raw == null) return null;
    try {
      final j = jsonDecode(raw) as Map<String, dynamic>;
      if (!RegExp(r'^\d{6}$').hasMatch(j['code'] as String)) return null;
      return PickupCode(
        code: j['code'] as String,
        codeId: j['codeId'] as String,
        visitorName: j['visitorName'] as String,
        relation: j['relation'] as String,
        children: List<String>.from(j['children'] as List),
        createdAtMs: j['createdAtMs'] as int,
        expiresAtMs: j['expiresAtMs'] as int,
        clockOffsetMs: j['clockOffsetMs'] as int,
      );
    } catch (_) {
      return null;
    }
  }
}

/// The server's answer about the parent's current passcode.
class PickupCodeStatus {
  final String state; // none | active | used | expired | cancelled
  final String codeId;
  final int usedAtMs;
  const PickupCodeStatus(this.state, {this.codeId = '', this.usedAtMs = 0});
}

class PickupCodeService {
  final Future<Map<dynamic, dynamic>> Function(Map<String, dynamic> data) _call;
  PickupCodeService({Future<Map<dynamic, dynamic>> Function(Map<String, dynamic> data)? call}) : _call = call ?? _server;

  static Future<Map<dynamic, dynamic>> _server(Map<String, dynamic> data) async {
    final res = await FirebaseFunctions.instanceFor(region: 'asia-southeast1')
        .httpsCallable('parentPickupCode', options: HttpsCallableOptions(timeout: const Duration(seconds: 20)))
        .call<Map<dynamic, dynamic>>(data);
    return res.data;
  }

  static String _key(String parentId) => 'pickup_code_$parentId';

  Future<PickupCode?> saved(String parentId) async =>
      PickupCode.tryParse((await SharedPreferences.getInstance()).getString(_key(parentId)));

  Future<void> forget(String parentId) async => (await SharedPreferences.getInstance()).remove(_key(parentId));

  Future<PickupCode> create({
    required String parentId,
    required String visitorName,
    required String relation,
    required Map<String, String> children, // id → name
  }) async {
    final r = await _call({'action': 'create', 'visitorName': visitorName, 'relation': relation, 'studentIds': children.keys.toList()});
    final createdAt = (r['createdAtMs'] as num).toInt();
    final code = PickupCode(
      code: r['code'] as String,
      codeId: r['codeId'] as String,
      visitorName: visitorName,
      relation: relation,
      children: children.values.toList(),
      createdAtMs: createdAt,
      expiresAtMs: (r['expiresAtMs'] as num).toInt(),
      clockOffsetMs: createdAt - DateTime.now().millisecondsSinceEpoch,
    );
    await (await SharedPreferences.getInstance()).setString(_key(parentId), jsonEncode(code.toJson()));
    return code;
  }

  Future<PickupCodeStatus> status() => _status('status');

  Future<PickupCodeStatus> cancel() => _status('cancel');

  Future<PickupCodeStatus> _status(String action) async {
    final r = await _call({'action': action});
    return PickupCodeStatus('${r['state'] ?? 'none'}', codeId: '${r['codeId'] ?? ''}', usedAtMs: (r['usedAtMs'] as num?)?.toInt() ?? 0);
  }

  static String describeError(Object error) {
    if (error is FirebaseFunctionsException) {
      const ours = ['permission-denied', 'failed-precondition', 'invalid-argument', 'resource-exhausted', 'unauthenticated'];
      if (ours.contains(error.code) && (error.message ?? '').isNotEmpty) return error.message!;
      if (error.code == 'not-found') return 'Pickup passcodes are not available yet. Please try again later.';
    }
    return 'Could not reach the school. Check your internet and try again. Your Parent ID above works without internet.';
  }
}
