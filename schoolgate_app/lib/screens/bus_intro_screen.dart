import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';

import 'bus_tracking_screen.dart'; // We will create this next

bool globalHasPlayedBusIntro = false;

class BusIntroScreen extends StatefulWidget {
  final String? targetStudentId;
  const BusIntroScreen({Key? key, this.targetStudentId}) : super(key: key);

  @override
  State<BusIntroScreen> createState() => _BusIntroScreenState();
}

class _BusIntroScreenState extends State<BusIntroScreen> {
  VideoPlayerController? _videoController;
  VideoPlayerController get _controller => _videoController!;
  bool _initialized = false;
  Timer? _initTimeout;
  bool _routed = false;

  // React Native: EARLY_END_TIME = 2.6;
  static const double earlyEndTime = 2.6;

  @override
  void initState() {
    super.initState();
    if (globalHasPlayedBusIntro) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _finishIntro();
      });
      return;
    }
    // React Native: <StatusBar hidden />
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: []);

    _videoController = VideoPlayerController.asset('assets/bus_intro.mp4')
      ..initialize().then((_) {
        _initTimeout?.cancel();
        if (!mounted || _routed) return;
        setState(() => _initialized = true);
        _controller.setVolume(0.0); // React Native: muted={true}
        _controller.play();
      }).catchError((error) {
        debugPrint("Bus Intro Video Error: $error");
        _finishIntro();
      });

    _controller.addListener(_videoListener);

    // If the intro video can't load, go straight to tracking.
    _initTimeout = Timer(const Duration(seconds: 4), () {
      if (!_initialized) _finishIntro();
    });
  }

  void _videoListener() {
    if (!_initialized || _routed) return;
    
    // Check if current time crossed early end time
    if (_controller.value.position.inMilliseconds >= (earlyEndTime * 1000)) {
       _finishIntro();
    } else if (!_controller.value.isPlaying && _controller.value.position >= _controller.value.duration) {
       _finishIntro();
    }
  }

  void _finishIntro() {
    if (_routed || !mounted) return;
    _routed = true;
    globalHasPlayedBusIntro = true;
    // Restore default status bar
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values);
    Navigator.pushReplacement(
      context,
      MaterialPageRoute(builder: (context) => BusTrackingScreen(targetStudentId: widget.targetStudentId)),
    );
  }

  @override
  void dispose() {
    _initTimeout?.cancel();
    final controller = _videoController;
    if (controller != null) {
      controller.removeListener(_videoListener);
      controller.dispose();
    }
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: Stack(
        children: [
          if (_initialized)
            Align(
              alignment: Alignment.centerLeft,
              child: FittedBox(
                fit: BoxFit.contain, // No zoom — natural video size
                alignment: Alignment.centerLeft,
                child: Transform.scale(
                  scale: 1.08, // Slightly enlarged — not zoomed
                  alignment: Alignment.centerLeft,
                  child: SizedBox(
                    width: _controller.value.size.width,
                    height: _controller.value.size.height,
                    child: VideoPlayer(_controller),
                  ),
                ),
              ),
            ),
          
          // topBlur: LinearGradient overlay
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: 80,
            child: IgnorePointer(
              child: Container(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Colors.white, Colors.white.withOpacity(0.0)],
                  ),
                ),
              ),
            ),
          ),
          
          // brightnessOverlay
          Positioned.fill(
            child: IgnorePointer(
              child: Container(
                color: Colors.white.withOpacity(0.05),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
