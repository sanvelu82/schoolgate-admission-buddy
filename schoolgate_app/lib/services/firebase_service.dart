import 'dart:math' as math;
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_database/firebase_database.dart';
import '../firebase_options.dart';
import 'local_storage_service.dart';

class _LastBusPosition {
  final double latitude;
  final double longitude;

  const _LastBusPosition({required this.latitude, required this.longitude});
}

class FirebaseService {
  static final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  static final FirebaseDatabase _realtimeDb = FirebaseDatabase.instanceFor(
    app: Firebase.app(),
    databaseURL: DefaultFirebaseOptions.currentPlatform.databaseURL,
  );

  // Firestore collections
  static const String routesCollection = 'routes';
  static const String stopsCollection = 'busStops';
  static const String busesCollection = 'buses';
  static const String assignmentsCollection = 'busStopAssignments';
  static const String parentsCollection = 'parents';
  static const String driversCollection = 'drivers';
  static const String staffCollection = 'staff';
  static const String studentsCollection = 'students';

  // Realtime Database paths
  static const String busLocationsPath = 'busLocations';
  static final Map<String, _LastBusPosition> _lastBusPositions = <String, _LastBusPosition>{};
  static final Map<String, double> _lastResolvedHeading = <String, double>{};

  // Firestore collection getters
  CollectionReference get routes => _firestore.collection(routesCollection);
  CollectionReference get stops => _firestore.collection(stopsCollection);
  CollectionReference get buses => _firestore.collection(busesCollection);
  CollectionReference get assignments => _firestore.collection(assignmentsCollection);
  CollectionReference get parents => _firestore.collection(parentsCollection);
  CollectionReference get drivers => _firestore.collection(driversCollection);
  CollectionReference get staff => _firestore.collection(staffCollection);
  CollectionReference get students => _firestore.collection(studentsCollection);

  // Realtime Database getter
  DatabaseReference get busLocations => _realtimeDb.ref(busLocationsPath);

  // Local Storage Service
  late final LocalStorageService _localStorage = LocalStorageService();
  
  // Initialize local storage and sync listeners
  Future<void> initializeLocalStorage() async {
    print('FirebaseService: Initializing local storage and sync listeners');
    await _startRouteSyncListener();
    await _startStopSyncListener();
    await _startBusSyncListener();
    await _startAssignmentSyncListener();
  }

  // ========== LOCAL SYNC LISTENERS ==========
  
