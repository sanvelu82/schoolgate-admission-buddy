class ExamMark {
  final String id;
  final String studentId;
  final String className;
  final String section;
  final String subject;
  final double score;
  final double maxScore;
  final String title;
  final DateTime date;
  final String teacherId;

  ExamMark({
    required this.id,
    required this.studentId,
    required this.className,
    required this.section,
    required this.subject,
    required this.score,
    required this.maxScore,
    required this.title,
    required this.date,
    required this.teacherId,
  });

  factory ExamMark.fromJson(Map<String, dynamic> json, String documentId) {
    return ExamMark(
      id: documentId,
      studentId: json['studentId'] as String? ?? '',
      className: json['className'] as String? ?? '',
      section: json['section'] as String? ?? '',
      subject: json['subject'] as String? ?? '',
      score: (json['score'] as num?)?.toDouble() ?? 0.0,
      maxScore: (json['maxScore'] as num?)?.toDouble() ?? 100.0,
      title: json['title'] as String? ?? '',
      date: json['date'] != null ? DateTime.parse(json['date'] as String) : DateTime.now(),
      teacherId: json['teacherId'] as String? ?? '',
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'studentId': studentId,
      'className': className,
      'section': section,
      'subject': subject,
      'score': score,
      'maxScore': maxScore,
      'title': title,
      'date': date.toIso8601String(),
      'teacherId': teacherId,
    };
  }
}
