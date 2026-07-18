class Assignment {
  final String id;
  final String? busId; // For driver: bus assignment
  final String? studentId; // Can be used for both parent and driver
  final String? stopId;
  final String status; // pending, picked_up, dropped_off, submitted, graded
  final String? subject;
  final String? title;
  final String? description;
  final DateTime? dueDate;
  final String? feedback;
  final double? score;

  Assignment({
    required this.id,
    this.busId,
    this.studentId,
    this.stopId,
    required this.status,
    this.subject,
    this.title,
    this.description,
    this.dueDate,
    this.feedback,
    this.score,
  });

  factory Assignment.fromJson(Map<String, dynamic> json) {
    return Assignment(
      id: json['id'] as String,
      busId: json['busId'] as String?,
      studentId: json['studentId'] as String?,
      stopId: json['stopId'] as String?,
      status: json['status'] as String? ?? 'pending',
      subject: json['subject'] as String?,
      title: json['title'] as String?,
      description: json['description'] as String?,
      dueDate: json['dueDate'] != null ? DateTime.parse(json['dueDate'] as String) : null,
      feedback: json['feedback'] as String?,
      score: (json['score'] as num?)?.toDouble(),
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'busId': busId,
      'studentId': studentId,
      'stopId': stopId,
      'status': status,
      'subject': subject,
      'title': title,
      'description': description,
      'dueDate': dueDate?.toIso8601String(),
      'feedback': feedback,
      'score': score,
    };
  }
}
