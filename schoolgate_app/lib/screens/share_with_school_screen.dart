import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import '../models/parent_feedback.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

/// "Share with School": parents send feedback, requests or ideas to the
/// office, and see whether the office has seen or resolved them.
class ShareWithSchoolScreen extends StatefulWidget {
  final String parentId;
  final String parentName;
  final String parentPhone;
  final List<FeedbackChild> children;

  const ShareWithSchoolScreen({
    super.key,
    required this.parentId,
    required this.parentName,
    required this.parentPhone,
    required this.children,
  });

  @override
  State<ShareWithSchoolScreen> createState() => _ShareWithSchoolScreenState();
}

class _ShareWithSchoolScreenState extends State<ShareWithSchoolScreen> {
  AppPalette get p => context.palette;
  late final Stream<List<ParentFeedback>> _stream = watchMyFeedback(widget.parentId);

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: p.background,
      appBar: const ZestTopBar(title: 'Share with School'),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _compose,
        icon: const Icon(Icons.edit_rounded),
        label: const Text('New message', style: TextStyle(fontWeight: FontWeight.w700)),
      ),
      body: StreamBuilder<List<ParentFeedback>>(
        stream: _stream,
        builder: (context, snap) {
          final list = snap.data;
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 110),
            physics: const BouncingScrollPhysics(),
            children: [
              _intro(),
              const SizedBox(height: 22),
              if (snap.hasError)
                _note('Could not load your messages. Please check your internet.')
              else if (list == null)
                const ZestSkeletonList(count: 2, itemHeight: 110, padding: EdgeInsets.zero)
              else if (list.isEmpty)
                _note('You have not sent any messages yet.\nTap “New message” to write to the school.')
              else ...[
                Padding(
                  padding: const EdgeInsets.only(left: 4, bottom: 10),
                  child: Text('Your messages',
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.textPrimary)),
                ),
                for (final e in list.asMap().entries) ZestFadeIn(index: e.key, child: _card(e.value)),
                const SizedBox(height: 6),
                Text('Messages are kept for $feedbackKeepDays days.',
                    textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: p.textTertiary)),
              ],
            ],
          );
        },
      ),
    );
  }

  Widget _intro() => Container(
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(24),
          gradient: LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [p.accent, Color.lerp(p.accent, const Color(0xFF3B2FB8), 0.45)!],
          ),
        ),
        child: Row(
          children: [
            Container(
              width: 50,
              height: 50,
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.18), borderRadius: BorderRadius.circular(16)),
              child: const Icon(Icons.forum_rounded, color: Colors.white, size: 26),
            ),
            const SizedBox(width: 14),
            const Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('We are here to listen',
                      style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: Colors.white)),
                  SizedBox(height: 4),
                  Text('Share feedback, a request or an idea. The school office will read it and get back to you.',
                      style: TextStyle(fontSize: 13, color: Color(0xE6FFFFFF), height: 1.4)),
                ],
              ),
            ),
          ],
        ),
      );

  Widget _note(String text) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 28),
        child: Column(
          children: [
            Icon(Icons.mark_chat_unread_outlined, size: 40, color: p.textTertiary),
            const SizedBox(height: 10),
            Text(text, textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: p.textSecondary, height: 1.45)),
          ],
        ),
      );

  Widget _card(ParentFeedback f) {
    final t = feedbackTopic(f.topic);
    final (Color sc, IconData si) = switch (f.status) {
      'resolved' => (p.success, Icons.check_circle_rounded),
      'seen' => (p.accent, Icons.done_all_rounded),
      _ => (p.textTertiary, Icons.schedule_send_rounded),
    };
    final now = DateTime.now();
    final sameDay = f.createdAt.year == now.year && f.createdAt.month == now.month && f.createdAt.day == now.day;
    final when = sameDay ? 'Today, ${DateFormat('h:mm a').format(f.createdAt)}' : DateFormat('d MMM, h:mm a').format(f.createdAt);

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(20)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                decoration: BoxDecoration(color: t.color.withValues(alpha: 0.13), borderRadius: BorderRadius.circular(10)),
                child: Text('${t.emoji} ${t.label}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: t.color)),
              ),
              if (f.studentName.isNotEmpty) ...[
                const SizedBox(width: 8),
                Flexible(
                  child: Text(f.studentName,
                      maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12.5, color: p.textSecondary, fontWeight: FontWeight.w600)),
                ),
              ],
              const Spacer(),
              Text(when, style: TextStyle(fontSize: 11.5, color: p.textTertiary, fontWeight: FontWeight.w600)),
            ],
          ),
          const SizedBox(height: 10),
          Text(f.message, style: TextStyle(fontSize: 14.5, color: p.textPrimary, height: 1.45)),
          const SizedBox(height: 10),
          Row(
            children: [
              Icon(si, size: 16, color: sc),
              const SizedBox(width: 5),
              Text(f.statusLabel, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: sc)),
            ],
          ),
        ],
      ),
    );
  }

  Future<void> _compose() async {
    HapticFeedback.selectionClick();
    final sent = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: p.background,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
      builder: (_) => _ComposeSheet(
        parentId: widget.parentId,
        parentName: widget.parentName,
        parentPhone: widget.parentPhone,
        children: widget.children,
      ),
    );
    if (sent == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
        content: Text('Thank you! Your message has been sent to the school.'),
      ));
    }
  }
}

