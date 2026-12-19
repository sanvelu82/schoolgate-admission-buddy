import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../services/school_profile.dart';
import '../theme/app_theme.dart';

/// The short film that plays when Live Track opens, drawn entirely in code
/// (no video), in the same style as the app's opening intro.
///
///  1. The yellow school bus, with the school's name on its side and children
///     waving from the windows, drives in along a country road. Hills, wind
///     turbines, palms, trees and flowers pass at different speeds, which
///     gives the depth. Morning in the light theme, moonlit night in the dark one.
///  2. A map pin drops onto the roof, the bus dips on its springs, and the
///     route line starts drawing on the road behind it, as on the map.
///  3. The pin opens up like a window onto the live map below.
///
/// [onReveal] is called when the window starts to open, so the screen below
/// must be painted from then on; [onFinish] when the intro has gone.
/// A tap opens the window at once.
class BusDriveIntro extends StatefulWidget {
  final VoidCallback onReveal;
  final VoidCallback onFinish;

  const BusDriveIntro({super.key, required this.onReveal, required this.onFinish});

  /// How long it plays before it opens onto the map.
  static const play = Duration(milliseconds: 2600);

  /// How long the opening takes.
  static const reveal = Duration(milliseconds: 480);

  @override
  State<BusDriveIntro> createState() => _BusDriveIntroState();
}

class _BusDriveIntroState extends State<BusDriveIntro> with TickerProviderStateMixin {
  /// The scene clock. It keeps running while the window opens, so nothing freezes.
  late final AnimationController _scene = AnimationController(
    vsync: this,
    duration: BusDriveIntro.play + BusDriveIntro.reveal + const Duration(milliseconds: 120),
  );
  late final AnimationController _open = AnimationController(vsync: this, duration: BusDriveIntro.reveal);
  _Scenery? _scenery;

  double get _seconds => _scene.value * _scene.duration!.inMicroseconds / 1e6;

  @override
  void initState() {
    super.initState();
    _scene.addListener(_checkTime);
    _open.addStatusListener((status) {
      if (status == AnimationStatus.completed && mounted) widget.onFinish();
    });
    _scene.forward();
  }

  void _checkTime() {
    if (_seconds >= BusDriveIntro.play.inMicroseconds / 1e6) _reveal();
  }

  void _reveal() {
    if (!mounted || _open.status != AnimationStatus.dismissed) return;
    _scene.removeListener(_checkTime);
    setState(() {}); // switches the clipping on
    _open.forward();
    widget.onReveal();
  }

  @override
  void dispose() {
    _scene.dispose();
    _open.dispose();
    _scenery?.dispose();
    super.dispose();
  }

  /// Draws the scenery once and keeps it; each frame only slides it along.
  _Scenery _sceneryFor(Size size, _Ink ink) {
    final old = _scenery;
    if (old != null && old.geo.w == size.width && old.geo.h == size.height && old.ink.dark == ink.dark) return old;
    old?.dispose();
    final profile = SchoolProfileService.current;
    final name = identical(profile, SchoolProfile.blank) ? 'SCHOOL BUS' : profile.shortName.toUpperCase();
    return _scenery = _Scenery(_Geo(size.width, size.height), ink, name);
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final ink = _Ink(p, context.isDark);
    final opening = _open.status != AnimationStatus.dismissed;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: (ink.dark ? SystemUiOverlayStyle.light : SystemUiOverlayStyle.dark).copyWith(statusBarColor: Colors.transparent),
      child: Semantics(
        label: 'Opening live bus tracking',
        button: true,
        excludeSemantics: true,
        onTap: _reveal,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: _reveal,
          child: LayoutBuilder(builder: (context, box) {
            final size = box.biggest;
            if (size.isEmpty) return const SizedBox.shrink();
            final scenery = _sceneryFor(size, ink);
            final top = math.max(MediaQuery.paddingOf(context).top + 14, size.height * 0.115);
            // Material gives the text the app's font and style.
            return Material(
              type: MaterialType.transparency,
              child: Stack(fit: StackFit.expand, children: [
                ClipPath(
                  clipBehavior: opening ? Clip.antiAlias : Clip.none,
                  clipper: _HoleClipper(scenery, () => _seconds, _open),
                  child: Stack(fit: StackFit.expand, children: [
                    RepaintBoundary(child: CustomPaint(painter: _DrivePainter(scenery, () => _seconds, _scene))),
                    Positioned(
                      top: top,
                      left: 20,
                      right: 20,
                      child: MediaQuery.withClampedTextScaling(
                        maxScaleFactor: 1.15,
                        child: AnimatedBuilder(animation: _scene, builder: (context, _) => _title(scenery.geo, ink, _seconds)),
                      ),
                    ),
                  ]),
                ),
                IgnorePointer(child: CustomPaint(painter: _RimPainter(scenery, () => _seconds, _open))),
              ]),
            );
          }),
        ),
      ),
    );
  }

  /// "Live Track", letter by letter with a crayon underline, like the app's intro.
  Widget _title(_Geo g, _Ink ink, double t) {
    final p = ink.p;
    final ts = math.min(g.w / 390, g.h / 640).clamp(0.7, 1.45).toDouble();
    final style = TextStyle(fontSize: 36 * ts, fontWeight: FontWeight.w700, letterSpacing: -0.5, height: 1.15);
    var i = 0;
    List<Widget> word(String text, Color color) => [
          for (final ch in text.split(''))
            () {
              final at = 0.16 + (i++) * 0.035;
              final v = _seg(t, at, at + 0.42, _pop);
              return Opacity(
                opacity: (v * 1.5).clamp(0.0, 1.0),
                child: Transform.translate(
                  offset: Offset(0, 24 * ts * (1 - v)),
                  child: Text(ch, style: style.copyWith(color: color)),
                ),
              );
            }(),
        ];
    final live = word('Live', p.textPrimary);
    final track = word('Track', ink.title);
    final chip = _seg(t, 0.62, 0.95, Curves.easeOutCubic);
    final beat = (t * 1.25) % 1.0;
    return Column(mainAxisSize: MainAxisSize.min, children: [
      FittedBox(
        fit: BoxFit.scaleDown,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          ...live,
          SizedBox(width: 10 * ts),
          Stack(clipBehavior: Clip.none, children: [
            Row(mainAxisSize: MainAxisSize.min, children: track),
            Positioned(
              left: -2,
              right: -4,
              bottom: -9 * ts,
              height: 12 * ts,
              child: CustomPaint(painter: _UnderlinePainter(_seg(t, 0.55, 0.95, Curves.easeInOutCubic))),
            ),
          ]),
        ]),
      ),
      SizedBox(height: 20 * ts),
      Opacity(
        opacity: chip,
        child: Transform.translate(
          offset: Offset(0, 12 * (1 - chip)),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Container(
              padding: EdgeInsets.fromLTRB(12 * ts, 7 * ts, 15 * ts, 7 * ts),
              decoration: BoxDecoration(color: ink.chip, borderRadius: BorderRadius.circular(30)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                SizedBox(
                  width: 14 * ts,
                  height: 14 * ts,
                  child: CustomPaint(painter: _BeatPainter(beat, p.success)),
                ),
                SizedBox(width: 8 * ts),
                Text('Finding your bus…',
                    style: TextStyle(fontSize: 14.5 * ts, fontWeight: FontWeight.w500, color: p.textPrimary, letterSpacing: 0)),
              ]),
            ),
          ),
        ),
      ),
    ]);
  }
}

// ───────────────────────────── timing & helpers ─────────────────────────────

/// Progress 0..1 of [t] between [a] and [b], shaped by [curve].
double _seg(double t, double a, double b, [Curve curve = Curves.linear]) {
  if (t <= a) return 0;
  if (t >= b) return 1;
  return curve.transform((t - a) / (b - a));
}

double _mix(double a, double b, double t) => a + (b - a) * t;

const Curve _pop = Cubic(0.34, 1.45, 0.64, 1);

/// When things happen, in seconds.
abstract final class _T {
  static const pinFall = 0.72, pinLand = 1.04;
}

const _sunny = Color(0xFFFFC43D);

/// Repeatable "random" numbers, so the scenery is the same every time.
class _Rng {
  _Rng(this._s);
  int _s;
  double next() {
    _s = (_s * 1103515245 + 12345) & 0x7fffffff;
    return _s / 0x7fffffff;
  }

  double range(double a, double b) => a + (b - a) * next();
}

/// Where everything is on this screen. [k] scales the scene to the screen,
/// for phones of any height as well as tablets.
class _Geo {
  _Geo(this.w, this.h) : k = math.min(w / 390, h / 760).clamp(0.42, 1.75).toDouble();
  final double w, h, k;

  double get roadY => h * 0.72;
  double get farY => roadY - 196 * k;
  double get midY => roadY - 150 * k;
  double get nearY => roadY - 92 * k;

  /// How far the road has moved past the camera after [t] seconds.
  double scroll(double t) => 430 * k * t;
  static const maxSeconds = 3.4;

  /// Length of a layer that moves at [speed] times the road's speed.
  double span(double speed) => w + scroll(maxSeconds) * speed + 40 * k;

