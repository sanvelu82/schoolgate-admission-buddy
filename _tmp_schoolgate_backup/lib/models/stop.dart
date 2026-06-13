class Stop {
  final String id;
  final String routeId;
  final String name;
  final double latitude;
  final double longitude;
  final int sequenceOrder;
  final String? address;

  Stop({
    required this.id,
    required this.routeId,
    required this.name,
    required this.latitude,
    required this.longitude,
    required this.sequenceOrder,
    this.address,
  });

  factory Stop.fromJson(Map<String, dynamic> json) {
    return Stop(
      id: json['id'] as String,
      routeId: json['routeId'] as String,
      name: json['name'] as String,
      latitude: (json['latitude'] as num).toDouble(),
      longitude: (json['longitude'] as num).toDouble(),
      sequenceOrder: json['sequenceOrder'] as int,
      address: json['address'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'routeId': routeId,
      'name': name,
      'latitude': latitude,
      'longitude': longitude,
      'sequenceOrder': sequenceOrder,
      'address': address,
    };
  }
}
