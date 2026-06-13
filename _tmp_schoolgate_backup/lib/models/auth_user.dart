class AuthUser {
  final String id;
  final String name;
  final String email;
  final String role; // parent, driver
  final DateTime? lastLogin;

  AuthUser({
    required this.id,
    required this.name,
    required this.email,
    required this.role,
    this.lastLogin,
  });

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id'] as String,
      name: json['name'] as String,
      email: json['email'] as String,
      role: json['role'] as String? ?? 'parent',
      lastLogin: json['lastLogin'] != null ? DateTime.parse(json['lastLogin'] as String) : null,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'email': email,
      'role': role,
      'lastLogin': lastLogin?.toIso8601String(),
    };
  }
}