  /// Gentle rise and fall of the road at road position [x].
  double surface(double x) => roadY + (6.5 * math.sin(x / (290 * k)) + 3.2 * math.sin(x / (131 * k) + 1)) * k;

  /// Bus position on screen: drives in from the left faster than the camera,
  /// then settles and creeps forward.
  double busX(double t) {
    final rest = w * 0.46, start = -150 * k;
    final u = math.max(0.0, t - 0.06);
    return rest - (rest - start) * math.exp(-4.6 * u) * (1 + 1.5 * u) + 7 * k * t;
  }

  /// Dip of the bus on its springs, after the pin lands on the roof.
  double dip(double t) {
    final u = t - _T.pinLand;
    return u <= 0 ? 0 : 5.5 * math.exp(-6.5 * u) * math.sin(u * 21);
  }

  /// Small shake of the body while driving (in bus units).
  double bob(double t) => 0.9 * math.sin(t * 13.5) + 0.35 * math.sin(t * 31 + 1);

  /// Tilt from the slope of the road under both axles.
  double tilt(double t) {
    final x = scroll(t) + busX(t);
    return math.atan2(surface(x + 78 * k) - surface(x - 74 * k), 152 * k);
  }

  double busY(double t) {
    final x = scroll(t) + busX(t);
    return (surface(x + 78 * k) + surface(x - 74 * k)) / 2;
  }

  /// Tip of the map pin: falls from above, bounces, then rides on the roof.
  Offset pinTip(double t) {
    final roof = busY(t) - (116 - dip(t) - bob(t) * 0.8) * k;
    double up;
    if (t < _T.pinLand) {
      final u = _seg(t, _T.pinFall, _T.pinLand);
      up = 190 * (1 - u * u);
    } else {
      final u = t - _T.pinLand;
      up = 30 * math.exp(-4.2 * u) * math.sin(u * 9.5).abs();
    }
    return Offset(busX(t) - 4 * k, roof - up * k);
  }

  /// Centre of the pin's white disc, where the window onto the map opens.
  Offset pinEye(double t) {
    final e = pinTip(t) - Offset(0, 43 * k);
    return Offset(e.dx.clamp(w * 0.1, w * 0.9), e.dy.clamp(h * 0.1, h * 0.9));
  }

  double holeRadius(double t, double open) {
    if (open <= 0) return 0;
    final c = pinEye(t);
    final far = math.sqrt(math.pow(math.max(c.dx, w - c.dx), 2) + math.pow(math.max(c.dy, h - c.dy), 2));
    return _mix(13 * k, far + 24 * k, Curves.easeInOutCubic.transform(open));
  }
}

/// Scene colours: a fresh green morning, or a moonlit night.
class _Ink {
  _Ink(this.p, this.dark);
  final AppPalette p;
  final bool dark;

  Color _c(int light, int night) => Color(dark ? night : light);

  late final Color title = dark ? const Color(0xFFA99DFF) : p.accent;
  late final Color chip = dark ? const Color(0x66242244) : const Color(0xB3FFFFFF);
  late final Color route = dark ? const Color(0xFF9387F7) : p.accent;

  late final skyTop = _c(0xFFB5CFFF, 0xFF0E0E1B);
  late final skyMid = _c(0xFFDDEBFF, 0xFF211F49);
  late final skyLow = _c(0xFFFFF1D8, 0xFF6A4A82);
  late final lamp = _c(0xFFFFC24B, 0xFFF6F0D8); // sun / moon
  late final cloud = _c(0xFFFFFFFF, 0xFF34305F);

  late final farTop = _c(0xFFA9CFD6, 0xFF38376B);
  late final farLow = _c(0xFFD6E9DD, 0xFF4B4378);
  late final midTop = _c(0xFF86CB9E, 0xFF23485A);
  late final midLow = _c(0xFFB5E2B4, 0xFF2C5A66);
  late final nearTop = _c(0xFF62BC78, 0xFF1C4F4C);
  late final nearLow = _c(0xFF8FD486, 0xFF24655A);
  late final row = _c(0xFF4DAA68, 0xFF174441); // crop rows
  late final verge = _c(0xFF4DAF6B, 0xFF17453F);
  late final vergeLow = _c(0xFF2F9560, 0xFF10342F);
  late final road = _c(0xFF6C6F8B, 0xFF33344F);
  late final roadLow = _c(0xFF5A5D79, 0xFF282941);
  late final kerb = _c(0xFFE9E6F5, 0xFF6C6A8E);
  late final dash = _c(0xFFFFFFFF, 0xFFE9D9A4);
  late final meadowTop = _c(0xFF38A066, 0xFF123B35);
  late final meadowLow = _c(0xFF1F7D55, 0xFF0B2623);
  late final blade = _c(0xFF17694A, 0xFF071A19);

  late final leaf = _c(0xFF3FA468, 0xFF1E5B50);
  late final leafDark = _c(0xFF2F8D59, 0xFF174A43);
  late final leafLight = _c(0xFF6FCB85, 0xFF2F7A66);
  late final trunk = _c(0xFF8E6A4B, 0xFF4B4150);
  late final wall = _c(0xFFFFF7EA, 0xFF565080);
  late final wallShade = _c(0xFFF1E2CC, 0xFF464170);
  late final roof = _c(0xFFEF8A62, 0xFFA9596A);
  late final glass = _c(0xFFBFDAFF, 0xFFFFD36B); // house windows: lit at night
  late final post = _c(0xFF757A98, 0xFF8583AC);
  late final turbine = _c(0xFFFFFFFF, 0xFF8E8BB8);
}

/// Many small shapes of one colour, gathered into one path per stretch of
/// land: few things to draw, and stretches that are off screen are skipped.
class _Batch {
  _Batch(double k) : _stretch = 130 * k;
  final double _stretch;
  final _paths = <int, Path>{};

  Path at(double x) => _paths.putIfAbsent((x / _stretch).floor(), Path.new);

  void draw(Canvas c, Paint paint) {
    for (final path in _paths.values) {
      c.drawPath(path, paint);
    }
  }
}

// ───────────────────────────────── scenery ──────────────────────────────────

/// Every layer of the landscape, recorded once for this screen size.
class _Scenery {
  _Scenery(this.geo, this.ink, this.busName) {
    sky = _record(_sky);
    clouds = _record(_clouds);
    far = _record(_far);
    mid = _record(_mid);
    near = _record(_near);
    road = _record(_road);
    meadow = _record(_meadow);
    rise = _record(_rise);
    blades = _record(_blades);
    bus = _record((c) => _BusArt(ink, busName).body(c));
    beam = _record(_beam);
    pin = _record(_pin);
  }

  final _Geo geo;
  final _Ink ink;
  final String busName;

  static const farSpeed = 0.05, midSpeed = 0.16, nearSpeed = 0.42, meadowSpeed = 1.3, riseSpeed = 1.6, bladeSpeed = 2.1;

  late final ui.Picture sky, clouds, far, mid, near, road, meadow, rise, blades, bus, beam, pin;
  final List<(Offset, double)> turbines = []; // hub and size, in the mid layer

  double get k => geo.k;

  void dispose() {
    for (final p in [sky, clouds, far, mid, near, road, meadow, rise, blades, bus, beam, pin]) {
      p.dispose();
    }
  }

  ui.Picture _record(void Function(Canvas) draw) {
    final r = ui.PictureRecorder();
    draw(Canvas(r));
    return r.endRecording();
  }

  Paint _down(double top, double bottom, List<Color> colors, [List<double>? stops]) =>
      Paint()..shader = ui.Gradient.linear(Offset(0, top), Offset(0, bottom), colors, stops ?? (colors.length == 2 ? null : [0, 0.5, 1]));

  /// Land from the line [y] down to [bottom]: only as deep as it shows, so
  /// the phone doesn't paint ground that nearer layers cover.
  Path _land(double span, double Function(double) y, double bottom) {
    final path = Path()..moveTo(-8, bottom);
    for (double x = -8; x <= span + 8; x += 8 * math.max(1, k)) {
      path.lineTo(x, y(x));
    }
    return path
      ..lineTo(span + 8, y(span + 8))
      ..lineTo(span + 8, bottom)
      ..close();
  }

  Offset get _lampAt => ink.dark ? Offset(geo.w * 0.80, geo.farY - 118 * k) : Offset(geo.w * 0.77, geo.farY - 52 * k);

