class Student {
  final String id;
  final String name;
  final String grade;
  final String schoolId;
  final String parentId;
  final String? photoUrl;

  Student({
    required this.id,
    required this.name,
    required this.grade,
    required this.schoolId,
    required this.parentId,
    this.photoUrl,
  });

  factory Student.fromJson(Map<String, dynamic> json) {
    return Student(
      id: json['id'] as String,
      name: json['name'] as String,
      grade: json['grade'] as String,
      schoolId: json['schoolId'] as String,
      parentId: json['parentId'] as String,
      photoUrl: json['photoUrl'] as String?,
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'grade': grade,
      'schoolId': schoolId,
      'parentId': parentId,
      'photoUrl': photoUrl,
    };
  }
}
