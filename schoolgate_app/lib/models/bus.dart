class Bus {
  final String id;
  final String registrationNumber;
  final String routeId;
  final String driverId;
  final String status;
  final String? currentLocation;

  Bus({
    required this.id,
    required this.registrationNumber,
    required this.routeId,
    required this.driverId,
    required this.status,
    this.currentLocation,
  });

  factory Bus.fromJson(Map<String, dynamic> json) {
    return Bus(
      id: json['id'] as String,
      registrationNumber: json['registrationNumber'] as String,
      routeId: json['routeId'] as String,
      driverId: json['driverId'] as String,
      status: json['status'] as String? ?? 'active',
      currentLocation: json['currentLocation'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'registrationNumber': registrationNumber,
      'routeId': routeId,
      'driverId': driverId,
      'status': status,
      'currentLocation': currentLocation,
    };
  }
}
