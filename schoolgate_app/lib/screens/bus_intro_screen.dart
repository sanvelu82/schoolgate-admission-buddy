import 'package:flutter/material.dart';

import '../widgets/bus_drive_intro.dart';
import 'bus_tracking_screen.dart';

/// Whether the Live Track intro has played since the app was opened.
bool globalHasPlayedBusIntro = false;

/// Opens live tracking, with a short drawn intro over it the first time after
/// the app starts (see [BusDriveIntro]).
///
/// Tracking sits below the intro and loads while it plays, so the intro never
/// adds to the waiting time; on a slow connection it simply opens onto
/// tracking's own loading spinner. With the phone's "remove animations"
/// setting there is no intro.
class BusIntroScreen extends StatefulWidget {
  final String? targetStudentId;

  /// Tests only: shown in place of the live tracking screen.
  @visibleForTesting
  final Widget? trackingOverride;

  const BusIntroScreen({super.key, this.targetStudentId, this.trackingOverride});

  @override
  State<BusIntroScreen> createState() => _BusIntroScreenState();
}

enum _Stage { playing, opening, done }

class _BusIntroScreenState extends State<BusIntroScreen> {
  _Stage? _stage;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _stage ??= globalHasPlayedBusIntro || MediaQuery.disableAnimationsOf(context) ? _Stage.done : _Stage.playing;
  }

  void _onReveal() {
    globalHasPlayedBusIntro = true;
    if (mounted) setState(() => _stage = _Stage.opening);
  }

  void _onFinish() {
    if (mounted) setState(() => _stage = _Stage.done);
  }

  @override
  Widget build(BuildContext context) {
    return Stack(
      fit: StackFit.expand,
      children: [
        // Loading but not painted until the intro opens onto it.
        Offstage(
          offstage: _stage == _Stage.playing,
          child: widget.trackingOverride ?? BusTrackingScreen(targetStudentId: widget.targetStudentId),
        ),
        if (_stage != _Stage.done) BusDriveIntro(onReveal: _onReveal, onFinish: _onFinish),
      ],
    );
  }
}
