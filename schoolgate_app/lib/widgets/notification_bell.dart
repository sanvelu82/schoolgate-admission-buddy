import 'package:flutter/material.dart';
import '../screens/notification_center_screen.dart';
import '../services/notification_center.dart';
import 'zest.dart';

/// Header bell: shows a dot while there are unread notifications and opens the
/// notification list. [extraDot] lets a screen light it for its own reasons
/// (for example unread school announcements).
class NotificationBell extends StatefulWidget {
  final bool extraDot;
  const NotificationBell({super.key, this.extraDot = false});

  @override
  State<NotificationBell> createState() => _NotificationBellState();
}

class _NotificationBellState extends State<NotificationBell> {
  @override
  void initState() {
    super.initState();
    NotificationCenter.instance.ensureLoaded();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: NotificationCenter.instance,
      builder: (context, _) {
        final unread = NotificationCenter.instance.unread;
        final lit = unread > 0 || widget.extraDot;
        return ZestCircleButton(
          icon: lit ? Icons.notifications_active_rounded : Icons.notifications_none_rounded,
          dot: lit,
          tooltip: unread > 0 ? '$unread unread notification${unread == 1 ? '' : 's'}' : 'Notifications',
          onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const NotificationCenterScreen())),
        );
      },
    );
  }
}