  void _sky(Canvas c) {
    c.drawRect(Rect.fromLTWH(0, 0, geo.w, geo.farY + 70 * k),
        _down(0, geo.farY + 20 * k, [ink.skyTop, ink.skyMid, ink.skyLow], [0, ink.dark ? 0.58 : 0.5, 1]));
    final at = _lampAt, r = (ink.dark ? 25 : 33) * k, glow = r * (ink.dark ? 5 : 5.4);
    c.drawCircle(
      at,
      glow,
      Paint()
        ..shader = ui.Gradient.radial(at, glow, [
          ink.lamp.withValues(alpha: ink.dark ? 0.30 : 0.55),
          ink.lamp.withValues(alpha: ink.dark ? 0.08 : 0.16),
          ink.lamp.withValues(alpha: 0),
        ], [
          0,
          0.42,
          1
        ]),
    );
    c.drawCircle(at, r, Paint()..color = ink.lamp);
    if (ink.dark) {
      final crater = Paint()..color = const Color(0x1F6A5E8C);
      c.drawCircle(at + Offset(-r * 0.30, -r * 0.22), r * 0.24, crater);
      c.drawCircle(at + Offset(r * 0.34, r * 0.10), r * 0.17, crater);
      c.drawCircle(at + Offset(-r * 0.10, r * 0.44), r * 0.14, crater);
    } else {
      c.drawCircle(at + Offset(-r * 0.3, -r * 0.32), r * 0.44, Paint()..color = const Color(0x38FFFFFF));
      // The same happy sun as in the app's intro.
      final face = Paint()
        ..color = const Color(0xFFD9822B)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2 * k
        ..strokeCap = StrokeCap.round;
      for (final side in const [-1.0, 1.0]) {
        c.drawArc(Rect.fromCenter(center: at + Offset(side * r * 0.36, -r * 0.06), width: r * 0.3, height: r * 0.26), math.pi, math.pi,
            false, face);
        c.drawCircle(at + Offset(side * r * 0.56, r * 0.22), r * 0.13, Paint()..color = const Color(0x59FF7A6B));
      }
      c.drawArc(Rect.fromCenter(center: at + Offset(0, r * 0.18), width: r * 0.42, height: r * 0.34), 0.15, math.pi - 0.3, false, face);
    }
  }

