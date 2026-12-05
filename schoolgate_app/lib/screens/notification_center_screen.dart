import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../services/notification_center.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';
import 'announcements_screen.dart';

/// Everything this phone has been notified about, newest first. Unread items
/// are bold with a dot; opening one marks it read. Stored on this phone only.
class NotificationCenterScreen extends StatefulWidget {
  const NotificationCenterScreen({super.key});

  @override
  State<NotificationCenterScreen> createState() => _NotificationCenterScreenState();
}

class _TypeStyle {
  final IconData icon;
  final Color color;
  final String label;
  const _TypeStyle(this.icon, this.color, this.label);
}

const _styles = <String, _TypeStyle>{
  'announcement': _TypeStyle(Icons.campaign_rounded, Color(0xFF0284C7), 'Announcement'),
  'homework': _TypeStyle(Icons.menu_book_rounded, Color(0xFF7C3AED), 'Homework'),
  'calendar': _TypeStyle(Icons.calendar_month_rounded, Color(0xFFD97706), 'Calendar'),
  'fee_payment': _TypeStyle(Icons.receipt_long_rounded, Color(0xFF059669), 'Fees'),
  'bus_arrival': _TypeStyle(Icons.directions_bus_rounded, Color(0xFFE11D48), 'Bus'),
  'bus_alert': _TypeStyle(Icons.swap_horiz_rounded, Color(0xFFDC2626), 'Bus alert'),
};
const _fallback = _TypeStyle(Icons.notifications_rounded, Color(0xFF64748B), 'Notification');

class _NotificationCenterScreenState extends State<NotificationCenterScreen> {
  AppPalette get p => context.palette;
  final _center = NotificationCenter.instance;
  final _expanded = <String>{};

  @override
  void initState() {
    super.initState();
    _center.ensureLoaded();
  }

  _TypeStyle _styleOf(String type) => _styles[type] ?? _fallback;