class _ComposeSheet extends StatefulWidget {
  final String parentId;
  final String parentName;
  final String parentPhone;
  final List<FeedbackChild> children;
  const _ComposeSheet({required this.parentId, required this.parentName, required this.parentPhone, required this.children});

  @override
  State<_ComposeSheet> createState() => _ComposeSheetState();
}

class _ComposeSheetState extends State<_ComposeSheet> {
  final _text = TextEditingController();
  String? _topic;
  late FeedbackChild? _child = widget.children.isNotEmpty ? widget.children.first : null;
  bool _sending = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _text.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  bool get _ready => _topic != null && _text.text.trim().length >= 5 && !_sending;

  Future<void> _send() async {
    if (!_ready) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await sendParentFeedback(
        parentId: widget.parentId,
        parentName: widget.parentName,
        parentPhone: widget.parentPhone,
        child: _child,
        topic: _topic!,
        message: _text.text,
      ).timeout(const Duration(seconds: 20));
      if (mounted) Navigator.pop(context, true);
    } catch (_) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = 'Could not send. Please check your internet and try again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    Widget label(String s) => Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Text(s, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: p.textPrimary)),
        );

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Center(
              child: Container(
                width: 40,
                height: 4,
                decoration: BoxDecoration(color: p.border, borderRadius: BorderRadius.circular(2)),
              ),
            ),
            const SizedBox(height: 16),
            Text('Write to the school', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: p.textPrimary)),
            const SizedBox(height: 4),
            Text('Your name and your child’s class are shared with the office, so they can reply.',
                style: TextStyle(fontSize: 13, color: p.textSecondary, height: 1.4)),
            const SizedBox(height: 20),
            if (widget.children.length > 1) ...[
              label('About'),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final c in widget.children)
                    _chip(
                      p,
                      '${c.name.split(' ').first} · ${c.className}${c.section.isNotEmpty ? '-${c.section}' : ''}',
                      _child?.id == c.id,
                      p.accent,
                      () => setState(() => _child = c),
                    ),
                ],
              ),
              const SizedBox(height: 20),
            ],
            label('Topic'),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final t in feedbackTopics)
                  _chip(p, '${t.emoji} ${t.label}', _topic == t.key, t.color, () => setState(() => _topic = t.key)),
              ],
            ),
            const SizedBox(height: 20),
            label('Message'),
            TextField(
              controller: _text,
              minLines: 4,
              maxLines: 8,
              maxLength: feedbackMaxLength,
              textCapitalization: TextCapitalization.sentences,
              style: TextStyle(fontSize: 15, color: p.textPrimary, height: 1.4),
              decoration: InputDecoration(
                hintText: 'Write your message here…',
                filled: true,
                fillColor: p.surface,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide.none),
                focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: p.accent, width: 1.5)),
                contentPadding: const EdgeInsets.all(14),
              ),
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Text(_error!, style: TextStyle(color: p.danger, fontSize: 13, fontWeight: FontWeight.w600)),
              ),
            const SizedBox(height: 4),
            SizedBox(
              width: double.infinity,
              height: 52,
              child: FilledButton.icon(
                onPressed: _ready ? _send : null,
                icon: _sending
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.send_rounded),
                label: Text(_sending ? 'Sending…' : 'Send to school', style: const TextStyle(fontWeight: FontWeight.w700)),
              ),
            ),
            if (_topic == null)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Center(child: Text('Choose a topic to continue', style: TextStyle(fontSize: 12, color: p.textTertiary))),
              ),
          ],
        ),
      ),
    );
  }

  Widget _chip(AppPalette p, String text, bool on, Color color, VoidCallback onTap) => GestureDetector(
        onTap: () {
          HapticFeedback.selectionClick();
          onTap();
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
          decoration: BoxDecoration(
            color: on ? color.withValues(alpha: 0.14) : p.surface,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: on ? color : Colors.transparent, width: 1.4),
          ),
          child: Text(text,
              style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: on ? color : p.textSecondary)),
        ),
      );
}