  void _clouds(Canvas c) {
    final paint = Paint()..color = ink.cloud.withValues(alpha: ink.dark ? 0.55 : 0.9);
    final top = geo.farY;
    for (final (fx, dy, s) in const [(0.10, -150.0, 1.05), (0.82, -196.0, 0.72), (1.05, -128.0, 0.95), (0.36, -92.0, 0.62)]) {
      final at = Offset(geo.w * fx, top + dy * k), sc = 1.25 * s * k;
      c.drawPath(
        Path()
          ..addRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: at, width: 74 * sc, height: 18 * sc), Radius.circular(9 * sc)))
          ..addOval(Rect.fromCircle(center: at + Offset(-14 * sc, -8 * sc), radius: 12 * sc))
          ..addOval(Rect.fromCircle(center: at + Offset(6 * sc, -12 * sc), radius: 15 * sc))
          ..addOval(Rect.fromCircle(center: at + Offset(22 * sc, -4 * sc), radius: 9 * sc)),
        paint,
      );
    }
  }

  void _far(Canvas c) {
    final span = geo.span(farSpeed);
    double back(double x) => geo.farY - (20 + 26 * math.sin(x / (96 * k) + 0.4) + 11 * math.sin(x / (37 * k) + 2)) * k;
    double front(double x) => geo.farY + (8 - 17 * math.sin(x / (74 * k) + 2.6) - 6 * math.sin(x / (29 * k))) * k;
    c.drawPath(_land(span, back, geo.farY + 60 * k),
        _down(geo.farY - 60 * k, geo.farY + 40 * k, [Color.lerp(ink.farTop, ink.skyLow, 0.35)!, Color.lerp(ink.farLow, ink.skyLow, 0.5)!]));
    c.drawPath(_land(span, front, geo.midY + 40 * k), _down(geo.farY - 20 * k, geo.midY + 10 * k, [ink.farTop, ink.farLow]));
  }

  void _mid(Canvas c) {
    final span = geo.span(midSpeed);
    double y(double x) => geo.midY - (6 + 17 * math.sin(x / (88 * k) + 4.0) + 7 * math.sin(x / (39 * k) + 1)) * k;
    // Wind turbines stand behind the crest; their blades turn (see the painter).
    final tower = Paint()..color = ink.turbine;
    for (final (fx, s) in const [(0.13, 1.0), (0.32, 0.72), (1.12, 0.9)]) {
      final x = geo.w * fx, hub = Offset(x, y(x) - 66 * s * k);
      c.drawPath(
          Path()
            ..moveTo(hub.dx - 1.0 * s * k, hub.dy)
            ..lineTo(hub.dx + 1.0 * s * k, hub.dy)
            ..lineTo(hub.dx + 2.2 * s * k, y(x) + 6 * k)
            ..lineTo(hub.dx - 2.2 * s * k, y(x) + 6 * k)
            ..close(),
          tower);
      turbines.add((hub, s));
    }
    c.drawPath(_land(span, y, geo.nearY + 30 * k), _down(geo.midY - 26 * k, geo.nearY + 10 * k, [ink.midTop, ink.midLow]));
    // Little woods on the slopes, one path each tone.
    final rng = _Rng(11);
    final lo = _Batch(k), hi = _Batch(k);
    for (double x = 6 * k; x < span; x += rng.range(9, 34) * k) {
      final r = rng.range(4.5, 9) * k, at = Offset(x, y(x) + rng.range(1, 8) * k);
      lo.at(x).addOval(Rect.fromCenter(center: at, width: r * 2.1, height: r * 1.9));
      hi.at(x).addOval(Rect.fromCircle(center: at + Offset(-r * 0.25, -r * 0.35), radius: r * 0.5));
    }
    lo.draw(c, Paint()..color = Color.lerp(ink.midTop, ink.leafDark, 0.42)!);
    hi.draw(c, Paint()..color = Color.lerp(ink.midTop, ink.leafLight, 0.45)!);
  }

  void _near(Canvas c) {
    final span = geo.span(nearSpeed);
    double y(double x) => geo.nearY - (4 + 9 * math.sin(x / (120 * k) + 0.6) + 4 * math.sin(x / (47 * k) + 2)) * k;
    // Palms and houses stand on the crest, partly behind it.
    final rng = _Rng(29);
    var i = 0;
    for (double x = 16 * k; x < span; x += rng.range(34, 64) * k, i++) {
      if (i % 5 == 2) {
        _house(c, Offset(x, y(x) + 5 * k), rng.range(0.85, 1.05) * k);
        x += 26 * k;
      } else if (i % 5 == 4) {
        _tree(c, Offset(x, y(x) + 4 * k), rng.range(0.62, 0.85) * k);
      } else {
        _palm(c, Offset(x, y(x) + 5 * k), rng.range(0.72, 1.12) * k, rng.range(-1, 1));
      }
    }
    c.drawPath(_land(span, y, geo.roadY - 24 * k), _down(geo.nearY - 14 * k, geo.roadY - 34 * k, [ink.nearTop, ink.nearLow]));
    // Crop rows curving with the field.
    final rows = _Batch(k);
    for (var r = 0; r < 4; r++) {
      final dy = (11 + r * r * 3.2 + r * 5) * k;
      for (double x = 0; x < span; x += 12 * k) {
        final yy = y(x) * (1 - r * 0.16) + (geo.nearY) * (r * 0.16) + dy;
        rows.at(x).addRRect(RRect.fromRectAndRadius(
            Rect.fromLTWH(x + (r.isOdd ? 6 : 0) * k, yy, (5 + r) * k, (1.8 + r * 0.5) * k), Radius.circular(2 * k)));
      }
    }
    rows.draw(c, Paint()..color = ink.row.withValues(alpha: 0.75));
  }

  void _road(Canvas c) {
    final span = geo.span(1);
    final s = geo.surface;
    double vergeTop(double x) => s(x) - (48 + 4 * math.sin(x / (52 * k)) + 2 * math.sin(x / (21 * k))) * k;

    c.drawPath(_land(span, vergeTop, geo.roadY - 12 * k), _down(geo.roadY - 52 * k, geo.roadY - 26 * k, [ink.verge, ink.vergeLow]));

    // Trees, bushes and lamp posts along the far side.
    final rng = _Rng(7);
    var i = 0;
    for (double x = 50 * k; x < span; x += rng.range(88, 150) * k, i++) {
      final base = Offset(x, s(x) - rng.range(33, 41) * k);
      switch (i % 4) {
        case 0:
          _lampPost(c, base, k);
        case 1 || 3:
          _tree(c, base, rng.range(1.25, 1.6) * k);
        default:
          _palm(c, base, rng.range(1.55, 1.85) * k, rng.range(-1, 1));
      }
      _bush(c, base + Offset(rng.range(26, 52) * k, 5 * k), rng.range(0.8, 1.25) * k);
    }

    Path band(double a, double b) {
      final path = Path();
      for (double x = -8; x <= span + 8; x += 10 * k) {
        x == -8 ? path.moveTo(x, s(x) + a * k) : path.lineTo(x, s(x) + a * k);
      }
      for (double x = span + 8; x >= -8; x -= 10 * k) {
        path.lineTo(x, s(x) + b * k);
      }
      return path..close();
    }

    c.drawPath(band(-33, 42), Paint()..color = ink.kerb);
    c.drawPath(band(-30, 38), _down(geo.roadY - 36 * k, geo.roadY + 44 * k, [ink.road, ink.roadLow]));
    c.drawPath(band(-25.5, -24), Paint()..color = ink.dash.withValues(alpha: 0.55));
    final dashes = _Batch(k);
    for (double x = 10 * k; x < span; x += 62 * k) {
      final a = s(x) + 18 * k, b = s(x + 30 * k) + 18 * k;
      dashes.at(x)
        ..moveTo(x, a - 2 * k)
        ..lineTo(x + 30 * k, b - 2 * k)
        ..lineTo(x + 27 * k, b + 2.4 * k)
        ..lineTo(x - 3 * k, a + 2.4 * k)
        ..close();
    }
    dashes.draw(c, Paint()..color = ink.dash.withValues(alpha: 0.92));

    // Near side: grass, black-and-white guard stones, flowers.
    c.drawPath(
        _land(span, (x) => s(x) + 40 * k, geo.roadY + 120 * k), _down(geo.roadY + 36 * k, geo.roadY + 130 * k, [ink.verge, ink.vergeLow]));
    final white = Paint()..color = ink.dark ? const Color(0xFFC9C7DC) : Colors.white;
    final black = Paint()..color = const Color(0xFF2B2A3C);
    for (double x = 84 * k; x < span; x += 128 * k) {
      final y = s(x) + 52 * k;
      final stone = Rect.fromLTWH(x, y - 19 * k, 9 * k, 20 * k);
      c.drawRRect(RRect.fromRectAndCorners(stone, topLeft: Radius.circular(4 * k), topRight: Radius.circular(4 * k)), white);
      c.drawRect(Rect.fromLTWH(x, y - 12 * k, 9 * k, 5 * k), black);
      c.drawRect(Rect.fromLTWH(x, y - 3 * k, 9 * k, 4 * k), black);
    }
    _grass(c, _Rng(3), span, (x) => s(x) + 47 * k, 6.5, 7, 17, ink.leafLight.withValues(alpha: 0.75));
  }

  void _meadow(Canvas c) {
    final span = geo.span(meadowSpeed);
    final top = geo.roadY + 92 * k;
    double y(double x) => top - (9 * math.sin(x / (150 * k) + 1) + 4 * math.sin(x / (61 * k))) * k;
    final rng = _Rng(17);
    for (double x = 30 * k; x < span; x += rng.range(150, 300) * k) {
      _bush(c, Offset(x, y(x) + 8 * k), rng.range(1.3, 1.9) * k);
    }
    c.drawPath(_land(span, y, _mix(top, geo.h, 0.42) + 30 * k),
        _down(top - 14 * k, math.max(geo.h, top + 60 * k), [ink.meadowTop, ink.meadowLow]));
    _grass(c, _Rng(5), span, (x) => y(x) + 4 * k, 8, 9, 15, ink.leaf.withValues(alpha: 0.9));
    _flowers(c, rng, span, (x) => y(x) + 12 * k, (geo.h - top) * 0.30, 1.5, 2.4, 17, 40);
  }

  /// A closer swell of the meadow, moving faster, with bigger flowers.
  void _rise(Canvas c) {
    final span = geo.span(riseSpeed);
    final top = _mix(geo.roadY + 92 * k, geo.h, 0.42);
    double y(double x) => top - (13 * math.sin(x / (170 * k) + 2.2) + 5 * math.sin(x / (73 * k))) * k;
    c.drawPath(
        _land(span, y, geo.h + 8),
        _down(top - 18 * k, math.max(geo.h, top + 40 * k),
            [Color.lerp(ink.meadowTop, ink.meadowLow, 0.35)!, Color.lerp(ink.meadowLow, ink.blade, 0.55)!]));
    _grass(c, _Rng(6), span, (x) => y(x) + 4 * k, 11, 10, 17, ink.leaf.withValues(alpha: 0.75));
    _flowers(c, _Rng(19), span, (x) => y(x) + 14 * k, (geo.h - top) * 0.55, 2.8, 4.4, 20, 46);
  }

  void _flowers(
      Canvas c, _Rng rng, double span, double Function(double) y, double depth, double small, double big, double gapMin, double gapMax) {
    const petals = [Color(0xFFFFFFFF), Color(0xFFFFD15C), Color(0xFFFF8E7E), Color(0xFFC9BEFB)];
    final heads = [for (final _ in petals) _Batch(k)];
    final hearts = _Batch(k), stems = _Batch(k);
    for (double x = 10 * k; x < span; x += rng.range(gapMin, gapMax) * k) {
      final d = rng.next(), r = _mix(small, big, d) * k;
      final at = Offset(x, y(x) + d * depth);
      stems.at(x).addRect(Rect.fromLTWH(at.dx - 0.6 * k, at.dy, 1.2 * k, r * 3.4));
      final head = heads[(rng.next() * 3.99).floor()].at(x);
      for (var j = 0; j < 5; j++) {
        final a = j * 2 * math.pi / 5 + x;
        head.addOval(Rect.fromCircle(center: at + Offset(math.cos(a), math.sin(a) * 0.85) * r * 1.1, radius: r * 0.86));
      }
      hearts.at(x).addOval(Rect.fromCircle(center: at, radius: r * 0.72));
    }
    stems.draw(c, Paint()..color = ink.leafDark);
    for (var j = 0; j < petals.length; j++) {
      heads[j].draw(c, Paint()..color = ink.dark ? Color.lerp(petals[j], const Color(0xFF2A2C5A), 0.38)! : petals[j]);
    }
    hearts.draw(c, Paint()..color = ink.dark ? const Color(0xFFD59A3A) : const Color(0xFFFFB52E));
  }

  /// Tall grass right in front of the camera.
  void _blades(Canvas c) {
    final span = geo.span(bladeSpeed);
    final rng = _Rng(41);
    final batch = _Batch(k);
    final tall = math.min(64 * k, (geo.h - geo.roadY) * 0.34);
    for (double x = -10 * k; x < span; x += rng.range(120, 260) * k) {
      final path = batch.at(x);
      final n = 5 + (rng.next() * 5).floor();
      for (var j = 0; j < n; j++) {
        final bx = x + j * 8 * k, height = tall * rng.range(0.55, 1), lean = (j - n / 2) * 6 * k + rng.range(-6, 6) * k;
        final bw = rng.range(3.5, 5.5) * k;
        path
          ..moveTo(bx - bw, geo.h + 4)
          ..quadraticBezierTo(bx - bw * 0.4 + lean * 0.2, geo.h - height * 0.6, bx + lean, geo.h - height)
          ..quadraticBezierTo(bx + bw * 0.9 + lean * 0.2, geo.h - height * 0.5, bx + bw, geo.h + 4)
          ..close();
      }
    }
    batch.draw(c, Paint()..color = ink.blade.withValues(alpha: 0.92));
  }

  // ── plants and buildings ──

  void _grass(Canvas c, _Rng rng, double span, double Function(double) y, double size, double gapMin, double gapMax, Color color) {
    final batch = _Batch(k);
    for (double x = 4 * k; x < span; x += rng.range(gapMin, gapMax) * k) {
      final base = y(x) + rng.range(0, 10) * k, s = size * rng.range(0.6, 1.1) * k;
      final path = batch.at(x);
      for (final d in const [-0.55, 0.0, 0.55]) {
        path
          ..moveTo(x + d * s * 0.4 - 0.9 * k, base)
          ..lineTo(x + d * s, base - s * (d == 0 ? 1 : 0.74))
          ..lineTo(x + d * s * 0.4 + 0.9 * k, base)
          ..close();
      }
    }
    batch.draw(c, Paint()..color = color);
  }

  void _tree(Canvas c, Offset at, double s) {
    c.drawOval(Rect.fromCenter(center: at, width: 40 * s, height: 5 * s), Paint()..color = const Color(0x1A000000));
    c.drawPath(
        Path()
          ..moveTo(at.dx - 3 * s, at.dy)
          ..lineTo(at.dx - 1.8 * s, at.dy - 26 * s)
          ..lineTo(at.dx + 1.8 * s, at.dy - 26 * s)
          ..lineTo(at.dx + 3 * s, at.dy)
          ..close(),
        Paint()..color = ink.trunk);
    Path crown(Offset o, double f) => Path()
      ..addOval(Rect.fromCircle(center: at + (const Offset(0, -46) + o) * s, radius: 17 * s * f))
      ..addOval(Rect.fromCircle(center: at + (const Offset(-13, -34) + o) * s, radius: 12.5 * s * f))
      ..addOval(Rect.fromCircle(center: at + (const Offset(13, -35) + o) * s, radius: 13 * s * f))
      ..addOval(Rect.fromCircle(center: at + (const Offset(0, -30) + o) * s, radius: 12 * s * f));
    c.drawPath(crown(Offset.zero, 1), Paint()..color = ink.leafDark);
    c.drawPath(crown(const Offset(-2, -2.5), 0.86), Paint()..color = ink.leaf);
    c.drawPath(
        Path()
          ..addOval(Rect.fromCircle(center: at + const Offset(-7, -52) * s, radius: 6.5 * s))
          ..addOval(Rect.fromCircle(center: at + const Offset(-16, -38) * s, radius: 4.5 * s)),
        Paint()..color = ink.leafLight.withValues(alpha: 0.75));
  }

  void _palm(Canvas c, Offset at, double s, double lean) {
    final top = at + Offset(lean * 12 * s, -56 * s);
    final bend = at + Offset(-lean * 3 * s, -30 * s);
    c.drawPath(
        Path()
          ..moveTo(at.dx - 2.6 * s, at.dy)
          ..quadraticBezierTo(bend.dx - 1.6 * s, bend.dy, top.dx - 1.2 * s, top.dy)
          ..lineTo(top.dx + 1.2 * s, top.dy)
          ..quadraticBezierTo(bend.dx + 1.8 * s, bend.dy, at.dx + 2.6 * s, at.dy)
          ..close(),
        Paint()..color = ink.trunk);
    final back = Path(), front = Path();
    const angles = [-2.95, -2.35, -1.75, -1.2, -0.6, 0.02, 0.5, 2.7];
    for (var j = 0; j < angles.length; j++) {
      final a = angles[j], len = (j.isEven ? 27 : 24) * s;
      final tip = top + Offset(math.cos(a) * len, math.sin(a) * len * 0.72 + 9 * s);
      final up = top + Offset(math.cos(a) * len * 0.52, math.sin(a) * len * 0.8 - 5 * s);
      final low = top + Offset(math.cos(a) * len * 0.5, math.sin(a) * len * 0.62 + 2.5 * s);
      (j.isEven ? front : back)
        ..moveTo(top.dx, top.dy)
        ..quadraticBezierTo(up.dx, up.dy, tip.dx, tip.dy)
        ..quadraticBezierTo(low.dx, low.dy, top.dx, top.dy)
        ..close();
    }
    c.drawPath(back, Paint()..color = ink.leafDark);
    c.drawPath(front, Paint()..color = ink.leaf);
    final nut = Paint()..color = ink.trunk;
    c.drawCircle(top + Offset(-2 * s, 2 * s), 1.9 * s, nut);
    c.drawCircle(top + Offset(2 * s, 2.4 * s), 1.9 * s, nut);
  }

  void _bush(Canvas c, Offset at, double s) {
    c.drawPath(
        Path()
          ..addOval(Rect.fromCircle(center: at + Offset(0, -8 * s), radius: 11 * s))
          ..addOval(Rect.fromCircle(center: at + Offset(-12 * s, -4 * s), radius: 8 * s))
          ..addOval(Rect.fromCircle(center: at + Offset(12 * s, -4.5 * s), radius: 8.5 * s)),
        Paint()..color = ink.leafDark);
    c.drawPath(
        Path()
          ..addOval(Rect.fromCircle(center: at + Offset(-3 * s, -11 * s), radius: 6 * s))
          ..addOval(Rect.fromCircle(center: at + Offset(-13 * s, -6 * s), radius: 4 * s)),
        Paint()..color = ink.leaf);
  }

  void _house(Canvas c, Offset at, double s) {
    Rect r(double x, double y, double w, double h) => Rect.fromLTWH(at.dx + x * s, at.dy + y * s, w * s, h * s);
    c.drawRect(r(-17, -20, 34, 20), Paint()..color = ink.wall);
    c.drawRect(r(-17, -20, 34, 2.4), Paint()..color = ink.wallShade);
    c.drawPath(
        Path()
          ..moveTo(at.dx - 21 * s, at.dy - 19 * s)
          ..lineTo(at.dx - 13 * s, at.dy - 32 * s)
          ..lineTo(at.dx + 13 * s, at.dy - 32 * s)
          ..lineTo(at.dx + 21 * s, at.dy - 19 * s)
          ..close(),
        Paint()..color = ink.roof);
    final win = Paint()..color = ink.glass;
    c.drawRRect(RRect.fromRectAndRadius(r(-13, -14, 7, 7), Radius.circular(1.2 * s)), win);
    c.drawRRect(RRect.fromRectAndRadius(r(6, -14, 7, 7), Radius.circular(1.2 * s)), win);
    c.drawRRect(RRect.fromRectAndRadius(r(-3, -13, 6.5, 13), Radius.circular(1.2 * s)), Paint()..color = ink.trunk);
  }

  void _lampPost(Canvas c, Offset at, double s) {
    final head = at + Offset(26 * s, -150 * s);
    c.drawPath(
        Path()
          ..moveTo(at.dx, at.dy)
          ..lineTo(at.dx, at.dy - 138 * s)
          ..quadraticBezierTo(at.dx, at.dy - 152 * s, head.dx, head.dy),
        Paint()
          ..color = ink.post
          ..style = PaintingStyle.stroke
          ..strokeWidth = 3 * s
          ..strokeCap = StrokeCap.round);
    c.drawRRect(
        RRect.fromRectAndRadius(
            Rect.fromCenter(center: head + Offset(3 * s, 1 * s), width: 18 * s, height: 5 * s), Radius.circular(2.5 * s)),
        Paint()..color = ink.post);
    if (!ink.dark) return;
    final bulb = head + Offset(3 * s, 4 * s);
    const warm = Color(0xFFFFDFA0);
    c.drawPath(
        Path()
          ..moveTo(bulb.dx - 7 * s, bulb.dy)
          ..lineTo(bulb.dx + 7 * s, bulb.dy)
          ..lineTo(bulb.dx + 54 * s, at.dy + 10 * s)
          ..lineTo(bulb.dx - 54 * s, at.dy + 10 * s)
          ..close(),
        Paint()
          ..shader = ui.Gradient.linear(bulb, Offset(bulb.dx, at.dy + 10 * s), [warm.withValues(alpha: 0.30), warm.withValues(alpha: 0)]));
    c.drawCircle(
        bulb, 26 * s, Paint()..shader = ui.Gradient.radial(bulb, 26 * s, [warm.withValues(alpha: 0.75), warm.withValues(alpha: 0)]));
    c.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: bulb, width: 13 * s, height: 3 * s), Radius.circular(1.5 * s)),
        Paint()..color = const Color(0xFFFFF3D2));
  }

  // ── bus extras, in bus units (see [_BusArt]) ──

  /// Headlights on the road at night.
  void _beam(Canvas c) {
    if (!ink.dark) return;
    const warm = Color(0xFFFFE9B0);
    c.drawPath(
        Path()
          ..moveTo(122, -38)
          ..lineTo(420, -74)
          ..lineTo(420, 24)
          ..lineTo(122, -28)
          ..close(),
        Paint()
          ..shader = ui.Gradient.linear(const Offset(122, 0), const Offset(400, 0),
              [warm.withValues(alpha: 0.50), warm.withValues(alpha: 0.14), warm.withValues(alpha: 0)], [0, 0.45, 1]));
    c.save();
    c.translate(206, 5);
    c.scale(1, 0.15);
    c.drawCircle(
        Offset.zero, 96, Paint()..shader = ui.Gradient.radial(Offset.zero, 96, [warm.withValues(alpha: 0.42), warm.withValues(alpha: 0)]));
    c.restore();
  }

  /// Map pin, tip at the origin.
  void _pin(Canvas c) {
    final shape = Path()
      ..moveTo(0, 0)
      ..cubicTo(-5, -14, -24, -24, -24, -43)
      ..arcToPoint(const Offset(24, -43), radius: const Radius.circular(24))
      ..cubicTo(24, -24, 5, -14, 0, 0)
      ..close();
    c.drawPath(
        shape,
        Paint()
          ..color = Colors.white
          ..style = PaintingStyle.stroke
          ..strokeWidth = 5
          ..strokeJoin = StrokeJoin.round);
    final accent = ink.p.accent;
    c.drawPath(
        shape,
        Paint()
          ..shader = ui.Gradient.linear(const Offset(-16, -66), const Offset(14, -6), [Color.lerp(accent, Colors.white, 0.22)!, accent]));
    c.drawCircle(const Offset(0, -43), 15.5, Paint()..color = Colors.white);
    const icon = Icons.directions_bus_filled_rounded;
    final tp = TextPainter(
      text: TextSpan(
          text: String.fromCharCode(icon.codePoint),
          style: TextStyle(fontFamily: icon.fontFamily, package: icon.fontPackage, fontSize: 20, height: 1, color: accent)),
      textDirection: TextDirection.ltr,
    )..layout();
    tp.paint(c, Offset(-tp.width / 2, -43 - tp.height / 2));
    tp.dispose();
  }
}

