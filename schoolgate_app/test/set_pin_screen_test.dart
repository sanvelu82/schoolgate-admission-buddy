import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/screens/set_pin_screen.dart';

void main() {
  test('rejects easy or mismatched PINs on the phone', () {
    expect(SetPinScreen.localProblem('12345', '12345'), isNotNull);
    expect(SetPinScreen.localProblem('111111', '111111'), isNotNull);
    expect(SetPinScreen.localProblem('123456', '123456'), isNotNull);
    expect(SetPinScreen.localProblem('987654', '987654'), isNotNull);
    expect(SetPinScreen.localProblem('482915', '482916'), isNotNull);
  });

  test('accepts a good PIN typed twice', () {
    expect(SetPinScreen.localProblem('482915', '482915'), isNull);
  });
}
