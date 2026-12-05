import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/services/update_gate.dart';
import 'package:schoolgate_app/utils/photo.dart';

void main() {
  group('update reminders', () {
    test('no update → nothing shown', () {
      expect(decideUpdate(updateAvailable: false, remindersShown: 5).step, UpdateStep.none);
    });

    test('three reminders, then the update is required', () {
      final steps = [for (var shown = 0; shown < 5; shown++) decideUpdate(updateAvailable: true, remindersShown: shown)];
      expect(steps.map((d) => d.step), [
        UpdateStep.remind, UpdateStep.remind, UpdateStep.remind, UpdateStep.required, UpdateStep.required,
      ]);
      expect(steps.take(3).map((d) => d.reminderNumber), [1, 2, 3]);
    });
  });

  group('photo thumbnails', () {
    const url = 'https://res.cloudinary.com/demo/image/upload/v1784216327/schoolgate/students/2027002_student.jpg';

    test('asks Cloudinary for a small face-cropped square', () {
      expect(thumbUrl(url, 192),
          'https://res.cloudinary.com/demo/image/upload/c_fill,g_face,w_192,h_192,q_auto,f_auto/v1784216327/schoolgate/students/2027002_student.jpg');
    });

    test('leaves other hosts and already-transformed URLs alone', () {
      expect(thumbUrl('https://example.com/a.jpg', 96), 'https://example.com/a.jpg');
      const t = 'https://res.cloudinary.com/demo/image/upload/w_100,h_100/v1/a.jpg';
      expect(thumbUrl(t, 96), t);
    });

    test('rounds sizes up to shared buckets', () {
      expect(photoBucket(44, 2.625), 192); // 116px → 192
      expect(photoBucket(30, 3), 96);
      expect(photoBucket(84, 3), 320);
      expect(photoBucket(200, 3), 320); // capped
    });
  });
}
