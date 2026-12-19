import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../services/receipt_service.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

void _tell(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));
}

Future<void> _saveAndTell(BuildContext context, Future<ReceiptPdf> Function() pdf) async {
  try {
    final saved = await ReceiptService.save(await pdf());
    if (context.mounted && saved == ReceiptSaved.downloads) _tell(context, 'Receipt saved in your Downloads folder.');
  } catch (e) {
    debugPrint('Receipt download failed: $e');
    if (context.mounted) _tell(context, ReceiptService.describeError(e));
  }
}

/// "View receipt" and "Download" under a payment.
class ReceiptButtons extends StatefulWidget {
  final String billId;
  final String title;
  const ReceiptButtons({super.key, required this.billId, required this.title});

  @override
  State<ReceiptButtons> createState() => _ReceiptButtonsState();
}

class _ReceiptButtonsState extends State<ReceiptButtons> {
  bool _saving = false;

  Future<void> _download() async {
    setState(() => _saving = true);
    await _saveAndTell(context, () => ReceiptService.fetch(widget.billId));
    if (mounted) setState(() => _saving = false);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    Widget button({required String label, required IconData icon, required VoidCallback? onPressed, bool busy = false}) => Expanded(
          child: TextButton.icon(
            onPressed: onPressed,
            style: TextButton.styleFrom(
              foregroundColor: p.accent,
              backgroundColor: p.accent.withValues(alpha: 0.10),
              minimumSize: const Size.fromHeight(44),
              padding: const EdgeInsets.symmetric(horizontal: 8),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(13)),
              textStyle: const TextStyle(fontFamily: 'GeneralSans', fontSize: 13.5, fontWeight: FontWeight.w600),
            ),
            icon: busy
                ? SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: p.accent))
                : Icon(icon, size: 18),
            label: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
        );
    return Row(
      children: [
        button(
          label: 'View receipt',
          icon: Icons.visibility_rounded,
          onPressed: () => Navigator.of(context).push(
            MaterialPageRoute(builder: (_) => ReceiptScreen(billId: widget.billId, title: widget.title)),
          ),
        ),
        const SizedBox(width: 10),
        button(
          label: _saving ? 'Saving...' : 'Download',
          icon: Icons.download_rounded,
          busy: _saving,
          onPressed: _saving ? null : _download,
        ),
      ],
    );
  }
}

/// One fee receipt, as made by the school server. Pinch to zoom.
class ReceiptScreen extends StatefulWidget {
  final String billId;
  final String title;
  const ReceiptScreen({super.key, required this.billId, required this.title});

  @override
  State<ReceiptScreen> createState() => _ReceiptScreenState();
}

class _ReceiptScreenState extends State<ReceiptScreen> {
  late Future<(ReceiptPdf, Uint8List)> _receipt = _load();
  bool _saving = false;

  Future<(ReceiptPdf, Uint8List)> _load() async {
    final pdf = await ReceiptService.fetch(widget.billId);
    return (pdf, await ReceiptService.render(pdf));
  }

  Future<void> _download(ReceiptPdf pdf) async {
    setState(() => _saving = true);
    await _saveAndTell(context, () async => pdf);
    if (mounted) setState(() => _saving = false);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Scaffold(
      backgroundColor: p.background,
      appBar: ZestTopBar(title: widget.title),
      body: SafeArea(
        top: false,
        child: FutureBuilder<(ReceiptPdf, Uint8List)>(
          future: _receipt,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) {
              return Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(color: p.accent),
                    const SizedBox(height: 16),
                    Text('Getting your receipt...', style: TextStyle(color: p.textSecondary, fontSize: 14)),
                  ],
                ),
              );
            }
            if (snap.hasError) {
              debugPrint('Receipt failed: ${snap.error}');
              return ZestEmptyState(
                icon: Icons.receipt_long_rounded,
                title: 'Receipt not available',
                message: ReceiptService.describeError(snap.error!),
                action: ZestPillButton(
                  label: 'Try again',
                  icon: Icons.refresh_rounded,
                  expand: false,
                  onPressed: () => setState(() {
                    _receipt = _load();
                  }),
                ),
              );
            }
            final (pdf, picture) = snap.data!;
            return Column(
              children: [
                Expanded(
                  child: InteractiveViewer(
                    maxScale: 6,
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                        child: Image.memory(picture, filterQuality: FilterQuality.medium, semanticLabel: 'Fee receipt'),
                      ),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
                  child: Column(
                    children: [
                      Text('Pinch to zoom, or turn your phone sideways', style: TextStyle(color: p.textTertiary, fontSize: 12.5)),
                      const SizedBox(height: 12),
                      ZestPillButton(
                        label: 'Download',
                        icon: Icons.download_rounded,
                        loading: _saving,
                        onPressed: () => _download(pdf),
                      ),
                    ],
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}
