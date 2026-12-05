import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// App intro, drawn in code (no video file): the school bus drives in along
/// the road, the logo pops in, then the name and tagline. About 3 seconds,
/// tap to skip. Same API as before, so main.dart is unchanged.
class SplashScreen extends StatefulWidget {
  final VoidCallback onFinish;

  const SplashScreen({Key? key, required this.onFinish}) : super(key: key);

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  static const _total = Duration(milliseconds: 3200);
  static const _navy = Color(0xFF1A1740);
  static const _violet = Color(0xFF6E5DEF);

  late final AnimationController _c = AnimationController(vsync: this, duration: _total);
  bool _finished = false;

  Animation<double> _iv(double a, double b, [Curve curve = Curves.easeOutCubic]) =>
      CurvedAnimation(parent: _c, curve: Interval(a, b, curve: curve));

  late final _bus = _iv(0.0, 0.5, Curves.easeOutQuart);
  late final _logo = _iv(0.38, 0.62, Curves.easeOutBack);
  late final _name = _iv(0.55, 0.78);
  late final _tag = _iv(0.68, 0.9);
  late final _foot = _iv(0.8, 1.0);

  @override
  void initState() {
    super.initState();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: []);
    _c.forward().whenComplete(() => Future.delayed(const Duration(milliseconds: 250), _finish));
  }

  void _finish() {
    if (_finished || !mounted) return;
    _finished = true;
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values);
    widget.onFinish();
  }

  @override
  void dispose() {
    _c.dispose();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final roadY = size.height * 0.64;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: _finish,
      child: Scaffold(
        backgroundColor: _navy,
        body: AnimatedBuilder(
          animation: _c,
          builder: (context, _) {
            final busX = (-1 + _bus.value) * size.width * 0.9 + size.width * 0.5 - 90;
            return Stack(
              fit: StackFit.expand,
              children: [
                const DecoratedBox(
                  decoration: BoxDecoration(
                    gradient: LinearGradient(
                      begin: Alignment.topCenter,
                      end: Alignment.bottomCenter,
                      colors: [Color(0xFF2B2670), _navy],
                    ),
                  ),
                ),
                // Logo
                Positioned(
                  top: size.height * 0.15,
                  left: 0,
                  right: 0,
                  child: Transform.scale(
                    scale: 0.6 + 0.4 * _logo.value,
                    child: Opacity(
                      opacity: _logo.value.clamp(0.0, 1.0),
                      child: Center(
                        child: Container(
                          width: 112,
                          height: 112,
                          padding: const EdgeInsets.all(16),
                          decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: [
                            BoxShadow(color: Color(0x556E5DEF), blurRadius: 40, spreadRadius: 4),
                          ]),
                          child: Image.asset('assets/logo.png', fit: BoxFit.contain),
                        ),
                      ),
                    ),
                  ),
                ),
                // Name + tagline
                Positioned(
                  top: size.height * 0.15 + 112 + 22,
                  left: 24,
                  right: 24,
                  child: Column(children: [
                    _rise(_name, const Text('SVV eCampus',
                        style: TextStyle(fontSize: 30, fontWeight: FontWeight.w800, color: Colors.white, letterSpacing: -0.5))),
                    const SizedBox(height: 8),
                    _rise(_tag, const Text('Safe rides. Smart school.',
                        style: TextStyle(fontSize: 15, color: Color(0xFFB9B3F5), letterSpacing: 0.3))),
                  ]),
                ),
                // Road
                Positioned(
                  left: 0,
                  right: 0,
                  top: roadY,
                  child: Column(children: [
                    Container(height: 3, color: _violet.withValues(alpha: 0.55)),
                    const SizedBox(height: 14),
                    _dashes(size.width, _c.value * 220),
                  ]),
                ),
                // Bus
                Positioned(
                  left: busX,
                  top: roadY - 91,
                  child: Transform.translate(
                    offset: Offset(0, -1.5 * (1 - _bus.value) * ((_c.value * 40).floor().isEven ? 1 : -1)),
                    child: const CustomPaint(size: Size(180, 90), painter: _BusPainter()),
                  ),
                ),
                // Footer
                Positioned(
                  bottom: 44,
                  left: 0,
                  right: 0,
                  child: Opacity(
                    opacity: _foot.value,
                    child: const Column(mainAxisSize: MainAxisSize.min, children: [
                      Text('Powered by', style: TextStyle(fontSize: 10, color: Color(0xFF8F89CC), letterSpacing: 1.0)),
                      SizedBox(height: 2),
                      Text('SVV HI - TECH',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w900, color: Colors.white, letterSpacing: 0.5)),
                    ]),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  Widget _rise(Animation<double> a, Widget child) => Opacity(
        opacity: a.value.clamp(0.0, 1.0),
        child: Transform.translate(offset: Offset(0, 14 * (1 - a.value)), child: child),
      );

  /// Moving lane markings, to show the bus is driving.
  Widget _dashes(double width, double shift) {
    const dash = 26.0, gap = 22.0, period = dash + gap;
    final offset = shift % period;
    return ClipRect(
      child: SizedBox(
        height: 4,
        width: width,
        child: Stack(children: [
          for (double x = -period + offset; x < width; x += period)
            Positioned(
              left: x,
              child: Container(width: dash, height: 4, decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(2))),
            ),
        ]),
      ),
    );
  }
}


/// A simple flat school bus facing right (no image file, no watermark).
class _BusPainter extends CustomPainter {
  const _BusPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width, h = size.height;
    final body = RRect.fromRectAndCorners(
      Rect.fromLTWH(0, 4, w, h - 22),
      topLeft: const Radius.circular(14),
      topRight: const Radius.circular(26),
      bottomLeft: const Radius.circular(8),
      bottomRight: const Radius.circular(10),
    );
    canvas.drawRRect(body, Paint()..color = const Color(0xFFFFC21A));
    // Black stripe
    canvas.drawRect(Rect.fromLTWH(0, h * 0.60, w, 5), Paint()..color = const Color(0xFF1B1B2F));
    // Windows
    final glass = Paint()..color = const Color(0xFFBFE3FF);
    for (var i = 0; i < 4; i++) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(Rect.fromLTWH(14 + i * 30.0, 16, 24, 22), const Radius.circular(5)),
        glass,
      );
    }
    // Windscreen
    final wind = Path()
      ..moveTo(w - 50, 16)
      ..lineTo(w - 22, 16)
      ..quadraticBezierTo(w - 8, 20, w - 6, 40)
      ..lineTo(w - 50, 40)
      ..close();
    canvas.drawPath(wind, glass);
    // Headlight + bumper
    canvas.drawCircle(Offset(w - 7, h * 0.62 - 6), 4, Paint()..color = Colors.white);
    canvas.drawRRect(
      RRect.fromRectAndRadius(Rect.fromLTWH(w - 14, h - 24, 14, 6), const Radius.circular(3)),
      Paint()..color = const Color(0xFF1B1B2F),
    );
    // Wheels
    for (final x in [w * 0.22, w * 0.76]) {
      canvas.drawCircle(Offset(x, h - 12), 13, Paint()..color = const Color(0xFF1B1B2F));
      canvas.drawCircle(Offset(x, h - 12), 5.5, Paint()..color = const Color(0xFFCBD0E4));
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter old) => false;
}
