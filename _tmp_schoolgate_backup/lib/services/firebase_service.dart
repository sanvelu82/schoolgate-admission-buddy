import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_database/firebase_database.dart';

class FirebaseService {
  static final FirebaseFirestore _firestore = FirebaseFirestore.instance;
  static final FirebaseDatabase _realtimeDb = FirebaseDatabase.instance;

  // Firestore collections
  static const String routesCollection = 'routes';
  static const String stopsCollection = 'stops';
  static const String busesCollection = 'buses';
  static const String assignmentsCollection = 'assignments';
  static const String parentsCollection = 'parents';
  static const String driversCollection = 'drivers';
  static const String studentsCollection = 'students';

  // Realtime Database paths
  static const String busLocationsPath = 'busLocations';

  // Firestore collection getters
  CollectionReference get routes => _firestore.collection(routesCollection);
  CollectionReference get stops => _firestore.collection(stopsCollection);
  CollectionReference get buses => _firestore.collection(busesCollection);
  CollectionReference get assignments => _firestore.collection(assignmentsCollection);
  CollectionReference get parents => _firestore.collection(parentsCollection);
  CollectionReference get drivers => _firestore.collection(driversCollection);
  CollectionReference get students => _firestore.collection(studentsCollection);

  // Realtime Database getter
  DatabaseReference get busLocations => _realtimeDb.ref(busLocationsPath);

  // ========== PARENT APP QUERIES ==========

  /// Get a student by ID
  Future<DocumentSnapshot> getStudent(String studentId) {
    return students.doc(studentId).get();
  }

  /// Get parent's students
  Future<QuerySnapshot> getParentStudents(String parentId) {
    return students.where('parentId', isEqualTo: parentId).get();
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

  /// Stream student's route
  Stream<DocumentSnapshot> streamStudentRoute(String routeId) {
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

  /// Update bus location in Realtime Database
  Future<void> updateBusLocation({
    required String busId,
    required double latitude,
    required double longitude,
    double? heading,
    double? speed,
  }) async {
    await busLocations.child(busId).set({
      'busId': busId,
      'latitude': latitude,
      'longitude': longitude,
      'heading': heading,
      'speed': speed,
      'timestamp': DateTime.now().toIso8601String(),
    });
  }

  /// Update student assignment status
  Future<void> updateAssignmentStatus({
    required String assignmentId,
    required String status,
  }) async {
    await assignments.doc(assignmentId).update({'status': status});
  }

  // ========== AUTH/TRACKING HELPERS ==========

  Future<DocumentSnapshot<Map<String, dynamic>>?> findParentById(String parentId) async {
    final collection = _firestore.collection(parentsCollection);
    final direct = await collection.doc(parentId).get();
    if (direct.exists) {
      return direct;
    }

    for (final field in const ['id', 'parentId', 'parentID', 'userId']) {
      final result = await collection.where(field, isEqualTo: parentId).limit(1).get();
      if (result.docs.isNotEmpty) {
        return result.docs.first;
      }
    }
    return null;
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
    return null;
  }

  Future<String?> resolveParentBusId(String parentId) async {
    final parent = await findParentById(parentId);
    final data = parent?.data();
    if (data == null) {
      return null;
    }

    for (final key in const ['busId', 'assignedBusId', 'currentBusId']) {
      final value = data[key];
      if (value != null && value.toString().trim().isNotEmpty) {
        return value.toString().trim();
      }
    }

    final studentId = data['studentId']?.toString();
    if (studentId != null && studentId.isNotEmpty) {
      final assignment = await assignments.where('studentId', isEqualTo: studentId).limit(1).get();
      if (assignment.docs.isNotEmpty) {
        final assignmentData = assignment.docs.first.data() as Map<String, dynamic>;
        final busId = assignmentData['busId']?.toString();
        if (busId != null && busId.isNotEmpty) {
          return busId;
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

    final driver = await findDriverById(driverId);
    final data = driver?.data();
    if (data == null) {
      return null;
    }

    for (final key in const ['busId', 'assignedBusId', 'currentBusId']) {
      final value = data[key];
      if (value != null && value.toString().trim().isNotEmpty) {
        return value.toString().trim();
      }
    }

    return null;
  }

  Future<Map<String, dynamic>> getParentTrackingContext({
    required String parentId,
    required String busId,
  }) async {
    final context = <String, dynamic>{
      'stopId': null,
      'stopName': null,
      'stopLatitude': null,
      'stopLongitude': null,
      'scheduledStopTime': null,
    };

    final parentDoc = await findParentById(parentId);
    final parentData = parentDoc?.data() ?? <String, dynamic>{};

    context['stopId'] = _firstNonEmptyValue(parentData, const [
      'stopId',
      'assignedStopId',
      'pickupStopId',
    ]);
    context['stopName'] = _firstNonEmptyValue(parentData, const [
      'stopName',
      'assignedStopName',
      'pickupStopName',
    ]);
    context['scheduledStopTime'] = _firstNonEmptyValue(parentData, const [
      'scheduledStopTime',
      'stopTime',
      'pickupTime',
      'scheduledArrival',
      'scheduledArrivalTime',
    ]);
    context['stopLatitude'] = _firstNonEmptyValue(parentData, const [
      'stopLatitude',
      'pickupLatitude',
      'latitude',
    ]);
    context['stopLongitude'] = _firstNonEmptyValue(parentData, const [
      'stopLongitude',
      'pickupLongitude',
      'longitude',
    ]);

    final studentId = _firstNonEmptyValue(parentData, const [
      'studentId',
      'assignedStudentId',
    ]);

    if (studentId != null && studentId.toString().trim().isNotEmpty) {
      final assignmentQuery = await assignments
          .where('studentId', isEqualTo: studentId)
          .where('busId', isEqualTo: busId)
          .limit(1)
          .get();

      if (assignmentQuery.docs.isNotEmpty) {
        final assignmentData = assignmentQuery.docs.first.data() as Map<String, dynamic>;
        context['stopId'] ??= _firstNonEmptyValue(assignmentData, const [
          'stopId',
          'pickupStopId',
        ]);
        context['scheduledStopTime'] ??= _firstNonEmptyValue(assignmentData, const [
          'scheduledStopTime',
          'pickupTime',
          'scheduledArrival',
        ]);
      }
    }

    final stopId = context['stopId']?.toString();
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
        context['stopName'] ??= _firstNonEmptyValue(stopData, const ['name', 'stopName']);
        context['stopLatitude'] ??= _firstNonEmptyValue(stopData, const ['latitude', 'lat']);
        context['stopLongitude'] ??= _firstNonEmptyValue(stopData, const ['longitude', 'lng', 'lon']);
      }
    }

    return context;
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
}
