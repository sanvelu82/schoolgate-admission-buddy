class AuthUser {
  final String id;
  final String name;
  final String email;
  final String role; // parent, driver, teacher, transport_admin
  final DateTime? lastLogin;
  final List<String>? classes;
  final List<String>? sections;
  final String? assignedBusId;
  final String? assignedBusNumber;
  final bool? needsTransport;
  final String? phoneNumber;
  final String? photoUrl; // staff profile photo (Cloudinary)

  AuthUser({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    this.lastLogin,
    this.classes,
    this.sections,
    this.assignedBusId,
    this.assignedBusNumber,
    this.needsTransport,
    this.phoneNumber,
    this.photoUrl,
  });

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id'] as String,
      name: json['name'] as String,
      email: json['email'] as String,
      role: json['role'] as String? ?? 'parent',
      lastLogin: json['lastLogin'] != null ? DateTime.parse(json['lastLogin'] as String) : null,
      classes: (json['classes'] as List<dynamic>?)?.map((e) => e as String).toList(),
      sections: (json['sections'] as List<dynamic>?)?.map((e) => e as String).toList(),
      assignedBusId: json['assignedBusId'] as String?,
      assignedBusNumber: json['assignedBusNumber'] as String?,
      needsTransport: json['needsTransport'] as bool?,
      phoneNumber: json['phoneNumber'] as String?,
      photoUrl: json['photoUrl'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'email': email,
      'role': role,
      'lastLogin': lastLogin?.toIso8601String(),
      if (classes != null) 'classes': classes,
      if (sections != null) 'sections': sections,
      if (assignedBusId != null) 'assignedBusId': assignedBusId,
      if (assignedBusNumber != null) 'assignedBusNumber': assignedBusNumber,
      if (needsTransport != null) 'needsTransport': needsTransport,
      if (phoneNumber != null) 'phoneNumber': phoneNumber,
      if (photoUrl != null) 'photoUrl': photoUrl,
    };
  }
}
