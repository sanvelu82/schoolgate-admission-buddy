import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../models/school_announcement.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

/// Announcements inbox for parents (pass [parentId]) or teachers/principal
/// (pass [staffId]). Opening it marks everything as read.
class AnnouncementsScreen extends StatefulWidget {
  final String? parentId;
  final String? staffId;
  final bool embedded; // inside the teacher home (has its own top bar)

  const AnnouncementsScreen({super.key, this.parentId, this.staffId, this.embedded = false});

  @override
  State<AnnouncementsScreen> createState() => _AnnouncementsScreenState();
}

class _AnnouncementsScreenState extends State<AnnouncementsScreen> {
  AppPalette get p => context.palette;
  late final Stream<List<SchoolAnnouncement>> _stream;
  DateTime? _seenBefore; // what was unread when the screen opened stays highlighted
  String _filter = 'all';

  String get _userKey => widget.parentId ?? widget.staffId ?? '';

  @override
  void initState() {
    super.initState();
    _stream = watchAnnouncements(parentId: widget.parentId, staffId: widget.staffId);
    announcementsLastSeen(_userKey).then((t) {
      if (mounted) setState(() => _seenBefore = t ?? DateTime.fromMillisecondsSinceEpoch(0));
      markAnnouncementsSeen(_userKey);
    });
  }

  @override
  Widget build(BuildContext context) {
    final body = StreamBuilder<List<SchoolAnnouncement>>(
      stream: _stream,
      builder: (context, snap) {
        if (snap.hasError) return _empty(Icons.cloud_off_rounded, 'Could not load announcements.\nPlease try again later.');
        if (!snap.hasData) return const ZestSkeletonList(count: 3, itemHeight: 96, padding: EdgeInsets.fromLTRB(16, 16, 16, 0));
        final all = snap.data!;
        if (all.isEmpty) return _empty(Icons.campaign_outlined, 'No announcements yet.\nMessages from the school will appear here.');
        final used = {for (final a in all) a.category};
        final shown = _filter == 'all' ? all : all.where((a) => a.category == _filter).toList();
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          physics: const BouncingScrollPhysics(),
          children: [
            if (used.length > 1) ...[
              SizedBox(
                height: 36,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  children: [
                    _filterChip('all', 'All', null),
                    ...announcementCategories.entries
                        .where((e) => used.contains(e.key))
                        .map((e) => _filterChip(e.key, '${e.value.emoji} ${e.value.label}', e.value.color)),
                  ],
                ),
              ),
              const SizedBox(height: 12),
            ],
            ..._grouped(shown),
            const SizedBox(height: 8),
            Text('Announcements are kept for $announcementKeepDays days.',
                textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: p.textTertiary)),
          ],
        );
      },
    );

    if (widget.embedded) return body;
    return Scaffold(
      backgroundColor: p.background,
      appBar: const ZestTopBar(title: 'Announcements'),
      body: body,
    );
  }

  Widget _filterChip(String key, String label, Color? color) {
    final on = _filter == key;
    return Padding(
      padding: const EdgeInsets.only(right: 8),
      child: ChoiceChip(
        label: Text(label),
        selected: on,
        showCheckmark: false,
        onSelected: (_) => setState(() => _filter = key),
        labelStyle: TextStyle(
          fontWeight: FontWeight.w700,
          fontSize: 12.5,
          color: on ? p.onAccent : p.textSecondary,
        ),
        selectedColor: color ?? p.accent,
        backgroundColor: p.surface,
        side: BorderSide.none,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      ),
    );
  }

  List<Widget> _grouped(List<SchoolAnnouncement> list) {
    final out = <Widget>[];
    String? lastLabel;
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    for (final a in list) {
      final day = DateTime(a.createdAt.year, a.createdAt.month, a.createdAt.day);
      final label = day == today
          ? 'Today'
          : day == today.subtract(const Duration(days: 1))
              ? 'Yesterday'
              : DateFormat('EEEE, d MMM').format(day);
      if (label != lastLabel) {
        out.add(Padding(
          padding: EdgeInsets.only(top: lastLabel == null ? 0 : 10, bottom: 8, left: 4),
          child: Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: p.textSecondary)),
        ));
        lastLabel = label;
      }
      out.add(ZestFadeIn(index: out.length, child: _card(a)));
    }
    return out;
  }

  Widget _card(SchoolAnnouncement a) {
    final c = a.info.color;
    final isNew = _seenBefore != null && a.createdAt.isAfter(_seenBefore!);
    final urgent = a.category == 'urgent';
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: p.surface,
        borderRadius: BorderRadius.circular(20),
        border: urgent ? Border.all(color: c.withValues(alpha: 0.5), width: 1.5) : null,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 42,
            height: 42,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: c.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(13)),
            child: Text(a.info.emoji, style: const TextStyle(fontSize: 20)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(a.title,
                          style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: p.textPrimary, height: 1.25)),
                    ),
                    if (isNew)
                      Container(
                        margin: const EdgeInsets.only(left: 8),
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                        decoration: BoxDecoration(color: p.accent, borderRadius: BorderRadius.circular(10)),
                        child: Text('NEW', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: p.onAccent)),
                      ),
                  ],
                ),
                const SizedBox(height: 6),
                SelectableText(a.message, style: TextStyle(fontSize: 14, color: p.textSecondary, height: 1.45)),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Text(DateFormat('h:mm a').format(a.createdAt),
                        style: TextStyle(fontSize: 12, color: p.textTertiary, fontWeight: FontWeight.w600)),
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: c.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(10)),
                      child: Text(a.info.label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: c)),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _empty(IconData icon, String text) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 40, color: p.textTertiary),
              const SizedBox(height: 12),
              Text(text, textAlign: TextAlign.center, style: TextStyle(color: p.textSecondary, fontSize: 14, height: 1.4)),
            ],
          ),
        ),
      );
}
