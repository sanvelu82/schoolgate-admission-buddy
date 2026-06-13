class Route {
  final String id;
  final String name;
  final String status;
  final String encodedPolyline;
  final int geometryPointCount;
  final double totalDistanceKm;
  final int totalDurationMin;
  final DateTime createdAt;
  final DateTime? updatedAt;

  Route({
    required this.id,
    required this.name,
    required this.status,
    required this.encodedPolyline,
    required this.geometryPointCount,
    required this.totalDistanceKm,
    required this.totalDurationMin,
    required this.createdAt,
    this.updatedAt,
  });

  factory Route.fromJson(Map<String, dynamic> json) {
    return Route(
      id: json['id'] as String,
      name: json['name'] as String,
      status: json['status'] as String? ?? 'active',
      encodedPolyline: json['encodedPolyline'] as String? ?? '',
      geometryPointCount: json['geometryPointCount'] as int? ?? 0,
      totalDistanceKm: (json['totalDistanceKm'] as num?)?.toDouble() ?? 0.0,
      totalDurationMin: json['totalDurationMin'] as int? ?? 0,
      createdAt: DateTime.parse(json['createdAt'] as String? ?? DateTime.now().toIso8601String()),
      updatedAt: json['updatedAt'] != null ? DateTime.parse(json['updatedAt'] as String) : null,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'status': status,
      'encodedPolyline': encodedPolyline,
      'geometryPointCount': geometryPointCount,
      'totalDistanceKm': totalDistanceKm,
      'totalDurationMin': totalDurationMin,
      'createdAt': createdAt.toIso8601String(),
      'updatedAt': updatedAt?.toIso8601String(),
    };
  }
}