  Future<void> _tap(AppNotification n) async {
    HapticFeedback.selectionClick();
    if (!n.read) await _center.markRead(n.id);
    if (!mounted) return;
    if (n.type == 'announcement') {
      final id = context.read<AuthService>().currentUser?.id;
      final role = context.read<AuthService>().currentUser?.role;
      if (id != null) {
        Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => role == 'parent' ? AnnouncementsScreen(parentId: id) : AnnouncementsScreen(staffId: id),
          ),
        );
        return;
      }
    }
    setState(() => _expanded.contains(n.id) ? _expanded.remove(n.id) : _expanded.add(n.id));
  }

  Future<void> _confirmClear() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Clear all notifications?'),
        content: const Text('This only clears the list on this phone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          TextButton(onPressed: () => Navigator.pop(c, true), child: const Text('Clear all')),
        ],
      ),
    );
    if (ok == true) await _center.clear();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: p.background,
      appBar: ZestTopBar(
        title: 'Notifications',
        trailing: ListenableBuilder(
          listenable: _center,
          builder: (context, _) => PopupMenuButton<String>(
            tooltip: 'More',
            icon: const Icon(Icons.more_vert_rounded),
            color: p.surface,
            onSelected: (v) => v == 'read' ? _center.markAllRead() : _confirmClear(),
            itemBuilder: (_) => [
              PopupMenuItem(value: 'read', enabled: _center.unread > 0, child: const Text('Mark all as read')),
              PopupMenuItem(value: 'clear', enabled: _center.items.isNotEmpty, child: const Text('Clear all')),
            ],
          ),
        ),
      ),
      body: ListenableBuilder(
        listenable: _center,
        builder: (context, _) {
          final items = _center.items;
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
            physics: const BouncingScrollPhysics(),
            children: [
              _inboxCard(),
              const SizedBox(height: 14),
              if (items.isEmpty)
                _empty()
              else ...[
                Padding(
                  padding: const EdgeInsets.only(left: 4, bottom: 10),
                  child: Text(
                    _center.unread > 0 ? '${_center.unread} unread' : 'All caught up',
                    style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: p.textSecondary),
                  ),
                ),
                ..._grouped(items),
                const SizedBox(height: 8),
                Text('Saved on this phone for ${NotificationCenter.keepDays} days.',
                    textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: p.textTertiary)),
              ],
            ],
          );
        },
      ),
    );
  }

  /// Shortcut to the school's announcement inbox (kept on the server for 30 days).
  Widget _inboxCard() {
    final user = context.read<AuthService>().currentUser;
    if (user == null) return const SizedBox.shrink();
    return ZestCard(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      radius: 20,
      onTap: () => Navigator.push(
        context,
        MaterialPageRoute(
          builder: (_) => user.role == 'parent' ? AnnouncementsScreen(parentId: user.id) : AnnouncementsScreen(staffId: user.id),
        ),
      ),
      child: Row(
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: p.accentSoft, borderRadius: BorderRadius.circular(12)),
            child: Icon(Icons.campaign_rounded, color: p.accent),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('School announcements',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: p.textPrimary)),
                Text('Messages from the school office',
                    style: TextStyle(fontSize: 12.5, color: p.textSecondary)),
              ],
            ),
          ),
          Icon(Icons.chevron_right_rounded, color: p.textTertiary),
        ],
      ),
    );
  }

  List<Widget> _grouped(List<AppNotification> list) {
    final out = <Widget>[];
    String? last;
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    for (final n in list) {
      final at = DateTime.fromMillisecondsSinceEpoch(n.receivedAt);
      final day = DateTime(at.year, at.month, at.day);
      final label = day == today
          ? 'Today'
          : day == today.subtract(const Duration(days: 1))
              ? 'Yesterday'
              : DateFormat('EEEE, d MMM').format(day);
      if (label != last) {
        out.add(Padding(
          padding: EdgeInsets.only(top: last == null ? 0 : 10, bottom: 8, left: 4),
          child: Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: p.textTertiary)),
        ));
        last = label;
      }
      out.add(ZestFadeIn(index: out.length, child: _tile(n, at)));
    }
    return out;
  }

  Widget _tile(AppNotification n, DateTime at) {
    final st = _styleOf(n.type);
    final open = _expanded.contains(n.id);
    return Dismissible(
      key: ValueKey(n.id),
      direction: DismissDirection.endToStart,
      onDismissed: (_) => _center.remove(n.id),
      background: Container(
        margin: const EdgeInsets.only(bottom: 10),
        alignment: Alignment.centerRight,
        padding: const EdgeInsets.only(right: 22),
        decoration: BoxDecoration(color: p.dangerSoft, borderRadius: BorderRadius.circular(20)),
        child: Icon(Icons.delete_outline_rounded, color: p.danger),
      ),
      child: ZestPressable(child: GestureDetector(
        onTap: () => _tap(n),
        child: Container(
          margin: const EdgeInsets.only(bottom: 10),
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: n.read ? p.surface : Color.alphaBlend(p.accent.withValues(alpha: 0.07), p.surface),
            borderRadius: BorderRadius.circular(20),
            border: n.read ? null : Border.all(color: p.accent.withValues(alpha: 0.35)),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 42,
                height: 42,
                decoration: BoxDecoration(color: st.color.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(13)),
                child: Icon(st.icon, color: st.color, size: 22),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            n.title,
                            maxLines: open ? 4 : 2,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 15,
                              fontWeight: n.read ? FontWeight.w600 : FontWeight.w800,
                              color: p.textPrimary,
                              height: 1.25,
                            ),
                          ),
                        ),
                        if (!n.read)
                          Container(
                            margin: const EdgeInsets.only(left: 8, top: 4),
                            width: 9,
                            height: 9,
                            decoration: BoxDecoration(color: p.accent, shape: BoxShape.circle),
                          ),
                      ],
                    ),
                    if (n.body.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        n.body,
                        maxLines: open ? null : 2,
                        overflow: open ? TextOverflow.visible : TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 13.5, color: p.textSecondary, height: 1.4),
                      ),
                    ],
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Text(DateFormat('h:mm a').format(at),
                            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: p.textTertiary)),
                        const SizedBox(width: 8),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                          decoration: BoxDecoration(color: st.color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(10)),
                          child: Text(st.label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: st.color)),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      )),
    );
  }

  Widget _empty() => Padding(
        padding: const EdgeInsets.symmetric(vertical: 48, horizontal: 24),
        child: Column(
          children: [
            Icon(Icons.notifications_none_rounded, size: 44, color: p.textTertiary),
            const SizedBox(height: 12),
            Text('No notifications yet', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.textPrimary)),
            const SizedBox(height: 6),
            Text(
              'Notifications you receive or tap will be listed here, so you can read them again later.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13.5, color: p.textSecondary, height: 1.4),
            ),
          ],
        ),
      );
}