// ───────────────────────────────── the bus ──────────────────────────────────

class _Rider {
  const _Rider(this.window, this.skin, this.hair, this.shirt, {this.bunches = false, this.curly = false, this.wave = 0});
  final int window;
  final Color skin, hair, shirt;
  final bool bunches, curly;
  final int wave; // -1 / 1: which hand waves
}

/// Side view of the bus, about 252 units long, driving right; the origin is on
/// the road below the middle. [body] never changes and is recorded once;
/// [moving] is drawn each frame.
class _BusArt {
  _BusArt(this.ink, this.name);
  final _Ink ink;
  final String name;

  static const yellow = Color(0xFFFFC21A), black = Color(0xFF1F1E30);
  static const rearAxle = -74.0, frontAxle = 78.0, wheelR = 17.0;

  static Rect window(int i) => Rect.fromLTWH(-112 + i * 35.0, -98, 31, 36);

  static const riders = [
    _Rider(0, Color(0xFFC68B5E), Color(0xFF221B2E), Color(0xFFFFFFFF), wave: 1),
    _Rider(1, Color(0xFFE2A97E), Color(0xFF2B1E1B), Color(0xFFF3F0FF), bunches: true),
    _Rider(2, Color(0xFFD59A6C), Color(0xFF1D1722), Color(0xFFFFFFFF)),
    _Rider(3, Color(0xFF9A6340), Color(0xFF1E1826), Color(0xFFFFFFFF), curly: true, wave: -1),
    _Rider(4, Color(0xFFB97C4F), Color(0xFF2A1F28), Color(0xFFF3F0FF), bunches: true),
  ];

