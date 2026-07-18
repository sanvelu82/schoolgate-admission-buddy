import 'dart:convert';
import 'package:sqflite/sqflite.dart';
import 'package:path/path.dart';

class LocalStorageService {
  static const String _dbName = 'schoolgate_cache.db';
  static const String _routesTable = 'routes';
  static const String _stopsTable = 'stops';
  static const String _busesTable = 'buses';
  static const String _assignmentsTable = 'assignments';
  static const String _offlineScanQueueTable = 'offline_scan_queue';
  static const String _studentPhotosTable = 'student_photos';

  static Database? _db;

  String _encodeJsonSafe(dynamic value) {
    return jsonEncode(_toJsonSafe(value));
  }

  dynamic _decodeJsonSafe(String value) {
    return jsonDecode(value);
  }

  dynamic _toJsonSafe(dynamic value) {
    if (value == null) {
      return null;
    }
    if (value is num || value is String || value is bool) {
      return value;
    }
    if (value is DateTime) {
      return value.toIso8601String();
    }
    if (value is Map) {
      final out = <String, dynamic>{};
      value.forEach((key, v) {
        out[key.toString()] = _toJsonSafe(v);
      });
      return out;
    }
    if (value is Iterable) {
      return value.map(_toJsonSafe).toList(growable: false);
    }

    // Firestore types (Timestamp/GeoPoint/DocumentReference) are handled by name
    // to avoid hard dependency in this file.
    final typeName = value.runtimeType.toString();
    if (typeName == 'Timestamp') {
      final maybeDate = (value as dynamic).toDate?.call();
      if (maybeDate is DateTime) {
        return maybeDate.toIso8601String();
      }
    }
    if (typeName == 'GeoPoint') {
      final lat = (value as dynamic).latitude;
      final lng = (value as dynamic).longitude;
      return <String, dynamic>{'latitude': lat, 'longitude': lng};
    }
    if (typeName == 'DocumentReference') {
      return (value as dynamic).path?.toString() ?? value.toString();
    }

    return value.toString();
  }

  Future<Database> get db async {
    if (_db != null) return _db!;
    _db = await _initDb();
    return _db!;
  }

  Future<Database> _initDb() async {
    final dbPath = await getDatabasesPath();
    final path = join(dbPath, _dbName);
    return openDatabase(
      path,
      version: 3,
      onCreate: _onCreate,
      onUpgrade: (db, oldVersion, newVersion) async {
        if (oldVersion < 3) {
          await db.execute('DROP TABLE IF EXISTS $_routesTable');
          await db.execute('DROP TABLE IF EXISTS $_stopsTable');
          await db.execute('DROP TABLE IF EXISTS $_busesTable');
          await db.execute('DROP TABLE IF EXISTS $_assignmentsTable');
          await db.execute('DROP TABLE IF EXISTS $_offlineScanQueueTable');
          await db.execute('DROP TABLE IF EXISTS $_studentPhotosTable');
          await _onCreate(db, newVersion);
        }
      },
    );
  }

  Future<void> _onCreate(Database db, int version) async {
    // Routes table
    await db.execute('''
      CREATE TABLE $_routesTable (
        routeId TEXT PRIMARY KEY,
        encodedPolyline TEXT,
        stopIds TEXT,
        routeData TEXT,
        syncedAt INTEGER,
        signature TEXT
      )
    ''');

    // Stops table
    await db.execute('''
      CREATE TABLE $_stopsTable (
        stopId TEXT PRIMARY KEY,
        routeId TEXT,
        name TEXT,
        latitude REAL,
        longitude REAL,
        sequenceOrder INTEGER,
        stopData TEXT,
        syncedAt INTEGER
      )
    ''');

    // Buses table
    await db.execute('''
      CREATE TABLE $_busesTable (
        busId TEXT PRIMARY KEY,
        busNumber TEXT,
        busData TEXT,
        syncedAt INTEGER
      )
    ''');

    // Assignments table
    await db.execute('''
      CREATE TABLE $_assignmentsTable (
        assignmentId TEXT PRIMARY KEY,
        busId TEXT,
        studentId TEXT,
        studentName TEXT,
        assignmentData TEXT,
        syncedAt INTEGER
      )
    ''');

    // Offline scan queue for syncing when connectivity returns
    await db.execute('''
      CREATE TABLE $_offlineScanQueueTable (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        driverId TEXT,
        busId TEXT,
        qrPayload TEXT,
        studentId TEXT,
        assignmentId TEXT,
        studentName TEXT,
        latitude REAL,
        longitude REAL,
        speedKmh REAL,
        scannedAt INTEGER,
        tripType TEXT,
        isPermittedGuest INTEGER DEFAULT 0,
        synced INTEGER DEFAULT 0
      )
    ''');

    // Student photos cached locally (compressed) for offline display
    await db.execute('''
      CREATE TABLE $_studentPhotosTable (
        studentId TEXT PRIMARY KEY,
        photoBytes BLOB,
        cachedAt INTEGER
      )
    ''');

    print('LocalStorageService: Database initialized');
  }

