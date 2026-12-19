import 'dart:convert';
import 'dart:io';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

class ReceiptPdf {
  final String fileName;
  final Uint8List bytes;
  const ReceiptPdf(this.fileName, this.bytes);

  /// Answer of the Cloud Function `getFeeReceiptPdf`.
  factory ReceiptPdf.fromMap(Map<dynamic, dynamic> m) {
    final name = (m['fileName'] ?? '').toString().replaceAll(RegExp(r'[^A-Za-z0-9._-]'), '_');
    return ReceiptPdf(name.endsWith('.pdf') ? name : 'Fee-Receipt.pdf', base64Decode(m['pdf'] as String));
  }
}

enum ReceiptSaved { downloads, shared }

/// Fee receipts. The PDF (with its QR code) is always made on the school server,
/// which first checks that the bill belongs to this parent's child. The phone only
/// shows and saves it.
class ReceiptService {
  static const _channel = MethodChannel('school/receipt');

  static Future<ReceiptPdf> fetch(String billId) async {
    final res = await FirebaseFunctions.instanceFor(region: 'asia-southeast1')
        .httpsCallable('getFeeReceiptPdf', options: HttpsCallableOptions(timeout: const Duration(seconds: 60)))
        .call<Map<dynamic, dynamic>>({'billId': billId});
    return ReceiptPdf.fromMap(res.data);
  }

  /// The receipt as a picture, sharp enough to zoom into.
  static Future<Uint8List> render(ReceiptPdf pdf) async {
    final png = await _channel.invokeMethod<Uint8List>('render', {'pdf': pdf.bytes, 'width': 2400});
    if (png == null) throw StateError('No picture');
    return png;
  }

  /// Saves to the phone's Downloads folder; where that is not possible (Android 9
  /// and older, iPhone) opens the phone's own "save or share" sheet instead.
  static Future<ReceiptSaved> save(ReceiptPdf pdf) async {
    try {
      if (await _channel.invokeMethod<bool>('save', {'pdf': pdf.bytes, 'name': pdf.fileName}) == true) {
        return ReceiptSaved.downloads;
      }
    } on MissingPluginException {
      // iPhone: use the sheet below.
    }
    final file = File('${(await getTemporaryDirectory()).path}/${pdf.fileName}');
    await file.writeAsBytes(pdf.bytes, flush: true);
    await Share.shareXFiles([XFile(file.path, mimeType: 'application/pdf')]);
    return ReceiptSaved.shared;
  }

  static String describeError(Object error) {
    if (error is FirebaseFunctionsException &&
        const {'permission-denied', 'failed-precondition', 'unauthenticated'}.contains(error.code)) {
      return error.message ?? 'Please sign in again to see this receipt.';
    }
    if (error is FirebaseFunctionsException && error.code == 'not-found') {
      return 'This receipt was not found. Please ask the school office.';
    }
    if (error is PlatformException) return 'Could not save the receipt on this phone. Please try again.';
    return 'Could not get the receipt. Check your internet connection and try again.';
  }
}