  static final Path shell = Path()
    ..moveTo(-125, -26)
    ..lineTo(-125, -97)
    ..quadraticBezierTo(-125, -112, -110, -112)
    ..lineTo(90, -112)
    ..quadraticBezierTo(107, -112, 111, -98)
    ..lineTo(121, -58)
    ..quadraticBezierTo(126, -52, 126, -42)
    ..lineTo(126, -24)
    ..quadraticBezierTo(126, -16, 118, -16)
    ..lineTo(-116, -16)
    ..quadraticBezierTo(-125, -16, -125, -26)
    ..close();

  static final Path windows = () {
    final path = Path();
    for (var i = 0; i < 5; i++) {
      path.addRRect(RRect.fromRectAndRadius(window(i), const Radius.circular(5)));
    }
    path.addRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(64, -98, 28, 36), const Radius.circular(5)));
    return path;
  }();

  static final Path quarterGlass = Path()
    ..moveTo(97, -98)
    ..lineTo(104, -98)
    ..quadraticBezierTo(107, -97, 108, -93)
    ..lineTo(116, -62)
    ..lineTo(97, -62)
    ..close();

  Paint get _inside => Paint()
    ..shader = ui.Gradient.linear(const Offset(0, -98), const Offset(0, -62),
        ink.dark ? const [Color(0xFFFFE9AE), Color(0xFFF2B552)] : const [Color(0xFFE6F4FF), Color(0xFFA6CFF2)]);

  void body(Canvas c) {
    // Roof: air vent and beacon, then the shell.
    c.drawRRect(
        RRect.fromRectAndRadius(const Rect.fromLTWH(-76, -118, 66, 9), const Radius.circular(4)), Paint()..color = const Color(0xFFE7A40A));
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(72, -117.5, 12, 8), const Radius.circular(3)),
        Paint()..color = const Color(0xFFFF8A3D));
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-131, -25, 26, 7.5), const Radius.circular(3)), Paint()..color = black);
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(100, -25, 32, 8), const Radius.circular(3.5)), Paint()..color = black);
    c.drawPath(
        shell,
        Paint()
          ..shader = ui.Gradient.linear(
              const Offset(0, -112), const Offset(0, -16), const [Color(0xFFFFD95A), yellow, Color(0xFFF0A50A)], const [0, 0.35, 1]));
    c.save();
    c.clipPath(shell);
    c.drawRect(const Rect.fromLTWH(-125, -112, 251, 4.5), Paint()..color = const Color(0x66FFFFFF));
    c.drawRect(const Rect.fromLTWH(-125, -57.5, 252, 4), Paint()..color = black);
    c.drawRect(const Rect.fromLTWH(-125, -32, 252, 2.6), Paint()..color = black);
    c.drawRect(const Rect.fromLTWH(-125, -22, 252, 6), Paint()..color = const Color(0x2EA35A00));
    c.restore();

    // Dark window band, then the glass.
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-116, -101.5, 211, 43), const Radius.circular(8)),
        Paint()..color = const Color(0xFF2B2C48));
    c.drawPath(windows, _inside);
    c.drawPath(
        quarterGlass,
        Paint()
          ..color = const Color(0xFF2B2C48)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 5
          ..strokeJoin = StrokeJoin.round);
    c.drawPath(quarterGlass, _inside);

    // School name on the side, shrunk to fit if it is long.
    final tp = TextPainter(
      text: TextSpan(
          text: name,
          style: const TextStyle(
              fontFamily: AppTheme.fontFamily, fontSize: 14.5, height: 1, fontWeight: FontWeight.w700, letterSpacing: 1.6, color: black)),
      textDirection: TextDirection.ltr,
      maxLines: 1,
    )..layout();
    final fit = math.min(1.0, 150 / tp.width);
    c.save();
    c.translate(-4, -45.5);
    c.scale(fit);
    tp.paint(c, Offset(-tp.width / 2 + 0.8, -tp.height / 2));
    c.restore();
    tp.dispose();

    // Lights, mirror, wheel arches.
    c.drawRRect(
        RRect.fromRectAndRadius(const Rect.fromLTWH(-125, -47, 5, 12), const Radius.circular(2)), Paint()..color = const Color(0xFFE8473F));
    c.drawRRect(
        RRect.fromRectAndRadius(const Rect.fromLTWH(115, -41, 11, 10), const Radius.circular(4)), Paint()..color = const Color(0xFFFFF6D8));
    c.drawRRect(
        RRect.fromRectAndRadius(const Rect.fromLTWH(105, -39.5, 7, 6), const Radius.circular(3)), Paint()..color = const Color(0xFFFF8A3D));
    c.drawPath(
        Path()
          ..moveTo(108, -103)
          ..quadraticBezierTo(120, -108, 124, -99),
        Paint()
          ..color = black
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2.6
          ..strokeCap = StrokeCap.round);
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(120.5, -100, 7, 17), const Radius.circular(3)), Paint()..color = black);
    for (final x in const [rearAxle, frontAxle]) {
      c.drawPath(
          Path()
            ..moveTo(x - 21, -15.5)
            ..arcToPoint(Offset(x + 21, -15.5), radius: const Radius.circular(21))
            ..close(),
          Paint()..color = const Color(0xFF2A2436));
    }
    if (ink.dark) {
      c.drawCircle(const Offset(122, -36), 22,
          Paint()..shader = ui.Gradient.radial(const Offset(122, -36), 22, const [Color(0xB3FFF1C4), Color(0x00FFF1C4)]));
      c.drawCircle(const Offset(-124, -41), 15,
          Paint()..shader = ui.Gradient.radial(const Offset(-124, -41), 15, const [Color(0x80FF4A40), Color(0x00FF4A40)]));
    }
  }

  /// Children, driver and the light sliding over the glass.
  void moving(Canvas c, double t, double travelled) {
    c.save();
    c.clipPath(windows);
    for (var i = 0; i < riders.length; i++) {
      _rider(c, riders[i], t, i);
    }
    _driver(c, t);
    final glint = Paint()..color = Colors.white.withValues(alpha: ink.dark ? 0.16 : 0.34);
    final at = 150 - (travelled * 0.55) % 360;
    c.drawPath(
        Path()
          ..addPolygon([Offset(at, -100), Offset(at + 22, -100), Offset(at - 4, -60), Offset(at - 26, -60)], true)
          ..addPolygon([Offset(at + 30, -100), Offset(at + 37, -100), Offset(at + 11, -60), Offset(at + 4, -60)], true),
        glint);
    c.restore();
  }

  void _rider(Canvas c, _Rider r, double t, int i) {
    final box = window(r.window);
    // Heads nod a moment after the bus does.
    final at = Offset(box.center.dx - r.wave * 3.5, box.bottom - 13 + math.sin(t * 13.5 - 0.9 - i * 0.3) * 0.7);
    final skin = Paint()..color = r.skin, hair = Paint()..color = r.hair;
    if (r.wave != 0) {
      final hand = at + Offset(r.wave * (12.5 + 2.2 * math.sin(t * 15 + i)), -7);
      c.drawLine(
          at + Offset(r.wave * 8.0, 11),
          hand,
          Paint()
            ..color = r.skin
            ..strokeWidth = 4
            ..strokeCap = StrokeCap.round);
      c.drawCircle(hand, 3, skin);
    }
    if (r.bunches) {
      c.drawOval(Rect.fromCenter(center: at + const Offset(-10, 1), width: 6.5, height: 10), hair);
      c.drawOval(Rect.fromCenter(center: at + const Offset(10, 1), width: 6.5, height: 10), hair);
    }
    c.drawRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: at + const Offset(0, 16), width: 20, height: 15), const Radius.circular(6)),
        Paint()..color = r.shirt);
    c.drawCircle(at, 9, skin);
    if (r.curly) {
      c.drawPath(
          Path()
            ..addOval(Rect.fromCircle(center: at + const Offset(-6.5, -5), radius: 4.4))
            ..addOval(Rect.fromCircle(center: at + const Offset(-2.2, -8), radius: 4.8))
            ..addOval(Rect.fromCircle(center: at + const Offset(3, -8), radius: 4.8))
            ..addOval(Rect.fromCircle(center: at + const Offset(6.8, -4.8), radius: 4.2)),
          hair);
    } else {
      c.drawPath(
          Path()
            ..addArc(Rect.fromCircle(center: at, radius: 9.6), math.pi * 1.02, math.pi * 0.96)
            ..quadraticBezierTo(at.dx + 2, at.dy - 5.5, at.dx - 9.6, at.dy - 0.6)
            ..close(),
          hair);
    }
    final face = Paint()..color = const Color(0xFF231C33);
    final blink = (t * 0.9 + i * 0.31) % 1.0 < 0.05;
    for (final ex in const [-3.2, 3.2]) {
      c.drawOval(Rect.fromCenter(center: at + Offset(ex, 0.8), width: 1.9, height: blink ? 0.5 : 2.3), face);
    }
    c.drawArc(
        Rect.fromCenter(center: at + const Offset(0, 3.2), width: 6, height: 4.4),
        0.25,
        math.pi - 0.5,
        false,
        Paint()
          ..color = const Color(0xFF231C33)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.1
          ..strokeCap = StrokeCap.round);
  }

  /// The driver looks ahead, hands on the wheel.
  void _driver(Canvas c, double t) {
    final at = Offset(75, -76 + math.sin(t * 13.5 - 0.6) * 0.5);
    const shirt = Color(0xFF7C8BC9);
    c.drawRRect(
        RRect.fromRectAndRadius(Rect.fromCenter(center: at + const Offset(-1, 17), width: 19, height: 18), const Radius.circular(6)),
        Paint()..color = shirt);
    c.drawLine(
        at + const Offset(3, 13),
        at + const Offset(14, 11),
        Paint()
          ..color = shirt
          ..strokeWidth = 4.6
          ..strokeCap = StrokeCap.round);
    c.drawCircle(at, 8.6, Paint()..color = const Color(0xFFA9714A));
    c.drawCircle(at + const Offset(8, 1.4), 1.7, Paint()..color = const Color(0xFFA9714A));
    final cap = Paint()..color = const Color(0xFF34385E);
    c.drawPath(
        Path()
          ..addArc(Rect.fromCircle(center: at + const Offset(-0.4, -1), radius: 9.4), math.pi, math.pi)
          ..close(),
        cap);
    c.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(at.dx + 4, at.dy - 3.4, 10, 2.6), const Radius.circular(1.3)), cap);
    c.drawCircle(at + const Offset(4.4, 1.2), 1.1, Paint()..color = const Color(0xFF231C33));
    c.drawLine(
        const Offset(87, -71),
        const Offset(91, -59),
        Paint()
          ..color = const Color(0xFF2B2C48)
          ..strokeWidth = 2.6
          ..strokeCap = StrokeCap.round);
  }

  void wheel(Canvas c, double x, double turn) {
    c.save();
    c.translate(x, -wheelR);
    c.drawCircle(Offset.zero, wheelR, Paint()..color = const Color(0xFF1B1A28));
    c.drawCircle(Offset.zero, 10.4, Paint()..color = const Color(0xFFD9DCEC));
    c.drawCircle(Offset.zero, 8.6, Paint()..color = const Color(0xFFB4B9D2));
    c.rotate(turn);
    final spoke = Paint()
      ..color = const Color(0xFF6D7191)
      ..strokeWidth = 2
      ..strokeCap = StrokeCap.round;
    for (var i = 0; i < 5; i++) {
      final a = i * 2 * math.pi / 5;
      c.drawLine(Offset(math.cos(a), math.sin(a)) * 3.4, Offset(math.cos(a), math.sin(a)) * 7.2, spoke);
    }
    c.drawCircle(Offset.zero, 3, Paint()..color = const Color(0xFFF1F2FA));
    c.restore();
  }
}

