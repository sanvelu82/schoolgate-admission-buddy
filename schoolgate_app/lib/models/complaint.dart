class Complaint {
  final String id;
  final String title;
  final String description;
  final String classSection;
  final String parentId;
  final DateTime timestamp;

  Complaint({
    required this.id,
    required this.title,
    required this.description,
    required this.classSection,
    required this.parentId,
    required this.timestamp,
  });
}
