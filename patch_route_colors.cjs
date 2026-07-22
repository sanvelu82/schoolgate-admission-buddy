const fs = require('fs');
const file = 'schoolgate_app/lib/screens/bus_tracking_screen.dart';
let code = fs.readFileSync(file, 'utf8');

// 1. Update _buildStyledPolylines signature and logic
const buildStyledPolylinesOld = `  List<Polyline> _buildStyledPolylines(String encodedPolyline) {
    if (encodedPolyline.isEmpty) {
      return const <Polyline>[];
    }

    final points = decodePolyline(encodedPolyline);
    if (points.isEmpty) {
      return const <Polyline>[];
    }

    // Match web Create Route style: white casing, blue route, light-blue glow.
    return [
      Polyline(points: points, color: Colors.white, strokeWidth: 10, borderStrokeWidth: 0),
      Polyline(points: points, color: const Color(0xFF2563EB), strokeWidth: 6, borderStrokeWidth: 0),
      Polyline(points: points, color: const Color(0xFF60A5FA), strokeWidth: 2, borderStrokeWidth: 0),
    ];
  }`;

const buildStyledPolylinesNew = `  static const List<Color> _routeColors = [
    Color(0xFF2563EB), // Blue
    Color(0xFF10B981), // Green
    Color(0xFF8B5CF6), // Purple
    Color(0xFFF59E0B), // Yellow
    Color(0xFFEF4444), // Red
  ];

  List<Polyline> _buildStyledPolylines(String encodedPolyline, [int colorIndex = 0]) {
    if (encodedPolyline.isEmpty) {
      return const <Polyline>[];
    }

    final points = decodePolyline(encodedPolyline);
    if (points.isEmpty) {
      return const <Polyline>[];
    }

    final baseColor = _routeColors[colorIndex % _routeColors.length];
    final glowColor = baseColor.withOpacity(0.6);

    return [
      Polyline(points: points, color: Colors.white, strokeWidth: 10, borderStrokeWidth: 0),
      Polyline(points: points, color: baseColor, strokeWidth: 6, borderStrokeWidth: 0),
      Polyline(points: points, color: glowColor, strokeWidth: 2, borderStrokeWidth: 0),
    ];
  }`;
code = code.replace(buildStyledPolylinesOld, buildStyledPolylinesNew);

// 2. Update _loadCachedRoute signature
code = code.replace('Future<void> _loadCachedRoute(String routeId) async {', 'Future<void> _loadCachedRoute(String routeId, int routeIndex) async {');

// Update _buildStyledPolylines call inside _loadCachedRoute
code = code.replace('final polylines = _buildStyledPolylines(encodedPolyline);', 'final polylines = _buildStyledPolylines(encodedPolyline, routeIndex);');

// 3. Update _initRoutePolylineSync loop
// Find: for (final routeId in routeIds) { ... _loadCachedRoute(routeId);
const loop1Old = `for (final routeId in routeIds) {
      final cached = _routePolylineCache[routeId];
      if (cached != null) {
        _activePolylinesMap[routeId] = cached.polylines;
        _activeStopsMap[routeId] = cached.stops;
        _activeRouteSignatures[routeId] = cached.signature;
      } else {
        await _loadCachedRoute(routeId);
      }
    }`;
const loop1New = `for (int i = 0; i < routeIds.length; i++) {
      final routeId = routeIds[i];
      final cached = _routePolylineCache[routeId];
      if (cached != null) {
        _activePolylinesMap[routeId] = cached.polylines;
        _activeStopsMap[routeId] = cached.stops;
        _activeRouteSignatures[routeId] = cached.signature;
      } else {
        await _loadCachedRoute(routeId, i);
      }
    }`;
code = code.replace(loop1Old, loop1New);

// 4. Update the stream listener loop
// Find: final polylines = _buildStyledPolylines(encodedPolyline); inside the stream listen block
// We need to replace the call in the stream listener.
// Wait, routeIds is accessible in the stream block!
code = code.replace(
  "final polylines = _buildStyledPolylines(encodedPolyline);",
  "final routeIndex = routeIds.indexOf(routeId);\n        final polylines = _buildStyledPolylines(encodedPolyline, routeIndex >= 0 ? routeIndex : 0);"
);

fs.writeFileSync(file, code);
console.log("Patched route colors.");