// ───────────────────────────────── painters ─────────────────────────────────

class _DrivePainter extends CustomPainter {
  _DrivePainter(this.s, this.seconds, Listenable clock) : super(repaint: clock);
  final _Scenery s;
  final double Function() seconds;

  _Geo get g => s.geo;
  _Ink get ink => s.ink;

  @override
  void paint(Canvas canvas, Size size) {
    final t = seconds(), scroll = g.scroll(t);
    canvas.clipRect(Offset.zero & size);
    canvas.drawPicture(s.sky);
    ink.dark ? _stars(canvas, t) : _sunRays(canvas, t);
    _layer(canvas, s.clouds, scroll * 0.03 - 5 * g.k * t);
    if (!ink.dark) _birds(canvas, t);
    _layer(canvas, s.far, scroll * _Scenery.farSpeed);
    _turbines(canvas, t, scroll * _Scenery.midSpeed);
    _layer(canvas, s.mid, scroll * _Scenery.midSpeed);
    _layer(canvas, s.near, scroll * _Scenery.nearSpeed);
    _layer(canvas, s.road, scroll);
    _route(canvas, t, scroll);
    _rings(canvas, t);
    _bus(canvas, t, scroll);
    _pin(canvas, t);
    _layer(canvas, s.meadow, scroll * _Scenery.meadowSpeed);
    _layer(canvas, s.rise, scroll * _Scenery.riseSpeed);
    if (ink.dark) _fireflies(canvas, t);
    _layer(canvas, s.blades, scroll * _Scenery.bladeSpeed);
  }

  void _layer(Canvas c, ui.Picture picture, double moved) {
    c.save();
    c.translate(-moved, 0);
    c.drawPicture(picture);
    c.restore();
  }

  static const _starAt = [
    Offset(0.06, 0.06), Offset(0.22, 0.10), Offset(0.38, 0.05), Offset(0.57, 0.08), Offset(0.73, 0.045), //
    Offset(0.93, 0.09), Offset(0.10, 0.20), Offset(0.90, 0.21), Offset(0.05, 0.31), Offset(0.27, 0.29),
    Offset(0.47, 0.33), Offset(0.62, 0.28), Offset(0.15, 0.37), Offset(0.94, 0.34), Offset(0.36, 0.39),
  ];

  void _stars(Canvas c, double t) {
    final paint = Paint();
    for (var i = 0; i < _starAt.length; i++) {
      final tw = 0.5 + 0.5 * math.sin(t * 4.2 + i * 1.7);
      paint.color = const Color(0xFFFFF4D6).withValues(alpha: 0.25 + 0.65 * tw);
      c.drawCircle(Offset(g.w * _starAt[i].dx, g.h * _starAt[i].dy), (i % 3 == 0 ? 1.8 : 1.15) * math.max(0.8, g.k), paint);
    }
  }

  void _sunRays(Canvas c, double t) {
    final at = s._lampAt, r = 33 * g.k;
    final ray = Paint()
      ..color = ink.lamp.withValues(alpha: 0.65)
      ..strokeWidth = 3 * g.k
      ..strokeCap = StrokeCap.round;
    for (var i = 0; i < 12; i++) {
      final a = i * math.pi / 6 + t * 0.35;
      final d = Offset(math.cos(a), math.sin(a));
      c.drawLine(at + d * r * 1.3, at + d * r * (i.isEven ? 1.6 : 1.46), ray);
    }
  }

  void _birds(Canvas c, double t) {
    final bird = Paint()
      ..color = const Color(0xFF5B6292)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.7 * g.k
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    const flock = [Offset(0, 0), Offset(-17, 8), Offset(-15, -10), Offset(-33, 15), Offset(-31, -17)];
    final lead = Offset(g.w * 0.30 + 30 * g.k * t, g.farY - (96 + 7 * t) * g.k);
    for (var i = 0; i < flock.length; i++) {
      final at = lead + flock[i] * g.k, size = (i == 0 ? 6.5 : 5.4) * g.k;
      final flap = math.sin(t * 15 + i * 0.9) * 0.55;
      c.drawPath(
          Path()
            ..moveTo(at.dx - size, at.dy - size * flap)
            ..quadraticBezierTo(at.dx - size * 0.4, at.dy - size * (flap * 0.5 + 0.4), at.dx, at.dy)
            ..quadraticBezierTo(at.dx + size * 0.4, at.dy - size * (flap * 0.5 + 0.4), at.dx + size, at.dy - size * flap),
          bird);
    }
  }

  void _turbines(Canvas c, double t, double moved) {
    final blade = Paint()..color = ink.turbine;
    for (var i = 0; i < s.turbines.length; i++) {
      final (hub, size) = s.turbines[i];
      final u = size * g.k;
      c.save();
      c.translate(hub.dx - moved, hub.dy);
      c.rotate(t * (2.1 + i * 0.35) + i);
      for (var j = 0; j < 3; j++) {
        c.drawPath(
            Path()
              ..moveTo(-1.1 * u, 0)
              ..quadraticBezierTo(-2.9 * u, -11 * u, 0, -31 * u)
              ..quadraticBezierTo(1.4 * u, -12 * u, 1.1 * u, 0)
              ..close(),
            blade);
        c.rotate(2 * math.pi / 3);
      }
      c.drawCircle(Offset.zero, 2.3 * u, blade);
      c.restore();
    }
  }