  /// Listen to routes collection and update local cache on changes
  Future<void> _startRouteSyncListener() async {
    routes.snapshots().listen((snapshot) {
      for (final docChange in snapshot.docChanges) {
        final doc = docChange.doc;
        final routeId = doc.id;
        final routeData = doc.data() as Map<String, dynamic>;
        final encodedPolyline = routeData['encodedPolyline']?.toString() ?? '';
        final stopIds = (routeData['stopIds'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? [];
        final signature = _routeSignature(routeData);

        try {
          _localStorage.cacheRoute(
            routeId: routeId,
            encodedPolyline: encodedPolyline,
            stopIds: stopIds,
            routeData: routeData,
            signature: signature,
          );
          print('LocalSync: Cached route $routeId');
        } catch (e) {
          print('LocalSync: Failed route cache write for $routeId: $e');
        }
      }
    }, onError: (e) {
      print('LocalSync: Error syncing routes: $e');
    });
  }

  /// Listen to stops collection and update local cache
  Future<void> _startBusSyncListener() async {
    buses.snapshots().listen((snapshot) {
      for (final docChange in snapshot.docChanges) {
        final doc = docChange.doc;
        final busId = doc.id;
        final busData = doc.data() as Map<String, dynamic>;
        final busNumber = busData['busNumber']?.toString() ?? '';

        try {
          _localStorage.cacheBus(
            busId: busId,
            busNumber: busNumber,
            busData: busData,
          );
          print('LocalSync: Cached bus $busId');
        } catch (e) {
          print('LocalSync: Failed bus cache write for $busId: $e');
        }
      }
    }, onError: (e) {
      print('LocalSync: Error syncing buses: $e');
    });
  }

  Future<void> _startStopSyncListener() async {
    stops.snapshots().listen((snapshot) {
      for (final docChange in snapshot.docChanges) {
        final doc = docChange.doc;
        final stopId = doc.id;
        final stopData = doc.data() as Map<String, dynamic>?;
        if (stopData == null) {
          continue;
        }

        final routeId = stopData['routeId']?.toString() ?? '';
        final name = stopData['name']?.toString() ?? stopData['stopName']?.toString() ?? 'Stop';
        final lat = _toDouble(stopData['lat'] ?? stopData['latitude']);
        final lng = _toDouble(stopData['lng'] ?? stopData['longitude'] ?? stopData['lon']);
        final sequenceOrder = (stopData['sequenceOrder'] as num?)?.toInt() ?? 0;

        if (lat == null || lng == null) {
          continue;
        }

        try {
          _localStorage.cacheStop(
            stopId: stopId,
            routeId: routeId,
            name: name,
            latitude: lat,
            longitude: lng,
            sequenceOrder: sequenceOrder,
            stopData: stopData,
          );
        } catch (e) {
          print('LocalSync: Failed stop cache write for $stopId: $e');
        }
      }
    }, onError: (e) {
      print('LocalSync: Error syncing stops: $e');
    });
  }

  /// Listen to assignments collection and update local cache
  Future<void> _startAssignmentSyncListener() async {
    assignments.snapshots().listen((snapshot) {
      for (final docChange in snapshot.docChanges) {
        final doc = docChange.doc;
        final assignmentId = doc.id;
        final assignmentData = doc.data() as Map<String, dynamic>;
        final busId = assignmentData['busId']?.toString() ?? '';
        final studentId = assignmentData['studentId']?.toString() ?? '';
        final studentName = assignmentData['studentName']?.toString() ?? '';

        try {
          _localStorage.cacheAssignment(
            assignmentId: assignmentId,
            busId: busId,
            studentId: studentId,
            studentName: studentName,
            assignmentData: assignmentData,
          );
          print('LocalSync: Cached assignment $assignmentId');
        } catch (e) {
          print('LocalSync: Failed assignment cache write for $assignmentId: $e');
        }
      }
    }, onError: (e) {
      print('LocalSync: Error syncing assignments: $e');
    });
  }

  String _routeSignature(Map<String, dynamic>? data) {
    if (data == null) return '';
    final polyline = data['encodedPolyline']?.toString() ?? '';
    final stopIds = data['stopIds']?.toString() ?? '';
    return '$polyline|$stopIds'.hashCode.toString();
  }

  // ========== PARENT APP QUERIES ==========

  Future<void> sendAdminWrongBusAlert({
    required String studentName,
    required String gradeSection,
    required String assignedBus,
    required String currentBus,
  }) async {
    try {
      await _firestore.collection('adminAlerts').add({
        'type': 'wrong_bus_boarding',
        'title': 'Wrong Bus Boarding Alert',
        'message': '$studentName $gradeSection from $assignedBus trying to board in different bus $currentBus',
        'studentName': studentName,
        'gradeSection': gradeSection,
        'assignedBus': assignedBus,
        'currentBus': currentBus,
        'timestamp': FieldValue.serverTimestamp(),
        'isRead': false,
      });
    } catch (e) {
      print('Failed to send admin alert: $e');
    }
  }

  /// Get a student by ID
  Future<DocumentSnapshot> getStudent(String studentId) {
    return students.doc(studentId).get();
  }

  /// Get parent's students
  Future<QuerySnapshot> getParentStudents(String parentId) {
    return students.where('parentId', isEqualTo: parentId).get();
  }

  /// Get students for a teacher based on assigned classes and sections
  Future<List<DocumentSnapshot>> getTeacherStudents(List<String> classes, List<String> sections) async {
    if (classes.isEmpty) return [];
    
    // Firestore limits 'whereIn' to 10 items.
    List<DocumentSnapshot> allStudents = [];
    
    // Chunk classes to avoid 10-item limit just in case
    for (var i = 0; i < classes.length; i += 10) {
      final chunk = classes.sublist(i, i + 10 > classes.length ? classes.length : i + 10);
      final querySnapshot = await students.where('classApplyingFor', whereIn: chunk).get();
      allStudents.addAll(querySnapshot.docs);
    }
    
    // If sections are specified, filter them in Dart
    if (sections.isNotEmpty) {
      final normalizedSections = sections.map((s) => s.trim().toLowerCase()).toList();
      allStudents = allStudents.where((doc) {
        final data = doc.data() as Map<String, dynamic>?;
        if (data == null) return false;
        final section = (data['section'] as String?)?.trim().toLowerCase();
        return section != null && normalizedSections.contains(section);
      }).toList();
    }
    
    return allStudents;
  }

  /// Get a specific route
  Future<DocumentSnapshot> getRoute(String routeId) {
    return routes.doc(routeId).get();
  }

  /// Get stops for a route
  Future<QuerySnapshot> getRouteStops(String routeId) {
    return stops
        .where('routeId', isEqualTo: routeId)
        .orderBy('sequenceOrder')
        .get();
  }

  /// Get assignments for a student
  Future<QuerySnapshot> getStudentAssignments(String studentId) {
    return assignments
        .where('studentId', isEqualTo: studentId)
        .orderBy('dueDate', descending: false)
        .get();
  }

  /// Stream real-time bus location
  Stream<DataSnapshot> streamBusLocation(String busId) {
    return busLocations.child(busId).onValue.map((event) => event.snapshot);
  }

  Future<Map<String, dynamic>?> getStopCachedFirst(String stopId) async {
    final normalizedStopId = stopId.trim();
    if (normalizedStopId.isEmpty) {
      return null;
    }

    final cachedStop = await _localStorage.getStop(normalizedStopId);
    if (cachedStop != null) {
      return cachedStop;
    }

    final doc = await stops.doc(normalizedStopId).get();
    if (!doc.exists) {
      return null;
    }

    final stopData = doc.data() as Map<String, dynamic>?;
    if (stopData == null) {
      return null;
    }

    final routeId = stopData['routeId']?.toString() ?? '';
    final name = stopData['name']?.toString() ?? stopData['stopName']?.toString() ?? 'Stop';
    final lat = _toDouble(stopData['lat'] ?? stopData['latitude']);
    final lng = _toDouble(stopData['lng'] ?? stopData['longitude'] ?? stopData['lon']);
    final sequenceOrder = (stopData['sequenceOrder'] as num?)?.toInt() ?? 0;
    if (lat != null && lng != null) {
      await _localStorage.cacheStop(
        stopId: doc.id,
        routeId: routeId,
        name: name,
        latitude: lat,
        longitude: lng,
        sequenceOrder: sequenceOrder,
        stopData: stopData,
      );
    }

    return stopData;
  }

  Future<Map<String, dynamic>?> getRouteDataCachedFirst(String routeId) async {
    final normalizedRouteId = routeId.trim();
    if (normalizedRouteId.isEmpty) {
      return null;
    }

    try {
      final cachedRoute = await _localStorage.getRoute(normalizedRouteId);
      final cachedRouteData = cachedRoute?['routeData'];
      if (cachedRouteData is Map<String, dynamic>) {
        return cachedRouteData;
      }
    } catch (e) {
      print('Cache route read failed for route=$normalizedRouteId: $e');
    }

    final routeDoc = await routes.doc(normalizedRouteId).get();
    if (!routeDoc.exists) {
      return null;
    }

    final routeData = routeDoc.data() as Map<String, dynamic>?;
    if (routeData == null) {
      return null;
    }

    try {
      await _localStorage.cacheRoute(
        routeId: routeDoc.id,
        encodedPolyline: routeData['encodedPolyline']?.toString() ?? '',
        stopIds: (routeData['stopIds'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? const <String>[],
        routeData: routeData,
        signature: _routeSignature(routeData),
      );
    } catch (e) {
      print('Cache route write failed for route=${routeDoc.id}: $e');
    }

    return routeData;
  }

  Future<String?> resolveRouteIdForBusCachedFirst(String busId) async {
    final normalizedBusId = busId.trim();
    if (normalizedBusId.isEmpty) {
      return null;
    }

    final candidateBusIds = <String>{normalizedBusId};

    final busDocById = await buses.doc(normalizedBusId).get();
    if (busDocById.exists) {
      candidateBusIds.add(busDocById.id);
      final busData = busDocById.data() as Map<String, dynamic>?;
      final busNumber = busData?['busNumber']?.toString();
      final busDataBusId = busData?['busId']?.toString();
      if (busNumber != null && busNumber.isNotEmpty) {
        candidateBusIds.add(busNumber);
      }
      if (busDataBusId != null && busDataBusId.isNotEmpty) {
        candidateBusIds.add(busDataBusId);
      }
    } else {
      for (final field in const ['id', 'busId', 'busID', 'busNumber', 'registrationNumber', 'vehicleNumber']) {
        final lookup = await buses.where(field, isEqualTo: normalizedBusId).limit(1).get();
        if (lookup.docs.isNotEmpty) {
          final doc = lookup.docs.first;
          candidateBusIds.add(doc.id);
          final data = doc.data() as Map<String, dynamic>?;
          final busNumber = data?['busNumber']?.toString();
          final dataBusId = data?['busId']?.toString();
          if (busNumber != null && busNumber.isNotEmpty) {
            candidateBusIds.add(busNumber);
          }
          if (dataBusId != null && dataBusId.isNotEmpty) {
            candidateBusIds.add(dataBusId);
          }
          break;
        }
      }
    }

    try {
      for (final candidate in candidateBusIds) {
        final cachedBus = await _localStorage.getBus(candidate);
        final cachedRouteId = cachedBus?['routeId']?.toString();
        if (cachedRouteId != null && cachedRouteId.isNotEmpty) {
          return cachedRouteId;
        }
      }

      for (final candidate in candidateBusIds) {
        final routeIdByRouteCache = await _localStorage.getRouteIdByBusId(candidate);
        if (routeIdByRouteCache != null && routeIdByRouteCache.isNotEmpty) {
          return routeIdByRouteCache;
        }
      }
    } catch (e) {
      print('Cache route resolve failed for bus=$normalizedBusId, fallback to Firebase: $e');
    }

    for (final candidate in candidateBusIds) {
      final byBusId = await routes.where('busId', isEqualTo: candidate).limit(1).get();
      if (byBusId.docs.isNotEmpty) {
        final routeDoc = byBusId.docs.first;
        final routeData = routeDoc.data() as Map<String, dynamic>;
        try {
          await _localStorage.cacheRoute(
            routeId: routeDoc.id,
            encodedPolyline: routeData['encodedPolyline']?.toString() ?? '',
            stopIds: (routeData['stopIds'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? const <String>[],
            routeData: routeData,
            signature: _routeSignature(routeData),
          );
        } catch (_) {}
        return routeDoc.id;
      }

      final byBusNumber = await routes.where('busNumber', isEqualTo: candidate).limit(1).get();
      if (byBusNumber.docs.isNotEmpty) {
        final routeDoc = byBusNumber.docs.first;
        final routeData = routeDoc.data() as Map<String, dynamic>;
        try {
          await _localStorage.cacheRoute(
            routeId: routeDoc.id,
            encodedPolyline: routeData['encodedPolyline']?.toString() ?? '',
            stopIds: (routeData['stopIds'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? const <String>[],
            routeData: routeData,
            signature: _routeSignature(routeData),
          );
        } catch (_) {}
        return routeDoc.id;
      }
    }

    return null;
  }

  Future<List<String>> resolveRouteIdsForBusCachedFirst(String busId) async {
    final normalizedBusId = busId.trim();
    if (normalizedBusId.isEmpty) {
      return <String>[];
    }

    final candidateBusIds = <String>{normalizedBusId};

    final busDocById = await buses.doc(normalizedBusId).get();
    if (busDocById.exists) {
      candidateBusIds.add(busDocById.id);
      final busData = busDocById.data() as Map<String, dynamic>?;
      final busNumber = busData?['busNumber']?.toString();
      final busDataBusId = busData?['busId']?.toString();
      if (busNumber != null && busNumber.isNotEmpty) {
        candidateBusIds.add(busNumber);
      }
      if (busDataBusId != null && busDataBusId.isNotEmpty) {
        candidateBusIds.add(busDataBusId);
      }
    } else {
      for (final field in const ['id', 'busId', 'busID', 'busNumber', 'registrationNumber', 'vehicleNumber']) {
        final lookup = await buses.where(field, isEqualTo: normalizedBusId).limit(1).get();
        if (lookup.docs.isNotEmpty) {
          final doc = lookup.docs.first;
          candidateBusIds.add(doc.id);
          final data = doc.data() as Map<String, dynamic>?;
          final busNumber = data?['busNumber']?.toString();
          final dataBusId = data?['busId']?.toString();
          if (busNumber != null && busNumber.isNotEmpty) {
            candidateBusIds.add(busNumber);
          }
          if (dataBusId != null && dataBusId.isNotEmpty) {
            candidateBusIds.add(dataBusId);
          }
          break;
        }
      }
    }

    final resultIds = <String>{};

    for (final candidate in candidateBusIds) {
      final byBusId = await routes.where('busId', isEqualTo: candidate).get();
      for (final routeDoc in byBusId.docs) {
        final routeData = routeDoc.data() as Map<String, dynamic>;
        
        final status = routeData['status']?.toString().toLowerCase();
        final isActive = routeData['isActive'];
        if (status != null && status != 'active') continue;
        if (isActive != null && isActive == false) continue;

        try {
          await _localStorage.cacheRoute(
            routeId: routeDoc.id,
            encodedPolyline: routeData['encodedPolyline']?.toString() ?? '',
            stopIds: (routeData['stopIds'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? const <String>[],
            routeData: routeData,
            signature: _routeSignature(routeData),
          );
        } catch (_) {}
        resultIds.add(routeDoc.id);
      }

      final byBusNumber = await routes.where('busNumber', isEqualTo: candidate).get();
      for (final routeDoc in byBusNumber.docs) {
        final routeData = routeDoc.data() as Map<String, dynamic>;

        final status = routeData['status']?.toString().toLowerCase();
        final isActive = routeData['isActive'];
        if (status != null && status != 'active') continue;
        if (isActive != null && isActive == false) continue;

        try {
          await _localStorage.cacheRoute(
            routeId: routeDoc.id,
            encodedPolyline: routeData['encodedPolyline']?.toString() ?? '',
            stopIds: (routeData['stopIds'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? const <String>[],
            routeData: routeData,
            signature: _routeSignature(routeData),
          );
        } catch (_) {}
        resultIds.add(routeDoc.id);
      }
    }

    if (resultIds.isEmpty) {
      try {
        for (final candidate in candidateBusIds) {
          final cachedBus = await _localStorage.getBus(candidate);
          final cachedRouteId = cachedBus?['routeId']?.toString();
          if (cachedRouteId != null && cachedRouteId.isNotEmpty) {
            resultIds.add(cachedRouteId);
          }
        }

        for (final candidate in candidateBusIds) {
          final routeIdByRouteCache = await _localStorage.getRouteIdByBusId(candidate);
          if (routeIdByRouteCache != null && routeIdByRouteCache.isNotEmpty) {
            resultIds.add(routeIdByRouteCache);
          }
        }
      } catch (e) {
        print('Cache route resolve failed for bus=$normalizedBusId: $e');
      }
    }

    return resultIds.toList();
  }

  /// Resolve any bus identifier (doc id, busId field, bus number) to the
  /// canonical bus document id used as the realtime location key.
  Future<String?> normalizeBusRealtimeKey(String busIdentifier) async {
    final normalized = busIdentifier.trim();
    if (normalized.isEmpty || _isInvalidBusKey(normalized)) {
      return null;
    }

    print('DEBUG normalizeBusRealtimeKey: Starting with normalized=$normalized');

    // First, try to find it directly in the Realtime Database
    // This is the most direct approach for live tracking
    try {
      final realtimeEntry = await busLocations.child(normalized).get();
      if (realtimeEntry.exists) {
        print('DEBUG normalizeBusRealtimeKey: Found in Realtime DB with key=$normalized');
        return normalized;
      }
    } catch (e) {
      print('DEBUG normalizeBusRealtimeKey: Error checking Realtime DB: $e');
    }

    // Then try Firestore by document ID
    final byDocId = await _firestore.collection(busesCollection).doc(normalized).get();
    if (byDocId.exists) {
      print('DEBUG normalizeBusRealtimeKey: Found Firestore doc with id=$normalized');
      return byDocId.id;
    }

    // Search by various fields in Firestore
    for (final field in const [
      'id',
      'busId',
      'busID',
      'busNumber',
      'registrationNumber',
      'vehicleNumber',
      'number',
    ]) {
      final result = await _firestore
          .collection(busesCollection)
          .where(field, isEqualTo: normalized)
          .limit(1)
          .get();
      if (result.docs.isNotEmpty) {
        final docId = result.docs.first.id;
        print('DEBUG normalizeBusRealtimeKey: Found Firestore doc with field=$field, docId=$docId');
        return docId;
      }
    }

    print('DEBUG normalizeBusRealtimeKey: No match found for $normalized');
    return null;
  }

  /// Resolve the best realtime key for reading /busLocations/{key}.
  /// Prefers a key that currently exists in RTDB; falls back to canonical doc id.
  Future<String?> resolveLiveBusStreamKey(String busIdentifier) async {
    final raw = busIdentifier.trim();
    if (raw.isEmpty || _isInvalidBusKey(raw)) {
      return null;
    }

    final canonical = await _resolveCanonicalBusIdSafe(raw);
    final candidates = <String>{};

    void addCandidate(String? value) {
      if (value == null) {
        return;
      }
      // BUG FIX: Always lowercase so 'TN29DW7992' and 'tn29dw7992' collapse
      // to one RTDB key. Duplicate uppercase+lowercase RTDB entries for the
      // same bus caused two siblings to resolve to different stream keys,
      // making them appear on different tracking positions on the map.
      final v = value.trim().toLowerCase();
      if (v.isEmpty || _isInvalidBusKey(v)) {
        return;
      }
      candidates.add(v);
    }

    addCandidate(raw);
    addCandidate(canonical);

    if (canonical != null) {
      final busDoc = await buses.doc(canonical).get();
      if (busDoc.exists) {
        final data = busDoc.data() as Map<String, dynamic>? ?? <String, dynamic>{};
        addCandidate(data['busId']?.toString());
        addCandidate(data['busID']?.toString());
        addCandidate(data['busNumber']?.toString());
        addCandidate(data['registrationNumber']?.toString());
        addCandidate(data['vehicleNumber']?.toString());
        addCandidate(data['number']?.toString());
      }
    }

    for (final key in candidates) {
      try {
        final snap = await busLocations.child(key).get();
        if (snap.exists) {
          return key;
        }
      } catch (_) {
        // Ignore probe failures and continue.
      }
    }

    // Fallback: scan existing RTDB keys and match loosely (spaces/dashes/case differences).
    try {
      final rootSnap = await busLocations.get();
      final value = rootSnap.value;
      if (value is Map) {
        final looseCandidates = candidates
            .map(_normalizeLooseBusKey)
            .where((v) => v.isNotEmpty)
            .toSet();

        for (final entry in value.entries) {
          final key = entry.key.toString();
          final looseKey = _normalizeLooseBusKey(key);
          if (looseCandidates.contains(looseKey)) {
            // Always return lowercase for consistency
            return key.toLowerCase();
          }

          final payload = entry.value;
          if (payload is Map) {
            final payloadBusId = payload['busId']?.toString();
            final loosePayloadBusId = _normalizeLooseBusKey(payloadBusId);
            if (looseCandidates.contains(loosePayloadBusId)) {
              return key.toLowerCase();
            }
          }
        }
      }
    } catch (_) {
      // Ignore fallback scan failures and continue with canonical/raw fallback.
    }

    return (canonical ?? raw).toLowerCase();
  }

  /// Stream student's route with local cache + Firebase sync
  /// Emits immediately from cache, then listens to Firebase for updates
  Stream<DocumentSnapshot> streamStudentRoute(String routeId) {
    // Always stream from Firebase (which handles sync automatically)
    // The Firebase listeners (_startRouteSyncListener, etc.) keep local cache updated
    return routes.doc(routeId).snapshots();
  }

  // ========== DRIVER APP QUERIES ==========

  /// Get driver's assigned bus
  Future<QuerySnapshot> getDriverBus(String driverId) {
    return buses.where('driverId', isEqualTo: driverId).get();
  }

  /// Get today's student assignments for a bus
  Future<QuerySnapshot> getBusAssignments(String busId) {
    return assignments.where('busId', isEqualTo: busId).get();
  }

  /// Get bus assignments using local cache + Firebase sync
  /// Returns cached data immediately unless forceRefresh is true, keeps in sync via background listeners
  Future<List<Map<String, dynamic>>> getBusAssignmentsWithCache(String busId, {bool forceRefresh = false}) async {
    // First try local cache if not forcing refresh
    if (!forceRefresh) {
      final cached = await _localStorage.getAssignmentsForBus(busId);
      if (cached.isNotEmpty) {
        print('Cache hit for assignments of bus=$busId (${cached.length} assignments)');
        return cached;
      }
    }

    // Fallback to Firebase
    print('Fetching assignments from Firebase for bus=$busId (forceRefresh=$forceRefresh)');
    final query = await assignments.where('busId', isEqualTo: busId).get();
    final assignmentsList = <Map<String, dynamic>>[];

    for (final doc in query.docs) {
      final data = doc.data() as Map<String, dynamic>;
      final studentId = data['studentId']?.toString() ?? '';
      final studentName = data['studentName']?.toString() ?? '';

      // Cache each assignment
      await _localStorage.cacheAssignment(
        assignmentId: doc.id,
        busId: busId,
        studentId: studentId,
        studentName: studentName,
        assignmentData: data,
      );

      assignmentsList.add(data);
    }

    return assignmentsList;
  }

  /// Update bus location in Realtime Database
  Future<void> updateBusLocation({
    required String busId,
    required double latitude,
    required double longitude,
    double? heading,
    double? speed,
  }) async {
    final sanitizedBusId = busId.trim();
    if (_isInvalidBusKey(sanitizedBusId)) {
      throw ArgumentError('Invalid busId for realtime update: $busId');
    }

    final resolvedHeading = _resolveRealtimeHeading(
      busId: sanitizedBusId,
      latitude: latitude,
      longitude: longitude,
      reportedHeading: heading,
    );

    final payload = {
      'busId': sanitizedBusId,
      'latitude': latitude,
      'longitude': longitude,
      'heading': resolvedHeading,
      'speed': speed,
      'timestamp': DateTime.now().toIso8601String(),
    };

    // Write under canonical key and known aliases to avoid key mismatch between
    // producer/consumer (doc id vs bus number style keys).
    final aliasKeys = <String>{sanitizedBusId};
    try {
      final busDoc = await buses.doc(sanitizedBusId).get();
      if (busDoc.exists) {
        final data = busDoc.data() as Map<String, dynamic>? ?? <String, dynamic>{};
        for (final field in const [
          'busId',
          'busID',
          'busNumber',
          'registrationNumber',
          'vehicleNumber',
          'number',
        ]) {
          final value = data[field]?.toString();
          if (value == null) {
            continue;
          }
          final normalized = value.trim();
          if (!_isInvalidBusKey(normalized)) {
            aliasKeys.add(normalized);
          }
        }
      }
    } catch (_) {
      // If alias resolution fails, canonical write still proceeds.
    }

    final updates = <String, dynamic>{};
    for (final key in aliasKeys) {
      updates[key] = payload;
    }
    await busLocations.update(updates);
  }

  double _resolveRealtimeHeading({
    required String busId,
    required double latitude,
    required double longitude,
    required double? reportedHeading,
  }) {
    final previous = _lastBusPositions[busId];

    if (previous != null) {
      final distanceKm = _distanceKm(previous.latitude, previous.longitude, latitude, longitude);
      if (distanceKm >= 0.005) {
        final derived = _bearingDegrees(previous.latitude, previous.longitude, latitude, longitude);
        _lastBusPositions[busId] = _LastBusPosition(latitude: latitude, longitude: longitude);
        _lastResolvedHeading[busId] = derived;
        return derived;
      }
    }

    _lastBusPositions[busId] = _LastBusPosition(latitude: latitude, longitude: longitude);
    return _lastResolvedHeading[busId] ?? 0.0;
  }

  double _bearingDegrees(double lat1, double lon1, double lat2, double lon2) {
    final lat1Rad = _degToRad(lat1);
    final lat2Rad = _degToRad(lat2);
    final dLon = _degToRad(lon2 - lon1);

    final y = math.sin(dLon) * math.cos(lat2Rad);
    final x = math.cos(lat1Rad) * math.sin(lat2Rad) -
        math.sin(lat1Rad) * math.cos(lat2Rad) * math.cos(dLon);
    final bearing = math.atan2(y, x) * (180 / math.pi);
    return (bearing + 360) % 360;
  }

  double _distanceKm(double lat1, double lon1, double lat2, double lon2) {
    const earthRadiusKm = 6371.0;
    final dLat = _degToRad(lat2 - lat1);
    final dLon = _degToRad(lon2 - lon1);
    final a = (math.sin(dLat / 2) * math.sin(dLat / 2)) +
        math.cos(_degToRad(lat1)) * math.cos(_degToRad(lat2)) *
            (math.sin(dLon / 2) * math.sin(dLon / 2));
    final c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a));
    return earthRadiusKm * c;
  }

  double _degToRad(double degree) => degree * (math.pi / 180.0);

  /// Update student assignment status
  Future<void> updateAssignmentStatus({
    required String assignmentId,
    required String status,
  }) async {
    await assignments.doc(assignmentId).update({'status': status});
  }

  /// Get ALL students from Firestore
  Future<List<Map<String, dynamic>>> getAllStudents({bool forceServer = false}) async {
    QuerySnapshot snapshot;
    try {
      snapshot = await _firestore.collection(studentsCollection).get(
        forceServer ? const GetOptions(source: Source.server) : const GetOptions(source: Source.serverAndCache),
      );
    } catch (_) {
      snapshot = await _firestore.collection(studentsCollection).get();
    }
    return snapshot.docs.map((doc) {
      final data = (doc.data() as Map<String, dynamic>?) ?? {};
      data['docId'] = doc.id;
      return data;
    }).toList();
  }

  /// Get mapping of all drivers/staff (ID and Phone -> Name) for Admin lookups
  Future<Map<String, String>> getAllDriverNames() async {
    final map = <String, String>{};
    
    // Check drivers, staff, and users collections
    for (String coll in [driversCollection, staffCollection, 'users']) {
      final snapshot = await _firestore.collection(coll).get();
      for (var doc in snapshot.docs) {
        final data = doc.data();
        final name = data['name']?.toString() 
            ?? data['driverName']?.toString() 
            ?? data['staffName']?.toString() 
            ?? data['fullName']?.toString() 
            ?? data['displayName']?.toString()
            ?? data['userName']?.toString()
            ?? '';
        
        if (name.isNotEmpty) {
          final role = data['role']?.toString().toLowerCase() ?? '';
          final isDriver = role == 'driver' || coll == driversCollection;

          // Map by document ID
          map[doc.id] = name;
          
          // Map by phone number (strip non-digits for matching)
          final phoneRaw = data['phone']?.toString() ?? data['mobile']?.toString() ?? data['mobileNumber']?.toString() ?? data['phoneNumber']?.toString() ?? '';
          final phoneClean = phoneRaw.replaceAll(RegExp(r'\D'), '');
          if (phoneClean.isNotEmpty) {
            map[phoneClean] = name;
          }
          // Also keep original just in case
          if (phoneRaw.isNotEmpty) {
            map[phoneRaw] = name;
          }
          
          // Map by assigned bus ID (from the web portal logic)
          final assignedBusId = data['assignedBusId']?.toString() ?? '';
          // CRITICAL: Only map the bus ID if this person is actually a driver!
          // Teachers riding the bus also have assignedBusId, but we don't want to show them as the driver.
          if (assignedBusId.isNotEmpty && isDriver) {
            map['bus_$assignedBusId'] = name;
          }
        }
      }
    }
    return map;
  }

  /// Get students assigned to a specific bus with alias resolution and stop matching
  Future<List<Map<String, dynamic>>> getStudentsForBus(String busId, {bool forceServer = false}) async {
    final sanitizedBus = busId.trim().toLowerCase();
    if (sanitizedBus.isEmpty) return [];

    // 1. Resolve all aliases and identifiers for this bus
    final Set<String> busAliases = <String>{sanitizedBus};
    final normalizedInput = sanitizedBus.replaceAll(RegExp(r'[^a-z0-9]'), '');
    if (normalizedInput.isNotEmpty) {
      busAliases.add(normalizedInput);
    }

    const Map<String, List<String>> knownAliases = {
      'tn70r0617': ['tn70r0612', 'tn70r0617'],
      'tn70r0612': ['tn70r0612', 'tn70r0617'],
      'tn29as5047': ['tn29as5046', 'tn29as5047'],
      'tn29as5046': ['tn29as5046', 'tn29as5047'],
      'tn42f4277': ['tn42f4377', 'tn42f4277'],
      'tn42f4377': ['tn42f4377', 'tn42f4277'],
      'tn29dw7992': ['tn29dw7992'],
      'tn29bw3180': ['tn29bw3180'],
    };

    for (final aliasKey in List<String>.from(busAliases)) {
      if (knownAliases.containsKey(aliasKey)) {
        busAliases.addAll(knownAliases[aliasKey]!);
      }
    }

    // Look up bus metadata in Firestore to get vehicle plate / busNumber
    try {
      final busDoc = await buses.doc(sanitizedBus).get();
      if (busDoc.exists) {
        final bData = (busDoc.data() as Map<String, dynamic>?) ?? {};
        for (final k in ['busNumber', 'registrationNumber', 'vehicleNumber', 'number']) {
          final val = bData[k]?.toString().trim().toLowerCase();
          if (val != null && val.isNotEmpty) {
            busAliases.add(val);
            final clean = val.replaceAll(RegExp(r'[^a-z0-9]'), '');
            if (clean.isNotEmpty) busAliases.add(clean);
          }
        }
      }
    } catch (_) {}

    // Also look up by busNumber if sanitizedBus was a plate number
    try {
      final busByNum = await buses.where('busNumber', isEqualTo: busId.trim()).limit(1).get();
      if (busByNum.docs.isNotEmpty) {
        final bDoc = busByNum.docs.first;
        busAliases.add(bDoc.id.toLowerCase());
        final clean = bDoc.id.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
        if (clean.isNotEmpty) busAliases.add(clean);
      }
    } catch (_) {}

    // Expand known aliases again
    for (final aliasKey in List<String>.from(busAliases)) {
      if (knownAliases.containsKey(aliasKey)) {
        busAliases.addAll(knownAliases[aliasKey]!);
      }
    }
    busAliases.remove('');

    // 2. Collect stop IDs assigned to this bus
    final Set<String> busStopIds = <String>{};
    final Set<String> assignedStudentIds = <String>{};

    try {
      final assignSnap = await assignments.get();
      for (final doc in assignSnap.docs) {
        final aData = (doc.data() as Map<String, dynamic>?) ?? {};
        final aBusId = (aData['busId']?.toString() ?? '').toLowerCase().trim();
        final aBusNum = (aData['busNumber']?.toString() ?? '').toLowerCase().trim();
        final aNormId = aBusId.replaceAll(RegExp(r'[^a-z0-9]'), '');
        final aNormNum = aBusNum.replaceAll(RegExp(r'[^a-z0-9]'), '');

        bool isBusMatch = busAliases.contains(aBusId) ||
            busAliases.contains(aBusNum) ||
            (aNormId.isNotEmpty && busAliases.contains(aNormId)) ||
            (aNormNum.isNotEmpty && busAliases.contains(aNormNum));

        if (isBusMatch) {
          final stopId = aData['stopId']?.toString().trim();
          if (stopId != null && stopId.isNotEmpty) {
            busStopIds.add(stopId.toLowerCase());
          }
          final sid = aData['studentId']?.toString().trim();
          if (sid != null && sid.isNotEmpty) {
            assignedStudentIds.add(sid);
          }
        }
      }
    } catch (e) {
      print('Error querying bus stop assignments: $e');
    }

    // 3. Fetch all students (respecting forceServer)
    final allStudents = await getAllStudents(forceServer: forceServer);

    // 4. Match students
    return allStudents.where((s) {
      if (s['transportRequired']?.toString().toLowerCase() == 'no') {
        return false;
      }

      final docId = s['docId']?.toString() ?? '';
      final altId = s['id']?.toString() ?? '';
      if (assignedStudentIds.contains(docId) || (altId.isNotEmpty && assignedStudentIds.contains(altId))) {
        return true;
      }

      final van = (s['vanNumber']?.toString() ?? '').toLowerCase().trim();
      final busNum = (s['busNumber']?.toString() ?? '').toLowerCase().trim();
      final bId = (s['busId']?.toString() ?? '').toLowerCase().trim();
      final assignedBus = (s['assignedBus']?.toString() ?? '').toLowerCase().trim();

      final vanNorm = van.replaceAll(RegExp(r'[^a-z0-9]'), '');
      final busNumNorm = busNum.replaceAll(RegExp(r'[^a-z0-9]'), '');
      final bIdNorm = bId.replaceAll(RegExp(r'[^a-z0-9]'), '');
      final assignedBusNorm = assignedBus.replaceAll(RegExp(r'[^a-z0-9]'), '');

      // Direct bus attribute match
      for (final a in busAliases) {
        if (a.isEmpty) continue;
        if (van.isNotEmpty && (van == a || van.contains(a) || a.contains(van))) return true;
        if (vanNorm.isNotEmpty && (vanNorm == a || vanNorm.contains(a) || a.contains(vanNorm))) return true;
        if (busNum.isNotEmpty && (busNum == a || busNum.contains(a) || a.contains(busNum))) return true;
        if (busNumNorm.isNotEmpty && (busNumNorm == a || busNumNorm.contains(a) || a.contains(busNumNorm))) return true;
        if (bId.isNotEmpty && (bId == a || bId.contains(a) || a.contains(bId))) return true;
        if (bIdNorm.isNotEmpty && (bIdNorm == a || bIdNorm.contains(a) || a.contains(bIdNorm))) return true;
        if (assignedBus.isNotEmpty && (assignedBus == a || assignedBus.contains(a) || a.contains(assignedBus))) return true;
        if (assignedBusNorm.isNotEmpty && (assignedBusNorm == a || assignedBusNorm.contains(a) || a.contains(assignedBusNorm))) return true;
      }

      // StopId fallback match (if student's vanNumber is empty or points to this bus's stop)
      final studentStopId = (s['stopId']?.toString() ?? '').toLowerCase().trim();
      if (vanNorm.isEmpty && studentStopId.isNotEmpty && busStopIds.contains(studentStopId)) {
        return true;
      }

      return false;
    }).toList();
  }

  /// Get attendance scans for a bus and trip type (morning/evening) on a specific date
  Future<List<Map<String, dynamic>>> getTodayAttendanceForBus(String busId, String tripType, {DateTime? targetDate}) async {
    final date = targetDate ?? DateTime.now();

    // Query only by busId to avoid needing a composite index in Firestore
    final snapshot = await _firestore.collection('attendanceScans')
        .where('busId', isEqualTo: busId)
        .get();

    final List<Map<String, dynamic>> results = [];

    for (final doc in snapshot.docs) {
      final data = doc.data();
      
      // Filter by tripType locally
      if (data['tripType']?.toString() != tripType) {
        continue;
      }
      
      // Filter by today's date locally
      final scannedAt = data['scannedAt'];
      if (scannedAt is Timestamp) {
        final dt = scannedAt.toDate();
        if (dt.year == date.year && dt.month == date.month && dt.day == date.day) {
          results.add(data);
        }
      } else if (scannedAt is String) {
        final dt = DateTime.tryParse(scannedAt);
        if (dt != null && dt.year == date.year && dt.month == date.month && dt.day == date.day) {
          results.add(data);
        }
      }
    }

    return results;
  }

  /// Get guest scans (where isPermittedGuest == true) across ALL buses for a specific date
  Future<List<Map<String, dynamic>>> getTodayGuestScans(String tripType, {DateTime? targetDate}) async {
    final date = targetDate ?? DateTime.now();

    // Query only by isPermittedGuest to avoid composite index
    final snapshot = await _firestore.collection('attendanceScans')
        .where('isPermittedGuest', isEqualTo: true)
        .get();

    final List<Map<String, dynamic>> results = [];
    for (final doc in snapshot.docs) {
      final data = doc.data();
      if (data['tripType']?.toString() != tripType) continue;
      
      final scannedAt = data['scannedAt'];
      if (scannedAt is Timestamp) {
        final dt = scannedAt.toDate();
        if (dt.year == date.year && dt.month == date.month && dt.day == date.day) {
          results.add(data);
        }
      } else if (scannedAt is String) {
        final dt = DateTime.tryParse(scannedAt);
        if (dt != null && dt.year == date.year && dt.month == date.month && dt.day == date.day) {
          results.add(data);
        }
      }
    }

    return results;
  }

  /// Sync offline scan queue to Firestore
  Future<void> syncOfflineScans() async {
    final unsynced = await _localStorage.getUnsyncedScans();
    if (unsynced.isEmpty) return;

    final syncedIds = <int>[];
    for (final scan in unsynced) {
      try {
        await recordDriverAttendanceScan(
          driverId: scan['driverId']?.toString() ?? '',
          busId: scan['busId']?.toString() ?? '',
          qrPayload: scan['qrPayload']?.toString() ?? '',
          latitude: scan['latitude'] as double?,
          longitude: scan['longitude'] as double?,
          speedKmh: scan['speedKmh'] as double?,
          tripType: scan['tripType']?.toString() ?? 'morning',
          isPermittedGuest: (scan['isPermittedGuest'] as int?) == 1,
        );
        syncedIds.add(scan['id'] as int);
      } catch (e) {
        print('Failed to sync offline scan id=${scan['id']}: $e');
        // Stop syncing on first failure (likely still offline)
        break;
      }
    }

    if (syncedIds.isNotEmpty) {
      await _localStorage.markAllScansSynced(syncedIds);
      print('Synced ${syncedIds.length} offline scans to Firestore');
    }
  }

  Future<void> recordDriverAttendanceScan({
    required String driverId,
    required String busId,
    required String qrPayload,
    double? latitude,
    double? longitude,
    double? speedKmh,
    String tripType = 'morning',
    bool isPermittedGuest = false,
  }) async {
    final trimmedPayload = qrPayload.trim();
    String? assignmentId;
    String? studentId;

    if (trimmedPayload.isNotEmpty) {
      try {
        final decoded = jsonDecode(trimmedPayload);
        if (decoded is Map<String, dynamic>) {
          assignmentId = decoded['assignmentId']?.toString();
          studentId = decoded['studentId']?.toString();
        }
      } catch (_) {
        // Not JSON payload, continue with raw heuristics.
      }

      if (assignmentId == null || assignmentId.trim().isEmpty) {
        final fromPrefix = RegExp(r'ASSIGN(?:MENT)?[:=]([A-Za-z0-9_-]+)', caseSensitive: false)
            .firstMatch(trimmedPayload);
        if (fromPrefix != null) {
          assignmentId = fromPrefix.group(1);
        }
      }

      if (studentId == null || studentId.trim().isEmpty) {
        final fromPrefix = RegExp(r'STUDENT[:=]([A-Za-z0-9_-]+)', caseSensitive: false)
            .firstMatch(trimmedPayload);
        if (fromPrefix != null) {
          studentId = fromPrefix.group(1);
        } else if (assignmentId == null) {
          studentId = trimmedPayload; // Fallback to raw string
        }
      }
    }

    if (assignmentId != null && assignmentId.trim().isNotEmpty) {
      await assignments.doc(assignmentId.trim()).set({
        'status': 'present',
        'attendanceMarkedAt': FieldValue.serverTimestamp(),
        'attendanceMarkedByDriverId': driverId,
      }, SetOptions(merge: true));
    }

    await _firestore.collection('attendanceScans').add({
      'driverId': driverId,
      'busId': busId,
      'assignmentId': assignmentId,
      'studentId': studentId,
      'qrPayload': trimmedPayload,
      'latitude': latitude,
      'longitude': longitude,
      'speedKmh': speedKmh,
      'tripType': tripType,
      'isPermittedGuest': isPermittedGuest,
      'scannedAt': FieldValue.serverTimestamp(),
      'expiresAt': Timestamp.fromDate(DateTime.now().add(const Duration(hours: 24))), // 24-hour TTL
    });
  }

  // ========== AUTH/TRACKING HELPERS ==========

  Future<DocumentSnapshot<Map<String, dynamic>>?> findParentById(String parentId) async {
    final collection = _firestore.collection(parentsCollection);
    final direct = await collection.doc(parentId).get();
    if (direct.exists) {
      return direct;
    }

    for (final field in const ['id', 'parentId', 'parentID', 'parentIdNumber', 'userId', 'phone']) {
      final result = await collection.where(field, isEqualTo: parentId).limit(1).get();
      if (result.docs.isNotEmpty) {
        return result.docs.first;
      }
    }
    return null;
  }

  Future<List<DocumentSnapshot<Map<String, dynamic>>>> findParentDocumentsById(String parentId) async {
    final collection = _firestore.collection(parentsCollection);
    final docsById = <String, DocumentSnapshot<Map<String, dynamic>>>{};

    final direct = await collection.doc(parentId).get();
    if (direct.exists) {
      docsById[direct.id] = direct;
    }

    for (final field in const ['id', 'parentId', 'parentID', 'parentIdNumber', 'userId', 'phone']) {
      final result = await collection.where(field, isEqualTo: parentId).limit(10).get();
      for (final doc in result.docs) {
        docsById[doc.id] = doc;
      }
    }

    return docsById.values.toList();
  }

  Future<void> registerParentFcmToken({
    required String parentId,
    required String token,
  }) async {
    final normalizedToken = token.trim();
    if (normalizedToken.isEmpty) {
      return;
    }

    final parentDocs = await findParentDocumentsById(parentId);
    if (parentDocs.isEmpty) {
      return;
    }

    for (final parentDoc in parentDocs) {
      await _firestore.collection(parentsCollection).doc(parentDoc.id).set({
        'fcmToken': normalizedToken,
        'fcmTokens': <String>[normalizedToken], // Replace entire array — single-device login means only 1 active token.
        'fcmTokenUpdatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    }
  }

  Future<void> unregisterParentFcmToken({
    required String parentId,
    required String token,
  }) async {
    final normalizedToken = token.trim();
    if (normalizedToken.isEmpty) {
      return;
    }

    final parentDocs = await findParentDocumentsById(parentId);
    if (parentDocs.isEmpty) {
      return;
    }

    for (final parentDoc in parentDocs) {
      await _firestore.collection(parentsCollection).doc(parentDoc.id).set({
        'fcmToken': FieldValue.delete(),
        'fcmTokens': FieldValue.arrayRemove(<String>[normalizedToken]),
        'fcmTokenUpdatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    }
  }

  Future<void> saveParentAlertStopSelections({
    required String parentId,
    required String busId,
    required List<String> stopIds,
  }) async {
    final parentDocs = await findParentDocumentsById(parentId);
    if (parentDocs.isEmpty) {
      return;
    }

    final normalizedBusId = busId.trim();
    final cleanedStopIds = stopIds
        .map((id) => id.trim())
        .where((id) => id.isNotEmpty)
        .toSet()
        .toList()
      ..sort();

    for (final parentDoc in parentDocs) {
      await _firestore.collection(parentsCollection).doc(parentDoc.id).set({
        'selectedAlertStopIds': cleanedStopIds,
        'alertStopIds': cleanedStopIds,
        'alertBusId': normalizedBusId,
        'alertUpdatedAt': FieldValue.serverTimestamp(),
      }, SetOptions(merge: true));
    }
  }

  Future<List<String>> loadParentAlertStopSelections({
    required String parentId,
    required String busId,
  }) async {
    final parentDocs = await findParentDocumentsById(parentId);
    if (parentDocs.isEmpty) {
      return const <String>[];
    }

    final mergedStopIds = <String>{};
    for (final parentDoc in parentDocs) {
      final data = parentDoc.data() ?? <String, dynamic>{};
      final alertBusId = (data['alertBusId'] ?? '').toString().trim();
      if (alertBusId.isNotEmpty && alertBusId != busId.trim()) {
        continue;
      }

      final list = data['selectedAlertStopIds'] ?? data['alertStopIds'];
      if (list is! List) {
        continue;
      }

      mergedStopIds.addAll(
        list
            .map((e) => e.toString().trim())
            .where((e) => e.isNotEmpty),
      );
    }

    final sorted = mergedStopIds.toList()..sort();
    return sorted;
  }

  Future<DocumentSnapshot<Map<String, dynamic>>?> findDriverById(String driverId) async {
    final collection = _firestore.collection(driversCollection);
    final direct = await collection.doc(driverId).get();
    if (direct.exists) {
      return direct;
    }

    for (final field in const ['id', 'driverId', 'driverID', 'userId']) {
      final result = await collection.where(field, isEqualTo: driverId).limit(1).get();
      if (result.docs.isNotEmpty) {
        return result.docs.first;
      }
    }

    final staffDirect = await _firestore.collection(staffCollection).doc(driverId).get();
    if (staffDirect.exists) {
      final data = staffDirect.data();
      if ((data?['role']?.toString().toLowerCase() ?? '') == 'driver') {
        return staffDirect;
      }
    }

    for (final field in const ['id', 'driverId', 'driverID', 'driverIdNumber', 'userId', 'phone']) {
      final result = await _firestore
          .collection(staffCollection)
          .where(field, isEqualTo: driverId)
          .where('role', isEqualTo: 'driver')
          .limit(1)
          .get();
      if (result.docs.isNotEmpty) {
        return result.docs.first;
      }
    }

    return null;
  }

  Future<String?> resolveParentBusId(String parentId, {String? targetStudentId}) async {
    final parentDocs = await findParentDocumentsById(parentId);
    if (parentDocs.isEmpty) {
      return null;
    }

    final tryResolveBus = (Object? value) async {
      if (value == null || value.toString().trim().isEmpty) {
        return null;
      }
      final canonicalBusId = await _resolveCanonicalBusIdSafe(value.toString());
      if (canonicalBusId != null && canonicalBusId.isNotEmpty) {
        return canonicalBusId;
      }
      return null;
    };

    final parentIds = <String>{parentId};
    final studentIds = <String>{};
    if (targetStudentId != null && targetStudentId.trim().isNotEmpty) {
      studentIds.add(targetStudentId.trim());
    }

    for (final parent in parentDocs) {
      parentIds.add(parent.id);
      final data = parent.data();
      if (data == null) {
        continue;
      }

      final linkedParentIds = <String?>[
        data['id']?.toString(),
        data['parentId']?.toString(),
        data['parentID']?.toString(),
        data['parentIdNumber']?.toString(),
        data['userId']?.toString(),
      ];
      for (final candidate in linkedParentIds) {
        if (candidate != null && candidate.trim().isNotEmpty) {
          parentIds.add(candidate.trim());
        }
      }

      // If a specific student is targeted, we don't return the parent's generic bus immediately.
      // We will look at students first if targetStudentId is provided.
      if (targetStudentId == null) {
        final busFields = const [
          'busId',
          'busID',
          'assignedBusId',
          'currentBusId',
          'assignedBus',
          'busNumber',
          'registrationNumber',
          'vehicleNumber',
          'number',
          'alertBusId',
        ];
        for (final key in busFields) {
          final resolved = await tryResolveBus(data[key]);
          if (resolved != null) {
            return resolved;
          }
        }

        final stopFields = const [
          'stopId',
          'assignedStopId',
          'pickupStopId',
        ];
        for (final key in stopFields) {
          final stopId = data[key]?.toString();
          if (stopId != null && stopId.trim().isNotEmpty) {
            final busStopQuery = await assignments.where('stopId', isEqualTo: stopId.trim()).limit(1).get();
            if (busStopQuery.docs.isNotEmpty) {
              final assignmentData = busStopQuery.docs.first.data() as Map<String, dynamic>;
              final resolved = await tryResolveBus(assignmentData['busId']);
              if (resolved != null) {
                return resolved;
              }
            }
          }
        }
      }

      final sid = data['studentId']?.toString();
      if (sid != null && sid.trim().isNotEmpty) {
        studentIds.add(sid.trim());
      }
      
      final sids = data['studentIds'];
      if (sids is List) {
        for (final item in sids) {
          if (item != null && item.toString().trim().isNotEmpty) {
            studentIds.add(item.toString().trim());
          }
        }
      }
    }

    // Also find students by parent IDs
    for (final pid in parentIds) {
      try {
        final studentsByParent = await _firestore.collection(studentsCollection).where('parentId', isEqualTo: pid).get();
        for (final doc in studentsByParent.docs) {
          studentIds.add(doc.id);
        }
      } catch (_) {}
    }

    for (final sid in studentIds) {
      final studentDoc = await _firestore.collection(studentsCollection).doc(sid).get();
      if (studentDoc.exists) {
        final studentData = studentDoc.data() as Map<String, dynamic>;
        
        final busFields = const [
          'busId', 'busID', 'assignedBusId', 'currentBusId', 'assignedBus', 'busNumber', 'registrationNumber', 'vehicleNumber', 'number', 'vanNumber'
        ];
        for (final key in busFields) {
          final resolved = await tryResolveBus(studentData[key]);
          if (resolved != null) {
            return resolved;
          }
        }

        final stopFields = const [
          'stopId', 'assignedStopId', 'pickupStopId',
        ];
        for (final key in stopFields) {
          final stopId = studentData[key]?.toString();
          if (stopId != null && stopId.trim().isNotEmpty) {
            final busStopQuery = await assignments.where('stopId', isEqualTo: stopId.trim()).limit(1).get();
            if (busStopQuery.docs.isNotEmpty) {
              final assignmentData = busStopQuery.docs.first.data() as Map<String, dynamic>;
              final resolved = await tryResolveBus(assignmentData['busId']);
              if (resolved != null) {
                return resolved;
              }
            }
          }
        }
      }

      final assignment = await assignments.where('studentId', isEqualTo: sid).limit(5).get();
      for (final doc in assignment.docs) {
        final assignmentData = doc.data() as Map<String, dynamic>;
        for (final key in const ['busId', 'busID', 'assignedBusId', 'currentBusId', 'busNumber']) {
          final resolved = await tryResolveBus(assignmentData[key]);
          if (resolved != null) {
            return resolved;
          }
        }
      }
    }

    for (final pid in parentIds) {
      final byParent = await assignments.where('parentId', isEqualTo: pid).limit(5).get();
      final byParentAlt = await assignments.where('parentID', isEqualTo: pid).limit(5).get();
      final byUser = await assignments.where('userId', isEqualTo: pid).limit(5).get();
      final docs = <QueryDocumentSnapshot<dynamic>>[
        ...byParent.docs,
        ...byParentAlt.docs,
        ...byUser.docs,
      ];
      for (final doc in docs) {
        final assignmentData = doc.data() as Map<String, dynamic>;
        for (final key in const ['busId', 'busID', 'assignedBusId', 'currentBusId', 'busNumber']) {
          final resolved = await tryResolveBus(assignmentData[key]);
          if (resolved != null) {
            return resolved;
          }
        }
      }
    }

    return null;
  }

  Future<String?> resolveDriverBusId(String driverId) async {
    final busQuery = await buses.where('driverId', isEqualTo: driverId).limit(1).get();
    if (busQuery.docs.isNotEmpty) {
      return busQuery.docs.first.id;
    }

    final busByDriverNumber = await buses.where('driverIdNumber', isEqualTo: driverId).limit(1).get();
    if (busByDriverNumber.docs.isNotEmpty) {
      return busByDriverNumber.docs.first.id;
    }

    // Some datasets link buses by driver's phone/id string directly.
    final busByDriverPhoneId = await buses.where('driverPhone', isEqualTo: driverId).limit(1).get();
    if (busByDriverPhoneId.docs.isNotEmpty) {
      return busByDriverPhoneId.docs.first.id;
    }

    final driver = await findDriverById(driverId);
    final data = driver?.data();
    if (data == null) {
      return null;
    }

    for (final key in const ['busId', 'assignedBusId', 'currentBusId', 'assignedBus']) {
      final value = data[key];
      if (value != null && value.toString().trim().isNotEmpty) {
        final canonicalBusId = await _resolveCanonicalBusIdSafe(value.toString());
        if (canonicalBusId != null && canonicalBusId.isNotEmpty) {
          return canonicalBusId;
        }
      }
    }

    // Fallback for schemas where `buses` stores driver phone/name metadata.
    final driverPhone = _firstNonEmptyValue(data, const [
      'phone',
      'phoneNumber',
      'mobile',
      'contactNumber',
      'driverPhone',
    ])?.toString();
    if (driverPhone != null && driverPhone.trim().isNotEmpty) {
      final byExactPhone = await buses.where('driverPhone', isEqualTo: driverPhone.trim()).limit(1).get();
      if (byExactPhone.docs.isNotEmpty) {
        return byExactPhone.docs.first.id;
      }

      final targetDigits = _normalizePhoneDigits(driverPhone);
      if (targetDigits != null) {
        final allBuses = await buses.get();
        for (final doc in allBuses.docs) {
          final busData = doc.data() as Map<String, dynamic>?;
          if (busData == null) {
            continue;
          }
          final busDriverPhone = _firstNonEmptyValue(busData, const [
            'driverPhone',
            'phone',
            'driverMobile',
            'contactNumber',
          ])?.toString();
          final busDigits = _normalizePhoneDigits(busDriverPhone);
          if (busDigits != null && busDigits == targetDigits) {
            return doc.id;
          }
        }
      }
    }

    return null;
  }

  Future<Map<String, dynamic>> getParentTrackingContext({
    required String parentId,
    required String busId,
  }) async {
    final cacheKey = 'tracking_context_${parentId}_$busId';

    // ── 1. Return cached data immediately if available ──────────────────────
    Map<String, dynamic>? cached;
    try {
      final prefs = await SharedPreferences.getInstance();
      final raw = prefs.getString(cacheKey);
      if (raw != null && raw.isNotEmpty) {
        final decoded = jsonDecode(raw);
        if (decoded is Map<String, dynamic>) {
          cached = decoded;
          print('TrackingContext: cache hit for $cacheKey');
        }
      }
    } catch (e) {
      print('TrackingContext: cache read error: $e');
    }

    // ── 2. Try to refresh from Firestore (skip if offline) ──────────────────
    try {
      final fresh = await _fetchTrackingContextFromFirestore(
        parentId: parentId,
        busId: busId,
      );
      // Persist to cache for next launch
      try {
        final prefs = await SharedPreferences.getInstance();
        await prefs.setString(cacheKey, jsonEncode(fresh));
      } catch (_) {}
      return fresh;
    } catch (e) {
      print('TrackingContext: Firestore fetch failed (offline?): $e');
      // Return cached version if we have it
      if (cached != null) {
        return cached;
      }
      // Last resort: empty context
      return <String, dynamic>{
        'stopId': null,
        'stopName': null,
        'stopLatitude': null,
        'stopLongitude': null,
        'scheduledStopTime': null,
      };
    }
  }

  Future<Map<String, dynamic>> _fetchTrackingContextFromFirestore({
    required String parentId,
    required String busId,
  }) async {

    final parentDoc = await findParentById(parentId);
    final parentData = parentDoc?.data() ?? <String, dynamic>{};

    final ctx = <String, dynamic>{
      'stopId': null,
      'stopName': null,
      'stopLatitude': null,
      'stopLongitude': null,
      'scheduledStopTime': null,
    };

    ctx['stopId'] = _firstNonEmptyValue(parentData, const [
      'stopId',
      'assignedStopId',
      'pickupStopId',
    ]);
    ctx['stopName'] = _firstNonEmptyValue(parentData, const [
      'stopName',
      'assignedStopName',
      'pickupStopName',
    ]);
    ctx['scheduledStopTime'] = _firstNonEmptyValue(parentData, const [
      'scheduledStopTime',
      'stopTime',
      'pickupTime',
      'scheduledArrival',
      'scheduledArrivalTime',
    ]);
    ctx['stopLatitude'] = _firstNonEmptyValue(parentData, const [
      'stopLatitude',
      'pickupLatitude',
      'latitude',
    ]);
    ctx['stopLongitude'] = _firstNonEmptyValue(parentData, const [
      'stopLongitude',
      'pickupLongitude',
      'longitude',
    ]);

    final studentIds = <String>[];
    final sid = _firstNonEmptyValue(parentData, const [
      'studentId',
      'assignedStudentId',
    ]);
    if (sid != null && sid.toString().trim().isNotEmpty) {
      studentIds.add(sid.toString().trim());
    }
    
    final sids = parentData['studentIds'];
    if (sids is List) {
      for (final item in sids) {
        if (item != null && item.toString().trim().isNotEmpty) {
          studentIds.add(item.toString().trim());
        }
      }
    }

    if (studentIds.isNotEmpty) {
      final assignmentQuery = await assignments
          .where('studentId', whereIn: studentIds.take(10).toList())
          .where('busId', isEqualTo: busId)
          .limit(1)
          .get();

      if (assignmentQuery.docs.isNotEmpty) {
        final assignmentData = assignmentQuery.docs.first.data() as Map<String, dynamic>;
        ctx['stopId'] ??= _firstNonEmptyValue(assignmentData, const [
          'stopId',
          'pickupStopId',
        ]);
        ctx['scheduledStopTime'] ??= _firstNonEmptyValue(assignmentData, const [
          'scheduledStopTime',
          'pickupTime',
          'scheduledArrival',
        ]);
      }
    }

    final stopId = ctx['stopId']?.toString();
    if (stopId != null && stopId.isNotEmpty) {
      DocumentSnapshot<Map<String, dynamic>>? stopDoc;
      final byDocId = await _firestore.collection(stopsCollection).doc(stopId).get();
      if (byDocId.exists) {
        stopDoc = byDocId;
      } else {
        final byField = await _firestore
            .collection(stopsCollection)
            .where('id', isEqualTo: stopId)
            .limit(1)
            .get();
        if (byField.docs.isNotEmpty) {
          stopDoc = byField.docs.first;
        }
      }

      if (stopDoc != null) {
        final stopData = stopDoc.data() ?? <String, dynamic>{};
        ctx['stopName'] ??= _firstNonEmptyValue(stopData, const ['name', 'stopName']);
        ctx['stopLatitude'] ??= _firstNonEmptyValue(stopData, const ['latitude', 'lat']);
        ctx['stopLongitude'] ??= _firstNonEmptyValue(stopData, const ['longitude', 'lng', 'lon']);
      }
    }

    return ctx;
  }

  dynamic _firstNonEmptyValue(Map<String, dynamic> data, List<String> keys) {
    for (final key in keys) {
      if (!data.containsKey(key)) {
        continue;
      }
      final value = data[key];
      if (value == null) {
        continue;
      }
      if (value is String && value.trim().isEmpty) {
        continue;
      }
      return value;
    }
    return null;
  }

  Future<String?> _resolveCanonicalBusIdSafe(String rawBusIdentifier) async {
    final raw = rawBusIdentifier.trim();
    if (raw.isEmpty || _isInvalidBusKey(raw)) {
      return null;
    }

    final byDocId = await buses.doc(raw).get();
    if (byDocId.exists) {
      return byDocId.id;
    }

    for (final field in const [
      'id',
      'busId',
      'busID',
      'busNumber',
      'registrationNumber',
      'vehicleNumber',
      'number',
    ]) {
      final result = await buses.where(field, isEqualTo: raw).limit(1).get();
      if (result.docs.isNotEmpty) {
        return result.docs.first.id;
      }
    }

    // Do not fallback to arbitrary realtime keys here.
    // Canonical bus id must come from buses collection to avoid wrong IDs
    // (e.g. stale parentId keys previously written to RTDB).
    return null;
  }

  String? _normalizePhoneDigits(String? value) {
    if (value == null) {
      return null;
    }
    final digits = value.replaceAll(RegExp(r'\D'), '');
    if (digits.isEmpty) {
      return null;
    }
    if (digits.length > 10) {
      return digits.substring(digits.length - 10);
    }
    return digits;
  }

  double? _toDouble(dynamic value) {
    if (value == null) {
      return null;
    }
    if (value is num) {
      return value.toDouble();
    }
    return double.tryParse(value.toString());
  }

  bool _isInvalidBusKey(String value) {
    final normalized = value.trim().toLowerCase();
    return normalized.isEmpty || normalized == 'null' || normalized == 'undefined';
  }

  String _normalizeLooseBusKey(String? value) {
    if (value == null) {
      return '';
    }
    return value.trim().toLowerCase().replaceAll(RegExp(r'[^a-z0-9]'), '');
  }


  Future<List<Map<String, dynamic>>> getTodayEmergencyPickups({DateTime? targetDate}) async {
    try {
      final now = targetDate ?? DateTime.now();
      final todayStart = DateTime(now.year, now.month, now.day);
      final tomorrowStart = todayStart.add(const Duration(days: 1));
      
      final snapshot = await _firestore
          .collection('pickups')
          .where('createdAt', isGreaterThanOrEqualTo: todayStart)
          .where('createdAt', isLessThan: tomorrowStart)
          .get();
          
      print('DEBUG: Fetched ${snapshot.docs.length} emergency pickups for today');
      for (final doc in snapshot.docs) {
        print('DEBUG: Pickup doc: ${doc.id} => ${doc.data()}');
      }
      return snapshot.docs.map((d) => d.data()).toList();
    } catch (e) {
      print('DEBUG: Error fetching pickups: $e');
      return [];
    }
  }

}