  // ========== ROUTES ==========

  Future<void> cacheRoute({
    required String routeId,
    required String encodedPolyline,
    required List<String> stopIds,
    required Map<String, dynamic> routeData,
    required String signature,
  }) async {
    final database = await db;
    await database.insert(
      _routesTable,
      {
        'routeId': routeId,
        'encodedPolyline': encodedPolyline,
        'stopIds': _encodeJsonSafe(stopIds),
        'routeData': _encodeJsonSafe(routeData),
        'syncedAt': DateTime.now().millisecondsSinceEpoch,
        'signature': signature,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
    print('LocalStorageService: Cached route $routeId with signature=$signature');
  }

  Future<Map<String, dynamic>?> getRoute(String routeId) async {
    final database = await db;
    final results = await database.query(
      _routesTable,
      where: 'routeId = ?',
      whereArgs: [routeId],
    );
    if (results.isEmpty) return null;
    final row = results.first;
    return {
      'routeId': row['routeId'],
      'encodedPolyline': row['encodedPolyline'],
      'stopIds': _decodeJsonSafe(row['stopIds'] as String),
      'routeData': _decodeJsonSafe(row['routeData'] as String),
      'signature': row['signature'],
      'syncedAt': row['syncedAt'],
    };
  }

  Future<String?> getRouteIdByBusId(String busId) async {
    final normalizedBusId = busId.trim();
    if (normalizedBusId.isEmpty) {
      return null;
    }

    final database = await db;
    final results = await database.query(_routesTable);
    for (final row in results) {
      try {
        final routeData = _decodeJsonSafe(row['routeData'] as String) as Map<String, dynamic>;
        final routeBusId = routeData['busId']?.toString();
        final routeBusNumber = routeData['busNumber']?.toString();
        if (routeBusId == normalizedBusId || routeBusNumber == normalizedBusId) {
          return row['routeId']?.toString();
        }
      } catch (_) {
        // Ignore malformed cache row and continue scanning.
      }
    }
    return null;
  }

  // ========== STOPS ==========

  Future<void> cacheStop({
    required String stopId,
    required String routeId,
    required String name,
    required double latitude,
    required double longitude,
    required int sequenceOrder,
    required Map<String, dynamic> stopData,
  }) async {
    final database = await db;
    await database.insert(
      _stopsTable,
      {
        'stopId': stopId,
        'routeId': routeId,
        'name': name,
        'latitude': latitude,
        'longitude': longitude,
        'sequenceOrder': sequenceOrder,
        'stopData': _encodeJsonSafe(stopData),
        'syncedAt': DateTime.now().millisecondsSinceEpoch,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<List<Map<String, dynamic>>> getStopsForRoute(String routeId) async {
    final database = await db;
    final results = await database.query(
      _stopsTable,
      where: 'routeId = ?',
      whereArgs: [routeId],
      orderBy: 'sequenceOrder ASC',
    );
    return results
        .map((row) => {
              'stopId': row['stopId'],
              'routeId': row['routeId'],
              'name': row['name'],
              'latitude': row['latitude'],
              'longitude': row['longitude'],
              'sequenceOrder': row['sequenceOrder'],
              'stopData': _decodeJsonSafe(row['stopData'] as String),
            })
        .toList();
  }

  Future<Map<String, dynamic>?> getStop(String stopId) async {
    final database = await db;
    final results = await database.query(
      _stopsTable,
      where: 'stopId = ?',
      whereArgs: [stopId],
    );
    if (results.isEmpty) return null;
    final row = results.first;
    return {
      'stopId': row['stopId'],
      'routeId': row['routeId'],
      'name': row['name'],
      'latitude': row['latitude'],
      'longitude': row['longitude'],
    };
  }

  // ========== BUSES ==========

  Future<void> cacheBus({
    required String busId,
    required String busNumber,
    required Map<String, dynamic> busData,
  }) async {
    final database = await db;
    await database.insert(
      _busesTable,
      {
        'busId': busId,
        'busNumber': busNumber,
        'busData': _encodeJsonSafe(busData),
        'syncedAt': DateTime.now().millisecondsSinceEpoch,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<Map<String, dynamic>?> getBus(String busId) async {
    final database = await db;
    final results = await database.query(
      _busesTable,
      where: 'busId = ?',
      whereArgs: [busId],
    );
    if (results.isEmpty) return null;
    final row = results.first;
    return _decodeJsonSafe(row['busData'] as String) as Map<String, dynamic>;
  }

  // ========== ASSIGNMENTS ==========

  Future<void> cacheAssignment({
    required String assignmentId,
    required String busId,
    required String studentId,
    required String studentName,
    required Map<String, dynamic> assignmentData,
  }) async {
    final database = await db;
    await database.insert(
      _assignmentsTable,
      {
        'assignmentId': assignmentId,
        'busId': busId,
        'studentId': studentId,
        'studentName': studentName,
        'assignmentData': _encodeJsonSafe(assignmentData),
        'syncedAt': DateTime.now().millisecondsSinceEpoch,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<List<Map<String, dynamic>>> getAssignmentsForBus(String busId) async {
    final database = await db;
    final results = await database.query(
      _assignmentsTable,
      where: 'busId = ?',
      whereArgs: [busId],
    );
    return results
      .map((row) => _decodeJsonSafe(row['assignmentData'] as String) as Map<String, dynamic>)
        .toList();
  }

  Future<void> updateAssignmentStatus({
    required String assignmentId,
    required String status,
  }) async {
    final database = await db;
    final results = await database.query(
      _assignmentsTable,
      where: 'assignmentId = ?',
      whereArgs: [assignmentId],
    );
    if (results.isNotEmpty) {
      final row = results.first;
      final assignmentData = _decodeJsonSafe(row['assignmentData'] as String) as Map<String, dynamic>;
      assignmentData['status'] = status;
      assignmentData['attendanceMarkedAt'] = DateTime.now().toIso8601String();

      await database.update(
        _assignmentsTable,
        {
          'assignmentData': _encodeJsonSafe(assignmentData),
          'syncedAt': DateTime.now().millisecondsSinceEpoch,
        },
        where: 'assignmentId = ?',
        whereArgs: [assignmentId],
      );
    }
  }

  // ========== OFFLINE SCAN QUEUE ==========

  Future<int> insertOfflineScan({
    required String driverId,
    required String busId,
    required String qrPayload,
    String? studentId,
    String? assignmentId,
    String? studentName,
    double? latitude,
    double? longitude,
    double? speedKmh,
    required String tripType,
    bool isPermittedGuest = false,
  }) async {
    final database = await db;
    return database.insert(_offlineScanQueueTable, {
      'driverId': driverId,
      'busId': busId,
      'qrPayload': qrPayload,
      'studentId': studentId,
      'assignmentId': assignmentId,
      'studentName': studentName,
      'latitude': latitude,
      'longitude': longitude,
      'speedKmh': speedKmh,
      'scannedAt': DateTime.now().millisecondsSinceEpoch,
      'tripType': tripType,
      'isPermittedGuest': isPermittedGuest ? 1 : 0,
      'synced': 0,
    });
  }

  Future<List<Map<String, dynamic>>> getUnsyncedScans() async {
    final database = await db;
    return database.query(
      _offlineScanQueueTable,
      where: 'synced = 0',
      orderBy: 'scannedAt ASC',
    );
  }

  Future<void> markScanSynced(int id) async {
    final database = await db;
    await database.update(
      _offlineScanQueueTable,
      {'synced': 1},
      where: 'id = ?',
      whereArgs: [id],
    );
  }

  Future<void> markAllScansSynced(List<int> ids) async {
    if (ids.isEmpty) return;
    final database = await db;
    final batch = database.batch();
    for (final id in ids) {
      batch.update(
        _offlineScanQueueTable,
        {'synced': 1},
        where: 'id = ?',
        whereArgs: [id],
      );
    }
    await batch.commit(noResult: true);
  }

  // ========== STUDENT PHOTOS ==========

  Future<void> cacheStudentPhoto({
    required String studentId,
    required List<int> photoBytes,
  }) async {
    final database = await db;
    await database.insert(
      _studentPhotosTable,
      {
        'studentId': studentId,
        'photoBytes': photoBytes,
        'cachedAt': DateTime.now().millisecondsSinceEpoch,
      },
      conflictAlgorithm: ConflictAlgorithm.replace,
    );
  }

  Future<List<int>?> getStudentPhoto(String studentId) async {
    final database = await db;
    final results = await database.query(
      _studentPhotosTable,
      where: 'studentId = ?',
      whereArgs: [studentId],
    );
    if (results.isEmpty) return null;
    final photoBytes = results.first['photoBytes'];
    if (photoBytes is List<int>) return photoBytes;
    return null;
  }

  // ========== CLEAR/SYNC ==========

  Future<void> clearAllCache() async {
    final database = await db;
    await database.delete(_routesTable);
    await database.delete(_stopsTable);
    await database.delete(_busesTable);
    await database.delete(_assignmentsTable);
    // Do NOT clear offline_scan_queue — those need to sync
    print('LocalStorageService: All cache cleared');
  }

  Future<void> close() async {
    await _db?.close();
    _db = null;
  }
}