  /// The route drawn on the road: a line behind the bus, dots ahead of it.
  void _route(Canvas c, double t, double scroll) {
    if (t <= _T.pinLand) return;
    final bus = g.busX(t);
    final axle = _BusArt.rearAxle * g.k;
    final begin = g.scroll(_T.pinLand) + g.busX(_T.pinLand) + axle - scroll; // where the pin landed
    final from = math.max(begin, -20 * g.k), to = bus + axle;
    double y(double x) => g.surface(scroll + x) + 1.5 * g.k;
    if (to > from) {
      final line = Path()..moveTo(from, y(from));
      for (double x = from + 12 * g.k; x < to; x += 12 * g.k) {
        line.lineTo(x, y(x));
      }
      line.lineTo(to, y(to));
      final pen = Paint()
        ..style = PaintingStyle.stroke
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round;
      c.drawPath(
          line,
          pen
            ..color = Colors.white.withValues(alpha: ink.dark ? 0.85 : 0.95)
            ..strokeWidth = 11 * g.k);
      c.drawPath(
          line,
          pen
            ..color = ink.route
            ..strokeWidth = 6.5 * g.k);
      if (begin > -20 * g.k) {
        c.drawCircle(Offset(begin, y(begin)), 8 * g.k, Paint()..color = Colors.white);
        c.drawCircle(Offset(begin, y(begin)), 5 * g.k, Paint()..color = ink.route);
      }
    }
    final reach = _seg(t, _T.pinLand + 0.1, _T.pinLand + 0.7, Curves.easeOutCubic);
    final front = bus + 142 * g.k, gap = 19 * g.k;
    final dot = Paint();
    for (double x = ((scroll + front) / gap).ceil() * gap - scroll; x < g.w + 10; x += gap) {
      final a = ((reach * (g.w + 60 * g.k - front) - (x - front)) / (40 * g.k)).clamp(0.0, 1.0);
      if (a <= 0) break;
      dot.color = Colors.white.withValues(alpha: 0.9 * a);
      c.drawCircle(Offset(x, y(x)), 4.4 * g.k * a, dot);
      dot.color = ink.route.withValues(alpha: a);
      c.drawCircle(Offset(x, y(x)), 2.8 * g.k * a, dot);
    }
  }

  /// "Live" signal rings spreading over the road from the bus.
  void _rings(Canvas c, double t) {
    final since = t - _T.pinLand;
    if (since <= 0) return;
    final at = Offset(g.busX(t), g.busY(t) + 2 * g.k);
    for (var i = 0; i < 2; i++) {
      final ph = since / 1.15 - i * 0.5;
      if (ph <= 0) continue;
      final f = ph % 1.0, spread = Curves.easeOut.transform(f);
      c.drawOval(
          Rect.fromCenter(center: at, width: _mix(210, 440, spread) * g.k, height: _mix(18, 66, spread) * g.k),
          Paint()
            ..color = (ink.dark ? ink.route : Colors.white).withValues(alpha: 0.75 * (1 - f))
            ..style = PaintingStyle.stroke
            ..strokeWidth = _mix(4.5, 1.5, f) * g.k);
    }
  }

  void _bus(Canvas c, double t, double scroll) {
    final k = g.k, x = g.busX(t), y = g.busY(t), tilt = g.tilt(t);
    final travelled = (scroll + x) / k;
    final art = _BusArt(ink, s.busName);

    // Dust thrown up behind the back wheel.
    final dust = Paint();
    for (var i = 0; i < 6; i++) {
      final ph = (t * 2.1 + i / 6) % 1.0;
      dust.color = (ink.dark ? const Color(0xFF8E8BB5) : const Color(0xFFF4EEDF)).withValues(alpha: (1 - ph) * (ink.dark ? 0.20 : 0.55));
      c.drawCircle(Offset(x - (104 + ph * 74) * k, y - (5 + ph * 15 + (i.isEven ? 3 : 0)) * k), (3 + ph * 9) * k, dust);
    }

    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    c.scale(k);
    c.drawOval(Rect.fromCenter(center: const Offset(0, 1), width: 256, height: 15),
        Paint()..color = Colors.black.withValues(alpha: ink.dark ? 0.42 : 0.26));
    // The body moves on its springs; the wheels stay on the road.
    c.save();
    final nose = math.exp(-3.2 * t) * 0.05 + g.dip(t) * 0.0016;
    c.translate(0, g.bob(t) * 0.8 + g.dip(t));
    c.translate(0, -30);
    c.rotate(nose);
    c.translate(0, 30);
    c.drawPicture(s.beam);
    c.drawPicture(s.bus);
    art.moving(c, t, travelled);
    c.restore();
    art.wheel(c, _BusArt.rearAxle, travelled / _BusArt.wheelR);
    art.wheel(c, _BusArt.frontAxle, travelled / _BusArt.wheelR + 0.7);
    c.restore();
  }

  void _pin(Canvas c, double t) {
    if (t <= _T.pinFall) return;
    final tip = g.pinTip(t), u = t - _T.pinLand;
    final squash = u <= 0 ? -0.07 * _seg(t, _T.pinFall, _T.pinLand) : 0.17 * math.exp(-8 * u) * math.cos(u * 19);
    final grow = _seg(t, _T.pinFall, _T.pinFall + 0.14, Curves.easeOut);
    c.save();
    c.translate(tip.dx, tip.dy);
    c.rotate(0.05 * math.sin(t * 5) * math.min(1, math.max(0, u)));
    c.scale(g.k * grow * (1 + squash * 0.6), g.k * grow * (1 - squash));
    c.drawPicture(s.pin);
    c.restore();
  }

  void _fireflies(Canvas c, double t) {
    final glow = Paint(), rng = _Rng(23);
    final top = g.roadY + 70 * g.k;
    for (var i = 0; i < 16; i++) {
      final span = g.w + 60;
      final x0 = rng.next() * span * 2, y0 = rng.next(), ph = rng.next() * 6.28;
      final x = (x0 - g.scroll(t) * 1.25 + 14 * g.k * math.sin(t * 2 + ph)) % span - 30;
      final y = top + y0 * (g.h - top) * 0.8 + 9 * g.k * math.sin(t * 2.7 + ph);
      final a = math.max(0.0, math.sin(t * 4 + ph));
      glow.color = const Color(0xFFE9FF9E).withValues(alpha: 0.20 * a);
      c.drawCircle(Offset(x, y), 6 * g.k, glow);
      glow.color = const Color(0xFFF6FFC8).withValues(alpha: 0.95 * a);
      c.drawCircle(Offset(x, y), 1.9 * g.k, glow);
    }
  }

  @override
  bool shouldRepaint(covariant _DrivePainter old) => old.s != s;
}

/// The whole screen minus the growing window onto the map.
class _HoleClipper extends CustomClipper<Path> {
  _HoleClipper(this.s, this.seconds, this.open) : super(reclip: open);
  final _Scenery s;
  final double Function() seconds;
  final Animation<double> open;

  @override
  Path getClip(Size size) {
    final path = Path()..addRect(Offset.zero & size);
    final t = seconds(), r = s.geo.holeRadius(t, open.value);
    if (r <= 0) return path;
    return path
      ..fillType = PathFillType.evenOdd
      ..addOval(Rect.fromCircle(center: s.geo.pinEye(t), radius: r));
  }

  @override
  bool shouldReclip(covariant _HoleClipper old) => old.s != s;
}

/// Violet rim of the opening window.
class _RimPainter extends CustomPainter {
  _RimPainter(this.s, this.seconds, this.open) : super(repaint: open);
  final _Scenery s;
  final double Function() seconds;
  final Animation<double> open;

  @override
  void paint(Canvas canvas, Size size) {
    if (open.value <= 0) return;
    final t = seconds(), g = s.geo, at = g.pinEye(t), r = g.holeRadius(t, open.value);
    final rim = Paint()..style = PaintingStyle.stroke;
    canvas.clipRect(Offset.zero & size);
    canvas.drawCircle(
        at,
        r + 9 * g.k,
        rim
          ..color = s.ink.p.accent.withValues(alpha: 0.35)
          ..strokeWidth = 10 * g.k);
    canvas.drawCircle(
        at,
        r + 2 * g.k,
        rim
          ..color = s.ink.p.accent
          ..strokeWidth = 5 * g.k);
  }

  @override
  bool shouldRepaint(covariant _RimPainter old) => old.s != s;
}

/// Crayon underline, drawn from left to right.
class _UnderlinePainter extends CustomPainter {
  _UnderlinePainter(this.v);
  final double v;

  @override
  void paint(Canvas c, Size size) {
    if (v <= 0) return;
    final path = Path()
      ..moveTo(0, size.height * 0.62)
      ..cubicTo(size.width * 0.28, size.height * 0.1, size.width * 0.62, size.height * 0.2, size.width, size.height * 0.5);
    final m = path.computeMetrics().first;
    c.drawPath(
        m.extractPath(0, m.length * v),
        Paint()
          ..color = _sunny
          ..style = PaintingStyle.stroke
          ..strokeWidth = size.height * 0.36
          ..strokeCap = StrokeCap.round);
  }

  @override
  bool shouldRepaint(covariant _UnderlinePainter old) => old.v != v;
}

/// Green "live" dot with a soft pulse.
class _BeatPainter extends CustomPainter {
  _BeatPainter(this.v, this.color);
  final double v;
  final Color color;

  @override
  void paint(Canvas c, Size size) {
    final at = size.center(Offset.zero), r = size.width / 2;
    c.drawCircle(at, r * _mix(0.5, 1.15, Curves.easeOut.transform(v)), Paint()..color = color.withValues(alpha: 0.4 * (1 - v)));
    c.drawCircle(at, r * 0.52, Paint()..color = color);
  }

  @override
  bool shouldRepaint(covariant _BeatPainter old) => old.v != v || old.color != color;
}
