/// What is printed on the front of the school's parent ID card. Same fields and same rules as
/// the website's card (src/components/id-cards/PrintIdCardModal.tsx), read from the children's
/// records, so the card in the app and the printed card always say the same.
class ParentCardPerson {
  final String relation; // Father | Mother
  final String name;
  final String email;
  final String photoUrl;
  const ParentCardPerson({required this.relation, required this.name, this.email = '', this.photoUrl = ''});

  String get gender => relation == 'Father' ? 'M' : 'F';

  Map<String, dynamic> toJson() => {'relation': relation, 'name': name, 'email': email, 'photoUrl': photoUrl};
  factory ParentCardPerson.fromJson(Map<String, dynamic> j) => ParentCardPerson(
        relation: '${j['relation'] ?? 'Father'}',
        name: '${j['name'] ?? ''}',
        email: '${j['email'] ?? ''}',
        photoUrl: '${j['photoUrl'] ?? ''}',
      );
}

class ParentCard {
  /// The number in the QR code, e.g. SVVP0001.
  final String parentId;
  final String phone;
  final String address;
  final int expiryYear;

  /// Parents who can show the card: those with a photo, as on the website.
  final List<ParentCardPerson> people;

  const ParentCard({required this.parentId, required this.phone, required this.address, required this.expiryYear, required this.people});

  Map<String, dynamic> toJson() => {
        'parentId': parentId,
        'phone': phone,
        'address': address,
        'expiryYear': expiryYear,
        'people': [for (final p in people) p.toJson()],
      };

  static ParentCard? fromJson(Object? j) {
    if (j is! Map || '${j['parentId'] ?? ''}'.isEmpty) return null;
    return ParentCard(
      parentId: '${j['parentId']}',
      phone: '${j['phone'] ?? ''}',
      address: '${j['address'] ?? ''}',
      expiryYear: (j['expiryYear'] as num?)?.toInt() ?? 0,
      people: [for (final p in (j['people'] as List? ?? const [])) ParentCardPerson.fromJson(Map<String, dynamic>.from(p as Map))],
    );
  }

  /// null when the school has not given this family a parent number yet.
  static ParentCard? fromStudents(List<Map<String, dynamic>> students, {String? ownNumber, required DateTime now}) {
    String f(Map<String, dynamic> s, String key) => '${s[key] ?? ''}'.trim();

    final numbered = students.where((s) => f(s, 'parentIdNumber').isNotEmpty).toList();
    if (numbered.isEmpty) return null;
    // Brothers and sisters normally share one number; if not, prefer the parent's own.
    final own = numbered.where((s) => f(s, 'parentIdNumber') == ownNumber).toList();
    final number = f((own.isEmpty ? numbered : own).first, 'parentIdNumber');
    final family = numbered.where((s) => f(s, 'parentIdNumber') == number).toList();
    String first(String key) => family.map((s) => f(s, key)).firstWhere((v) => v.isNotEmpty, orElse: () => '');

    final all = [
      for (final (relation, key) in const [('Father', 'father'), ('Mother', 'mother')])
        ParentCardPerson(relation: relation, name: first('${key}Name'), email: first('${key}Email'), photoUrl: first('${key}Photo')),
    ].where((p) => p.name.isNotEmpty || p.photoUrl.isNotEmpty).toList();
    final withPhoto = all.where((p) => p.photoUrl.isNotEmpty).toList();

    final home = family.firstWhere((s) => f(s, 'street').isNotEmpty || f(s, 'cityVillage').isNotEmpty, orElse: () => family.first);
    final fatherMobile = first('fatherMobile');
    return ParentCard(
      parentId: number,
      phone: fatherMobile.isNotEmpty ? fatherMobile : first('motherMobile'),
      address: [
        for (final k in const ['doorNumber', 'street', 'areaLocality', 'cityVillage', 'district', 'state', 'pincode']) f(home, k),
      ].where((v) => v.isNotEmpty).join(', '),
      // Valid until the youngest child finishes.
      expiryYear: family.map((s) => _expiryYear(f(s, 'completionYear'), f(s, 'registrationNumber'), now)).reduce((a, b) => a > b ? a : b),
      people: withPhoto.isNotEmpty ? withPhoto : all,
    );
  }

  static int _expiryYear(String completionYear, String registrationNumber, DateTime now) {
    final year = int.tryParse(completionYear);
    if (year != null && year > 0) return year < 100 ? 2000 + year : year;
    if (registrationNumber.length >= 4) {
      final yy = int.tryParse(registrationNumber.substring(2, 4));
      if (yy != null) return 2000 + yy;
    }
    return now.year + 1;
  }
}
