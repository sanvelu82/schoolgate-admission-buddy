import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:schoolgate_app/services/receipt_service.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('reads the PDF from the server answer and keeps the file name safe', () {
    final pdf = ReceiptPdf.fromMap({'fileName': 'Fee-Receipt-BL-0101.pdf', 'pdf': base64Encode(utf8.encode('%PDF-x'))});
    expect(pdf.fileName, 'Fee-Receipt-BL-0101.pdf');
    expect(utf8.decode(pdf.bytes), '%PDF-x');
    expect(ReceiptPdf.fromMap({'fileName': '../../a b.pdf', 'pdf': ''}).fileName, '.._.._a_b.pdf');
    expect(ReceiptPdf.fromMap({'pdf': ''}).fileName, 'Fee-Receipt.pdf');
  });

  test('saves through the phone and reports where it went', () async {
    final calls = <MethodCall>[];
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(const MethodChannel('school/receipt'), (call) async {
      calls.add(call);
      return true;
    });
    final saved = await ReceiptService.save(ReceiptPdf('a.pdf', Uint8List.fromList([1, 2])));
    expect(saved, ReceiptSaved.downloads);
    expect(calls.single.method, 'save');
    expect((calls.single.arguments as Map)['name'], 'a.pdf');
  });

  test('tells the parent what went wrong', () {
    String say(String code, String message) =>
        ReceiptService.describeError(FirebaseFunctionsException(code: code, message: message));
    expect(say('permission-denied', 'Please sign in again to see this receipt.'), contains('sign in'));
    expect(say('not-found', 'NOT_FOUND'), contains('school office'));
    expect(say('internal', 'INTERNAL'), contains('internet'));
    expect(ReceiptService.describeError(PlatformException(code: 'receipt-failed')), contains('save'));
  });
}
