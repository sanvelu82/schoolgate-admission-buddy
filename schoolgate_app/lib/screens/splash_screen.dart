import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';

class SplashScreen extends StatefulWidget {
  final VoidCallback onFinish;

  const SplashScreen({Key? key, required this.onFinish}) : super(key: key);

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> {
  late VideoPlayerController _controller;
  bool _initialized = false;
  bool _finished = false;
  Timer? _initTimeout;

  @override
  void initState() {
    super.initState();
    // Replicate <StatusBar hidden />
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: []);

    _controller = VideoPlayerController.asset('assets/intro_video.mp4')
      ..initialize().then((_) {
        _initTimeout?.cancel();
        if (!mounted || _finished) return;
        setState(() {
          _initialized = true;
        });
        _controller.setPlaybackSpeed(1.75); // React Native: rate={1.75}
        _controller.setVolume(0.0); // React Native: muted={true}
        _controller.play(); // React Native: paused={false}
      }).catchError((error) {
        debugPrint("Video Error: $error");
        _finishSplash();
      });

    _controller.addListener(_videoListener);

    // Never leave the user stuck on the splash if the video can't load.
    _initTimeout = Timer(const Duration(seconds: 6), () {
      if (!_initialized) _finishSplash();
    });
  }

  void _videoListener() {
    // Check if the video naturally reached its end
    if (_controller.value.isInitialized &&
        !_controller.value.isPlaying &&
        _controller.value.position >= _controller.value.duration &&
        !_finished) {
      _finishSplash();
    }
  }

  void _finishSplash() {
    if (_finished) return;
    _finished = true;
    
    // Restore default status bar
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values);
    widget.onFinish();
  }

  @override
  void dispose() {
    _initTimeout?.cancel();
    _controller.removeListener(_videoListener);
    _controller.dispose();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFFFFFFF),
      body: Stack(
        fit: StackFit.expand,
        children: [
          // LOCAL VIDEO PLAYER
          if (_initialized)
            SizedBox.expand(
              child: FittedBox(
                fit: BoxFit.contain, // React Native: resizeMode="contain"
                child: Transform.scale(
                  scale: 1.15, // Slightly enlarge video ratio
                  child: SizedBox(
                    width: _controller.value.size.width,
                    height: _controller.value.size.height,
                    child: VideoPlayer(_controller),
                  ),
                ),
              ),
            ),

          // BRANDING
          const Positioned(
            bottom: 50,
            left: 0,
            right: 0,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'Powered by',
                  style: TextStyle(
                    fontSize: 10,
                    color: Color(0xFF888888),
                    letterSpacing: 1.0,
                    height: 1.2,
                  ),
                ),
                SizedBox(height: 2),
                Text(
                  'SVV HI - TECH',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w900,
                    color: Color(0xFF002E5D),
                    letterSpacing: 0.5,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
