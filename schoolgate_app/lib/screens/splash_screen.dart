import 'dart:async';
import '../services/school_profile.dart';
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart' show timeDilation;
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';

/// App intro, drawn entirely in code (no video or image sequence; only the
/// logo is an image), so it adds nothing to app size. About 3.4 s, tap to skip.
///
/// A little "morning at school" story:
///  1. Starts exactly like the phone's launch screen (plain background, logo
///     in the centre), so there is no jump when Flutter takes over.
///  2. The logo lifts up into an orbit ring; the smiling sun rises behind
///     rolling hills, the school pops up and its flag goes up the pole.
///  3. The yellow school bus drives in and stops. Four students, each with
///     their own look (hair, skin tone, bag colour, glasses), hop out of the
///     door one by one, land with a squash-and-bounce, then wave and cheer.
///  4. The app name ("SVV eCampus") rises letter by letter with a crayon underline, school
///     doodles (pencil, book, atom, A+, bulb) twinkle in, and one student
///     throws a paper plane that loops past the title and flies away.
///
/// It also waits (briefly) until login is restored, so no loading spinner
/// flashes between the intro and the home screen.
class SplashScreen extends StatefulWidget {
  final VoidCallback onFinish;

  const SplashScreen({super.key, required this.onFinish});

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  static const _total = Duration(milliseconds: 3400);
  static const _maxAuthWait = Duration(seconds: 4);

  /// Debug only, to look at the intro frame by frame:
  ///   flutter run --dart-define=SLOW_SPLASH=true
  static const _slow = bool.fromEnvironment('SLOW_SPLASH');

  late final AnimationController _c = AnimationController(vsync: this, duration: _total);
  bool _finished = false;
  AuthService? _auth;
  Timer? _authTimeout;

  @override
  void initState() {
    super.initState();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: []);
    if (kDebugMode && _slow) timeDilation = 8;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (MediaQuery.disableAnimationsOf(context)) _c.value = 1; // "Remove animations" setting
      _c.forward().whenComplete(_whenReady);
    });
  }

  /// Animation done: finish now, or as soon as the saved login is restored.
  void _whenReady() {
    if (!mounted) return;
    try {
      _auth = context.read<AuthService>();
    } catch (_) {}
    final auth = _auth;
    if (auth == null || !auth.isInitializing) {
      Future.delayed(const Duration(milliseconds: 180), _finish);
      return;
    }
    auth.addListener(_onAuth);
    _authTimeout = Timer(_maxAuthWait, _finish);
  }

  void _onAuth() {
    if (_auth?.isInitializing == false) _finish();
  }

  void _finish() {
    if (_finished || !mounted) return;
    _finished = true;
    if (kDebugMode && _slow) timeDilation = 1;
    _auth?.removeListener(_onAuth);
    _authTimeout?.cancel();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values);
    widget.onFinish();
  }

  @override
  void dispose() {
    _auth?.removeListener(_onAuth);
    _authTimeout?.cancel();
    _c.dispose();
    SystemChrome.setEnabledSystemUIMode(SystemUiMode.manual, overlays: SystemUiOverlay.values);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final systemDark = MediaQuery.platformBrightnessOf(context) == Brightness.dark;
    final launchColor = systemDark ? Colors.black : Colors.white; // the phone's launch screen
    final ink = _Ink(context.palette, Theme.of(context).brightness == Brightness.dark);

    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: _finish,
      child: LayoutBuilder(builder: (context, box) {
        final s = _Stage(box.maxWidth, box.maxHeight);
        return AnimatedBuilder(
          animation: _c,
          builder: (context, _) => _frame(s, ink, launchColor, _c.value),
        );
      }),
    );
  }

  Widget _frame(_Stage s, _Ink ink, Color launchColor, double t) {
    final p = ink.p;
    final bg = Color.lerp(launchColor, p.background, _seg(t, 0, 0.22, Curves.easeInOut))!;
    // Logo: from the screen centre (where the launch icon sits) up to its place.
    final lift = _seg(t, 0.03, 0.30, Curves.easeInOutCubic);
    final logo = Offset(s.w / 2, _mix(s.h / 2, s.logoTop + _Stage.logoSize / 2, lift));
    final tag = _seg(t, 0.46, 0.64, Curves.easeOutCubic);
    final foot = _seg(t, 0.78, 0.98, Curves.easeOut);

    // Material gives the text the app's font and style.
    return Material(
      color: bg,
      child: Stack(
        fit: StackFit.expand,
        children: [
          CustomPaint(painter: _ScenePainter(t: t, s: s, ink: ink, logo: logo)),
          Positioned(
            left: logo.dx - _Stage.logoSize / 2,
            top: logo.dy - _Stage.logoSize / 2,
            child: Transform.scale(scale: _mix(0.85, 1.0, lift), child: _logo(p, lift)),
          ),
          Positioned(
            top: s.logoTop + _Stage.logoSize + 20 * s.tk,
            left: 16,
            right: 16,
            child: Column(children: [
              _name(s, p, t),
              SizedBox(height: 18 * s.tk),
              Opacity(
                opacity: tag,
                child: Transform.translate(
                  offset: Offset(0, 14 * (1 - tag)),
                  child: Text('Safe rides. Smart school.',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 15 * s.tk, color: p.textSecondary, letterSpacing: 0.1)),
                ),
              ),
            ]),
          ),
          // Footer, white on the violet ground.
          Positioned(
            bottom: 22,
            left: 0,
            right: 0,
            child: Opacity(
              opacity: foot,
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text('POWERED BY',
                    style: TextStyle(
                        fontSize: 9.5, color: Colors.white.withValues(alpha: 0.72), letterSpacing: 1.6, fontWeight: FontWeight.w600)),
                const SizedBox(height: 3),
                Text(SchoolProfileService.current.shortName,
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: Colors.white, letterSpacing: 0.4)),
              ]),
            ),
          ),
          // The paper plane flies over everything, the title included.
          IgnorePointer(child: CustomPaint(painter: _PlanePainter(t: t, s: s, accent: p.accent))),
        ],
      ),
    );
  }

  Widget _logo(AppPalette p, double lift) => Container(
        width: _Stage.logoSize,
        height: _Stage.logoSize,
        padding: const EdgeInsets.all(15),
        decoration: BoxDecoration(
          color: Colors.white,
          shape: BoxShape.circle,
          boxShadow: [BoxShadow(color: p.accent.withValues(alpha: 0.22 * lift), blurRadius: 30, offset: const Offset(0, 10))],
        ),
        child: Image.asset('assets/logo.png', fit: BoxFit.contain),
      );

  /// The app name (e.g. "SVV eCampus"), one letter at a time with a little spring,
  /// and a yellow crayon line drawn under its last part ("eCampus").
  Widget _name(_Stage s, AppPalette p, double t) {
    final style = TextStyle(fontSize: 32 * s.tk, fontWeight: FontWeight.w700, letterSpacing: -0.3, height: 1.15);
    var i = 0;
    Widget letter(String ch, Color color) {
      final at = 0.28 + (i++) * 0.018;
      final v = _seg(t, at, at + 0.16, _pop);
      return Opacity(
        opacity: (v * 1.5).clamp(0.0, 1.0),
        child: Transform.translate(offset: Offset(0, 22 * (1 - v)), child: Text(ch, style: style.copyWith(color: color))),
      );
    }

    // "SVV eCampus" → "SVV" plain + "eCampus" underlined; one word → all underlined.
    final words = SchoolProfileService.current.appName.trim().split(RegExp(r'\s+'));
    final head = words.length > 1 ? words.first : '';
    final tail = words.length > 1 ? words.skip(1).join(' ') : words.first;
    final svv = [for (final ch in head.split('')) letter(ch, p.textPrimary)];
    if (head.isNotEmpty) i++; // the space
    final ecampus = [for (final ch in tail.split('')) letter(ch, p.accent)];
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        ...svv,
        if (head.isNotEmpty) SizedBox(width: 9 * s.tk),
        Stack(clipBehavior: Clip.none, children: [
          Row(mainAxisSize: MainAxisSize.min, children: ecampus),
          Positioned(
            left: -2,
            right: -4,
            bottom: -9 * s.tk,
            height: 12 * s.tk,
            child: CustomPaint(painter: _SquigglePainter(_seg(t, 0.50, 0.68, Curves.easeInOutCubic), _sunny)),
          ),
        ]),
      ],
    );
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

/// Gentle overshoot for things that pop into place.
const Curve _pop = Cubic(0.34, 1.45, 0.64, 1);

/// When things happen, as fractions of the whole intro.
abstract final class _T {
  static const drive0 = 0.22, drive1 = 0.46; // bus drives in and stops
  static const door0 = 0.42, door1 = 0.46; // bus door opens
  static const hop0 = 0.44, hopGap = 0.05, hopLen = 0.13; // students hop out
  static const plane0 = 0.62, plane1 = 0.99; // paper plane flight
}

const _sunny = Color(0xFFFFC43D);
const _coral = Color(0xFFFF7A6B);
const _teal = Color(0xFF2EC4B6);
const _violet = Color(0xFF8C7BFF);

/// Screen geometry shared by the painters: where the hills, road, bus,
/// students and plane go, scaled to the screen.
class _Stage {
  _Stage(this.w, this.h)
      : cw = math.min(w, 460.0),
        ox = (w - math.min(w, 460.0)) / 2,
        top = h * 0.5,
        sh = h * 0.5,
        tk = (w / 390).clamp(0.85, 1.2).toDouble(),
        k = math.min(h * 0.5 / 400, math.min(w, 460.0) / 390).clamp(0.6, 1.2).toDouble();

  /// Same size as the old intro, so the first frame still matches the launch screen.
  static const logoSize = 104.0;

  final double w, h;
  final double cw, ox; // content width (capped on tablets) and its left edge
  final double top, sh; // the scene: bottom half of the screen
  final double tk; // text / doodle scale
  final double k; // scene props scale

  double get logoTop => h * 0.13;
  double get kidScale => 1.4 * k;
  double get busScale => 1.6 * k;
  double fx(double f) => ox + cw * f;

  /// Far hills (with the school on the right one).
  double farY(double x) {
    final u = (x - ox) / cw;
    return top + sh * (0.36 - 0.13 * _bump(u, 0.78, 0.30) - 0.07 * _bump(u, 0.10, 0.26));
  }

  /// Top edge of the road hill.
  double midY(double x) => top + sh * (0.45 + 0.022 * math.sin(x / w * math.pi * 1.6 + 0.6));

  /// Where the bus wheels touch the road.
  double roadY(double x) => midY(x) + sh * 0.075;

  /// Top edge of the front ground the students stand on.
  double frontY(double x) => top + sh * (0.62 + 0.018 * math.cos(x / w * math.pi * 2.2));
  double get feetY => top + sh * 0.785;

  double get busX => fx(0.27);
  Offset get door => Offset(busX + 7 * busScale, roadY(busX) - 7 * busScale);
  Offset get schoolAt {
    final x = fx(0.78);
    return Offset(x, farY(x) + 5 * k);
  }

  Offset kidFeet(int i) => Offset(fx(_kids[i].x), feetY);

  /// A student's right hand (in the student's own units) for an arm raised by [a].
  static Offset handLocal(double a) => Offset(8.3 + 12.6 * math.sin(a), -34 + 12.6 * math.cos(a));

  static double _bump(double u, double c, double s) {
    final d = (u - c) / s;
    return math.exp(-d * d);
  }

  /// The paper plane's flight: up the right side, over the logo, a loop on
  /// the left, then away off the left edge.
  Path planePath(Offset from) {
    Offset q(double x, double y) => Offset(fx(x), h * y);
    void cubic(Path p, Offset a, Offset b, Offset c) => p.cubicTo(a.dx, a.dy, b.dx, b.dy, c.dx, c.dy);
    final loopR = 30 * tk;
    final a = q(0.12, 0.22); // left side of the loop, heading down
    final ring = Rect.fromCircle(center: a + Offset(loopR, 0), radius: loopR);
    final path = Path()..moveTo(from.dx, from.dy);
    cubic(path, q(0.62, 0.64), q(0.98, 0.50), q(0.88, 0.33));
    cubic(path, q(0.80, 0.15), q(0.70, 0.045), q(0.50, 0.045));
    cubic(path, q(0.28, 0.045), a - Offset(0, h * 0.10), a);
    path
      ..arcTo(ring, math.pi, -math.pi, false)
      ..arcTo(ring, 0, -math.pi, false);
    cubic(path, a + Offset(0, h * 0.07), q(-0.02, 0.38), q(-0.25, 0.42));
    return path;
  }
}

/// Scene colours, following the app's light / dark theme.
class _Ink {
  const _Ink(this.p, this.dark);
  final AppPalette p;
  final bool dark;

  Color get horizon => dark ? const Color(0xFF2B2046) : const Color(0xFFFFE4D2);
  Color get sun => dark ? const Color(0xFFFFB45E) : const Color(0xFFFFC24B);
  Color get sunFace => dark ? const Color(0xFFB8611F) : const Color(0xFFD9822B);
  Color get cloud => dark ? const Color(0xFF25223A) : Colors.white;
  Color get star => const Color(0xFFFFF4D6);
  Color get farTop => dark ? const Color(0xFF221E3A) : const Color(0xFFE4DEFF);
  Color get farBottom => dark ? const Color(0xFF1A1730) : const Color(0xFFD6CEFD);
  Color get midTop => dark ? const Color(0xFF2C2752) : const Color(0xFFC9BEFB);
  Color get midBottom => dark ? const Color(0xFF231F45) : const Color(0xFFB7AAF8);
  Color get road => dark ? const Color(0xFF3A3468) : const Color(0xFFF5F2FF);
  Color get dash => dark ? const Color(0xFF5A5296) : const Color(0xFFC9BEFB);
  Color get groundTop => dark ? const Color(0xFF3A2FA0) : const Color(0xFF7564F2);
  Color get groundBottom => dark ? const Color(0xFF221C5E) : const Color(0xFF5141DB);
  Color get tree => dark ? const Color(0xFF2F8A6B) : const Color(0xFF6CCF9C);
  Color get trunk => dark ? const Color(0xFF6B5340) : const Color(0xFF9B7653);
  Color get wall => dark ? const Color(0xFF34305A) : Colors.white;
  Color get wallShade => dark ? const Color(0xFF2A2749) : const Color(0xFFECE8FB);
  Color get roof => dark ? const Color(0xFFE0705A) : const Color(0xFFFF8A65);
  Color get window => dark ? const Color(0xFFFFD36B) : const Color(0xFFBFDAFF); // lit at night
  Color get door => dark ? const Color(0xFF8171F4) : const Color(0xFF6E5DEF);
  Color get pole => dark ? const Color(0xFFB9B8CC) : const Color(0xFF4A4560);
  Color get puff => dark ? const Color(0xFF4A4570) : Colors.white;
  Color get shirt => dark ? const Color(0xFFF1EFFB) : Colors.white;
  Color get tie => dark ? const Color(0xFF8171F4) : const Color(0xFF6E5DEF);
  Color get bottoms => const Color(0xFF2F3A73);
  Color get shoe => const Color(0xFF231E36);
  Color get face => const Color(0xFF231C33);
  double get shadowAlpha => dark ? 0.35 : 0.16;
}

// ───────────────────────────────── students ─────────────────────────────────

enum _Hair { short, pigtails, curly, ponytail }

class _Kid {
  const _Kid({
    required this.x,
    required this.skin,
    required this.hair,
    required this.hairColor,
    required this.bag,
    this.skirt = false,
    this.glasses = false,
    this.openSmile = false,
    this.accessory = _coral,
  });
  final double x; // where they stand, 0..1 across
  final Color skin, hairColor, bag, accessory;
  final _Hair hair;
  final bool skirt, glasses, openSmile;
}

const _kids = [
  _Kid(x: 0.13, skin: Color(0xFFC68B5E), hair: _Hair.short, hairColor: Color(0xFF221B2E), bag: _teal, openSmile: true),
  _Kid(
      x: 0.375,
      skin: Color(0xFFE2A97E),
      hair: _Hair.pigtails,
      hairColor: Color(0xFF2B1E1B),
      bag: _coral,
      skirt: true,
      accessory: Color(0xFFFF5D8F)),
  _Kid(x: 0.625, skin: Color(0xFF9A6340), hair: _Hair.curly, hairColor: Color(0xFF1E1826), bag: _sunny, glasses: true),
  _Kid(
      x: 0.87,
      skin: Color(0xFFB97C4F),
      hair: _Hair.ponytail,
      hairColor: Color(0xFF2A1F28),
      bag: Color(0xFF4CC38A),
      skirt: true,
      openSmile: true,
      accessory: _sunny),
];

/// Order they hop out of the bus (index = student): the girl nearest the
/// door first, then the others.
const _hopRank = [1, 0, 2, 3];

class _Pose {
  double left = 0.22, right = 0.22; // arm angles, radians away from the body
  double sx = 1, sy = 1, lean = 0, swing = 0;
  bool blink = false, holdPlane = false;
}

// ─────────────────────────────── the scene ──────────────────────────────────

class _ScenePainter extends CustomPainter {
  _ScenePainter({required this.t, required this.s, required this.ink, required this.logo});
  final double t;
  final _Stage s;
  final _Ink ink;
  final Offset logo;

  @override
  void paint(Canvas canvas, Size size) {
    _sky(canvas);
    if (ink.dark) _stars(canvas);
    _sun(canvas);
    _clouds(canvas);
    _halo(canvas);
    _doodles(canvas);
    _farHills(canvas);
    _roadHill(canvas);
    _bus(canvas);
    _frontGround(canvas);
    _students(canvas);
  }

  // ── sky ──

  void _sky(Canvas c) {
    final a = _seg(t, 0.05, 0.35, Curves.easeOut);
    if (a <= 0) return;
    final top = s.top - s.sh * 0.4;
    final rect = Rect.fromLTRB(0, top, s.w, s.h);
    c.drawRect(
      rect,
      Paint()
        ..shader = LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [ink.horizon.withValues(alpha: 0), ink.horizon.withValues(alpha: a)],
          stops: [0, ((s.top + s.sh * 0.38) - top) / (s.h - top)],
        ).createShader(rect),
    );
  }

  static const _starAt = [
    Offset(0.07, 0.05), Offset(0.24, 0.15), Offset(0.40, 0.03), Offset(0.60, 0.11), Offset(0.78, 0.05), //
    Offset(0.94, 0.17), Offset(0.05, 0.24), Offset(0.30, 0.38), Offset(0.70, 0.37), Offset(0.95, 0.40),
    Offset(0.14, 0.47), Offset(0.52, 0.45), Offset(0.86, 0.49), Offset(0.38, 0.52), Offset(0.63, 0.25),
  ];

  void _stars(Canvas c) {
    final a = _seg(t, 0.10, 0.40);
    if (a <= 0) return;
    final paint = Paint();
    for (var i = 0; i < _starAt.length; i++) {
      final tw = 0.5 + 0.5 * math.sin(t * math.pi * 2 * 3 + i * 1.7);
      paint.color = ink.star.withValues(alpha: a * (0.25 + 0.6 * tw));
      c.drawCircle(Offset(s.w * _starAt[i].dx, s.h * _starAt[i].dy), i % 3 == 0 ? 1.7 : 1.1, paint);
    }
  }

  void _sun(Canvas c) {
    final rise = _seg(t, 0.22, 0.50, Curves.easeOutCubic);
    if (rise <= 0) return;
    final x = s.fx(0.24);
    final base = s.farY(x) + (1 - _seg(t, 0.10, 0.34, _pop)) * s.sh * 0.7; // stays behind the far hill
    final r = 30 * s.k;
    final cen = Offset(x, _mix(base + r * 1.6, base - s.sh * 0.11, rise));
    final glow = r * 3.2;
    c.drawCircle(
      cen,
      glow,
      Paint()
        ..shader = RadialGradient(colors: [ink.sun.withValues(alpha: 0.38 * rise), ink.sun.withValues(alpha: 0)])
            .createShader(Rect.fromCircle(center: cen, radius: glow)),
    );
    final ray = Paint()
      ..color = ink.sun.withValues(alpha: 0.6 * rise)
      ..strokeWidth = 2.6 * s.k
      ..strokeCap = StrokeCap.round;
    for (var i = 0; i < 12; i++) {
      final ang = i * math.pi / 6 + t * 1.2;
      final d = Offset(math.cos(ang), math.sin(ang));
      c.drawLine(cen + d * r * 1.3, cen + d * r * (i.isEven ? 1.62 : 1.48), ray);
    }
    c.drawCircle(cen, r, Paint()..color = ink.sun);
    c.drawCircle(cen + Offset(-r * 0.32, -r * 0.34), r * 0.42, Paint()..color = Colors.white.withValues(alpha: 0.22));
    // Happy face: squinting eyes, smile, rosy cheeks.
    final face = Paint()
      ..color = ink.sunFace
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.0 * s.k
      ..strokeCap = StrokeCap.round;
    for (final side in const [-1.0, 1.0]) {
      c.drawArc(Rect.fromCenter(center: cen + Offset(side * r * 0.36, -r * 0.06), width: r * 0.3, height: r * 0.26), math.pi,
          math.pi, false, face);
      c.drawCircle(cen + Offset(side * r * 0.56, r * 0.22), r * 0.13, Paint()..color = _coral.withValues(alpha: 0.35));
    }
    c.drawArc(Rect.fromCenter(center: cen + Offset(0, r * 0.18), width: r * 0.42, height: r * 0.34), 0.15, math.pi - 0.3,
        false, face);
  }

  void _clouds(Canvas c) {
    final a = _seg(t, 0.14, 0.40, Curves.easeOut);
    if (a <= 0) return;
    final drift = t * 16;
    _cloud(c, Offset(s.fx(0.55) + drift, s.top + s.sh * 0.07), 0.9 * s.k, a);
    _cloud(c, Offset(s.fx(0.10) + drift * 0.7, s.top - s.sh * 0.02), 0.7 * s.k, a * 0.9);
  }

  void _cloud(Canvas c, Offset at, double sc, double alpha) {
    // One path of overlapping shapes, so a see-through cloud stays even.
    final path = Path()
      ..addRRect(RRect.fromRectAndRadius(Rect.fromCenter(center: at, width: 64 * sc, height: 18 * sc), Radius.circular(9 * sc)))
      ..addOval(Rect.fromCircle(center: at + Offset(-12 * sc, -7 * sc), radius: 11 * sc))
      ..addOval(Rect.fromCircle(center: at + Offset(7 * sc, -10 * sc), radius: 14 * sc));
    c.drawPath(path, Paint()..color = ink.cloud.withValues(alpha: alpha * (ink.dark ? 1 : 0.92)));
  }

  /// Soft glow behind the logo and a dashed orbit with three little planets.
  void _halo(Canvas c) {
    final lift = _seg(t, 0.03, 0.30, Curves.easeInOutCubic);
    if (lift <= 0) return;
    final accent = ink.p.accent;
    final glowR = 180.0 * s.tk;
    c.drawCircle(
      logo,
      glowR,
      Paint()
        ..shader = RadialGradient(colors: [
          accent.withValues(alpha: (ink.dark ? 0.28 : 0.16) * 0.7 * lift),
          accent.withValues(alpha: 0),
        ]).createShader(Rect.fromCircle(center: logo, radius: glowR)),
    );
    final o = _seg(t, 0.22, 0.46, Curves.easeOutBack);
    if (o <= 0) return;
    final oc = o.clamp(0.0, 1.0);
    final r = _Stage.logoSize / 2 + 15 * o;
    final rect = Rect.fromCircle(center: logo, radius: r);
    final ring = Paint()
      ..color = accent.withValues(alpha: 0.32 * oc)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4
      ..strokeCap = StrokeCap.round;
    const n = 40;
    for (var j = 0; j < n; j++) {
      c.drawArc(rect, t * 0.9 + j * 2 * math.pi / n, math.pi / n * 0.9, false, ring);
    }
    const planets = [_sunny, _coral, _teal];
    for (var j = 0; j < planets.length; j++) {
      final a = -math.pi / 2 + t * math.pi * 2 * 0.45 + j * 2 * math.pi / 3;
      final pos = logo + Offset(math.cos(a), math.sin(a)) * r;
      c.drawCircle(pos, 5.4 * oc, Paint()..color = ink.p.background);
      c.drawCircle(pos, 3.9 * oc, Paint()..color = planets[j]);
    }
  }

  // ── doodles ──

  static const _doodleList = [
    _Doodle(_DK.sparkle, 0.12, 0.10, _sunny, 22, 0.40),
    _Doodle(_DK.pencil, 0.86, 0.10, _coral, 30, 0.44, -0.7),
    _Doodle(_DK.book, 0.11, 0.305, _violet, 28, 0.48, -0.15),
    _Doodle(_DK.atom, 0.89, 0.295, _teal, 28, 0.52, 0.3),
    _Doodle(_DK.aplus, 0.17, 0.425, _coral, 26, 0.56, -0.18),
    _Doodle(_DK.bulb, 0.84, 0.425, _sunny, 26, 0.60, 0.12),
    _Doodle(_DK.sparkle, 0.66, 0.05, _violet, 13, 0.62),
    _Doodle(_DK.sparkle, 0.33, 0.06, _coral, 11, 0.66),
  ];

  void _doodles(Canvas c) {
    for (var j = 0; j < _doodleList.length; j++) {
      final d = _doodleList[j];
      final v = _seg(t, d.at, d.at + 0.14, _pop);
      if (v <= 0) continue;
      final bob = math.sin(t * math.pi * 2 * 1.5 + j * 1.7) * 3 * s.tk;
      final twinkle = d.kind == _DK.sparkle ? 1 + 0.18 * math.sin(t * math.pi * 2 * 2.2 + j) : 1.0;
      c.save();
      c.translate(s.fx(d.x), s.h * d.y + bob + (1 - v) * 12);
      c.rotate(d.rot + math.sin(t * math.pi * 2 * 0.8 + j) * 0.1 + (1 - v) * 0.6);
      c.scale(v * twinkle * d.size / 24 * s.tk);
      _drawDoodle(c, d.kind, d.color, ink.dark);
      c.restore();
    }
  }

  // ── land ──

  Path _hill(double Function(double) yAt) {
    final path = Path()..moveTo(0, yAt(0));
    for (double x = 8; x < s.w; x += 8) {
      path.lineTo(x, yAt(x));
    }
    path
      ..lineTo(s.w, yAt(s.w))
      ..lineTo(s.w, s.h + s.sh)
      ..lineTo(0, s.h + s.sh)
      ..close();
    return path;
  }

  Shader _vertical(Color a, Color b, double from) =>
      LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [a, b])
          .createShader(Rect.fromLTRB(0, from, s.w, s.h));

  void _farHills(Canvas c) {
    final v = _seg(t, 0.10, 0.34, _pop);
    if (v <= 0) return;
    c.save();
    c.translate(0, (1 - v) * s.sh * 0.7);
    c.drawPath(_hill(s.farY), Paint()..shader = _vertical(ink.farTop, ink.farBottom, s.top + s.sh * 0.2));
    _trees(c);
    _school(c);
    c.restore();
  }

  static const _treeAt = [(0.60, 1.0), (0.955, 0.85), (0.04, 0.9), (0.19, 1.1)];

  void _trees(Canvas c) {
    for (var j = 0; j < _treeAt.length; j++) {
      final (fx, size) = _treeAt[j];
      final v = _seg(t, 0.28 + j * 0.03, 0.42 + j * 0.03, _pop);
      if (v <= 0) continue;
      final x = s.fx(fx);
      c.save();
      c.translate(x, s.farY(x) + 3 * s.k);
      c.scale(s.k * size, s.k * size * v);
      c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-2, -12, 4, 12), const Radius.circular(1.5)),
          Paint()..color = ink.trunk);
      final crown = Path()
        ..addOval(Rect.fromCircle(center: const Offset(0, -22), radius: 10))
        ..addOval(Rect.fromCircle(center: const Offset(-7, -16), radius: 7))
        ..addOval(Rect.fromCircle(center: const Offset(7, -16.5), radius: 7.5));
      c.drawPath(crown, Paint()..color = ink.tree);
      c.drawCircle(const Offset(-3.5, -24.5), 4, Paint()..color = Colors.white.withValues(alpha: 0.2));
      c.restore();
    }
  }

  /// The school: two wings, a centre block with a clock, and a flag that
  /// goes up the pole.
  void _school(Canvas c) {
    final v = _seg(t, 0.26, 0.44, _pop);
    if (v <= 0) return;
    final at = s.schoolAt;
    final sc = 1.08 * s.k;
    c.save();
    c.translate(at.dx, at.dy);
    c.scale(sc, sc * v); // grows up out of the hill
    final wall = Paint()..color = ink.wall;
    final roof = Paint()..color = ink.roof;
    final win = Paint()..color = ink.window;
    final shade = Paint()..color = ink.wallShade;
    c.drawOval(Rect.fromCenter(center: const Offset(0, 1), width: 110, height: 7),
        Paint()..color = Colors.black.withValues(alpha: ink.shadowAlpha * 0.6));
    for (final x0 in const [-48.0, 16.0]) {
      c.drawRect(Rect.fromLTWH(x0, -34, 32, 34), wall);
      c.drawRect(Rect.fromLTWH(x0, -33, 32, 2.5), shade);
      c.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(x0 - 2.5, -38, 37, 5.5), const Radius.circular(2.5)), roof);
      for (final wx in [x0 + 5, x0 + 18]) {
        c.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(wx, -26, 9, 10), const Radius.circular(1.6)), win);
        c.drawLine(Offset(wx + 4.5, -26), Offset(wx + 4.5, -16), Paint()..color = ink.wall..strokeWidth = 1);
      }
    }
    c.drawRect(const Rect.fromLTWH(-18, -52, 36, 52), wall);
    c.drawPath(Path()..moveTo(-23, -51)..lineTo(0, -69)..lineTo(23, -51)..close(), roof);
    c.drawCircle(const Offset(0, -40), 6.5, Paint()..color = Colors.white);
    c.drawCircle(
        const Offset(0, -40),
        6.5,
        Paint()
          ..color = ink.roof
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.6);
    final hand = Paint()
      ..color = ink.face
      ..strokeWidth = 1.2
      ..strokeCap = StrokeCap.round;
    c.drawLine(const Offset(0, -40), const Offset(0, -44.2), hand);
    c.drawLine(const Offset(0, -40), const Offset(3, -40), hand);
    c.drawRRect(
        RRect.fromRectAndCorners(const Rect.fromLTWH(-7, -20, 14, 20),
            topLeft: const Radius.circular(7), topRight: const Radius.circular(7)),
        Paint()..color = ink.door);
    c.drawRect(const Rect.fromLTWH(-11, -2.5, 22, 2.5), shade);
    // Flag pole and a waving flag going up.
    c.drawLine(
        const Offset(0, -68),
        const Offset(0, -92),
        Paint()
          ..color = ink.pole
          ..strokeWidth = 1.6
          ..strokeCap = StrokeCap.round);
    final raise = _seg(t, 0.38, 0.60, Curves.easeInOut);
    final fy = _mix(-74, -92, raise);
    final wave = t * math.pi * 2 * 4;
    final flag = Path()..moveTo(0.8, fy);
    for (var i = 1; i <= 6; i++) {
      flag.lineTo(0.8 + i * 2.6, fy + math.sin(wave - i * 0.9) * 1.3 * i / 6);
    }
    for (var i = 6; i >= 0; i--) {
      flag.lineTo(0.8 + i * 2.6, fy + 9 + math.sin(wave - i * 0.9) * 1.3 * i / 6);
    }
    flag.close();
    c.drawPath(flag, Paint()..color = ink.p.accent);
    c.restore();
  }

  void _roadHill(Canvas c) {
    final v = _seg(t, 0.14, 0.38, _pop);
    if (v <= 0) return;
    c.save();
    c.translate(0, (1 - v) * s.sh * 0.7);
    c.drawPath(_hill(s.midY), Paint()..shader = _vertical(ink.midTop, ink.midBottom, s.top + s.sh * 0.4));
    final road = Path()..moveTo(0, s.midY(0) + s.sh * 0.03);
    for (double x = 8; x <= s.w + 8; x += 8) {
      road.lineTo(x, s.midY(x) + s.sh * 0.03);
    }
    for (double x = s.w + 8; x >= -8; x -= 8) {
      road.lineTo(x, s.midY(x) + s.sh * 0.09);
    }
    road.close();
    c.drawPath(road, Paint()..color = ink.road);
    final dash = Paint()
      ..color = ink.dash
      ..strokeWidth = 2.4 * s.k
      ..strokeCap = StrokeCap.round;
    final step = 24 * s.k;
    for (double x = 4; x < s.w; x += step) {
      final x2 = x + step * 0.45;
      c.drawLine(Offset(x, s.midY(x) + s.sh * 0.06), Offset(x2, s.midY(x2) + s.sh * 0.06), dash);
    }
    c.restore();
  }

  void _bus(Canvas c) {
    final u = _seg(t, _T.drive0, _T.drive1);
    if (u <= 0) return;
    final bs = s.busScale;
    final startX = -40.0 * bs;
    final x = _mix(startX, s.busX, Curves.easeOutCubic.transform(u));
    final speed = (1 - u) * (1 - u);
    final settle = _seg(t, _T.drive1, _T.drive1 + 0.12);
    final bob = u < 1 ? math.sin(t * 150) * 0.6 * speed : math.sin(settle * math.pi * 3) * (1 - settle) * 1.4;
    final y = s.roadY(x);
    if (speed > 0.01) {
      final puff = Paint();
      for (var j = 0; j < 4; j++) {
        final ph = (t * 9 + j / 4) % 1.0;
        puff.color = ink.puff.withValues(alpha: (1 - ph) * 0.6 * math.min(1.0, speed * 3));
        c.drawCircle(Offset(x - 29 * bs - ph * 18 * bs, y - 4 * bs - ph * 5 * bs), (1.5 + ph * 3.5) * bs, puff);
      }
    }
    c.save();
    c.translate(x, y);
    c.scale(bs);
    _drawBus(c, (x - startX) / (5.2 * bs), bob, _seg(t, _T.door0, _T.door1));
    c.restore();
  }

  /// Yellow school bus facing right; origin where the wheels meet the road.
  void _drawBus(Canvas c, double wheelTurn, double bob, double doorOpen) {
    const yellow = Color(0xFFFFC21A), dark = Color(0xFF1B1B2F), glass = Color(0xFFD6ECFF);
    c.drawOval(Rect.fromCenter(center: const Offset(0, -0.4), width: 50, height: 3.2),
        Paint()..color = Colors.black.withValues(alpha: ink.shadowAlpha * 0.7));
    c.save();
    c.translate(0, -bob);
    c.drawRRect(
      RRect.fromRectAndCorners(const Rect.fromLTWH(-28, -29, 56, 23),
          topLeft: const Radius.circular(5),
          topRight: const Radius.circular(11),
          bottomLeft: const Radius.circular(3),
          bottomRight: const Radius.circular(4)),
      Paint()..color = yellow,
    );
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-25, -29, 42, 2.2), const Radius.circular(1.1)),
        Paint()..color = const Color(0xFFFFDA70));
    c.drawRect(const Rect.fromLTWH(-28, -14.5, 56, 1.8), Paint()..color = dark);
    final g = Paint()..color = glass;
    for (var i = 0; i < 3; i++) {
      c.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(-24 + i * 9.0, -25.5, 7.2, 7.5), const Radius.circular(1.6)), g);
    }
    // Door: two glass panels that turn into the dark inside as it opens.
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(3.5, -25.5, 7, 18.5), const Radius.circular(1.6)),
        Paint()..color = Color.lerp(glass, const Color(0xFF3A3360), doorOpen)!);
    if (doorOpen < 1) {
      c.drawLine(const Offset(7, -25.5), const Offset(7, -7),
          Paint()
            ..color = const Color(0xFFE0A400).withValues(alpha: 1 - doorOpen)
            ..strokeWidth = 0.9);
    }
    c.drawPath(
        Path()
          ..moveTo(14, -25.5)
          ..lineTo(22.5, -25.5)
          ..quadraticBezierTo(27, -24, 27.5, -18)
          ..lineTo(14, -18)
          ..close(),
        g);
    c.drawCircle(const Offset(26.8, -10.5), 1.6, Paint()..color = Colors.white);
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(24, -8.2, 5, 2.4), const Radius.circular(1.2)), Paint()..color = dark);
    c.restore();
    for (final wx in const [-16.0, 17.0]) {
      final hub = Offset(wx, -5);
      c.drawCircle(hub, 5.2, Paint()..color = dark);
      c.drawCircle(hub, 2.4, Paint()..color = const Color(0xFFCBD0E4));
      final spoke = Paint()
        ..color = dark
        ..strokeWidth = 0.8;
      for (var j = 0; j < 3; j++) {
        final a = wheelTurn + j * 2 * math.pi / 3;
        c.drawLine(hub, hub + Offset(math.cos(a), math.sin(a)) * 2.2, spoke);
      }
    }
  }

  static const _flowerAt = [Offset(0.03, 0.35), Offset(0.255, 0.8), Offset(0.50, 0.42), Offset(0.745, 0.78), Offset(0.975, 0.5)];
  static const _tuftAt = [Offset(0.19, 0.3), Offset(0.44, 0.62), Offset(0.69, 0.25), Offset(0.92, 0.85), Offset(0.07, 0.9), Offset(0.56, 0.95)];

  void _frontGround(Canvas c) {
    final v = _seg(t, 0.18, 0.42, _pop);
    if (v <= 0) return;
    c.save();
    c.translate(0, (1 - v) * s.sh * 0.8);
    c.drawPath(_hill(s.frontY), Paint()..shader = _vertical(ink.groundTop, ink.groundBottom, s.top + s.sh * 0.6));
    final rim = Path()..moveTo(0, s.frontY(0));
    for (double x = 8; x <= s.w + 8; x += 8) {
      rim.lineTo(x, s.frontY(x));
    }
    c.drawPath(
        rim,
        Paint()
          ..color = Colors.white.withValues(alpha: ink.dark ? 0.08 : 0.24)
          ..style = PaintingStyle.stroke
          ..strokeWidth = 2);
    double depthY(double x, double d) => _mix(s.frontY(x) + 6 * s.k, s.feetY + 14 * s.k, d);
    final tuft = Paint()
      ..color = Colors.white.withValues(alpha: ink.dark ? 0.12 : 0.22)
      ..strokeWidth = 1.6 * s.k
      ..strokeCap = StrokeCap.round;
    for (final g in _tuftAt) {
      final x = s.fx(g.dx), y = depthY(x, g.dy);
      for (final dx in const [-3.5, 0.0, 3.5]) {
        c.drawLine(Offset(x + dx * 0.4 * s.k, y), Offset(x + dx * s.k, y - (dx == 0 ? 6 : 4.5) * s.k), tuft);
      }
    }
    for (var j = 0; j < _flowerAt.length; j++) {
      final f = _flowerAt[j];
      final pv = _seg(t, 0.40 + j * 0.03, 0.52 + j * 0.03, _pop);
      if (pv <= 0) continue;
      final x = s.fx(f.dx), y = depthY(x, f.dy);
      final r = 2.6 * s.k * pv;
      final petal = Paint()..color = Colors.white.withValues(alpha: ink.dark ? 0.8 : 0.95);
      for (var i = 0; i < 5; i++) {
        final a = i * 2 * math.pi / 5 + j;
        c.drawCircle(Offset(x, y) + Offset(math.cos(a), math.sin(a)) * r * 1.15, r, petal);
      }
      c.drawCircle(Offset(x, y), r * 0.8, Paint()..color = _sunny);
    }
    c.restore();
  }

  // ── students ──

  void _students(Canvas c) {
    final from = s.door;
    final flying = <int>[], landed = <int>[];
    for (var i = 0; i < _kids.length; i++) {
      final hs = _T.hop0 + _hopRank[i] * _T.hopGap;
      if (t <= hs) continue;
      (t >= hs + _T.hopLen ? landed : flying).add(i);
    }
    // Those still in the air are farther away, so they go behind.
    for (final i in [...flying, ...landed]) {
      _student(c, i, from);
    }
  }

  void _student(Canvas c, int i, Offset from) {
    final hs = _T.hop0 + _hopRank[i] * _T.hopGap, land = hs + _T.hopLen;
    final p = _seg(t, hs, land);
    final to = s.kidFeet(i);
    final x = _mix(from.dx, to.dx, p);
    final groundY = _mix(from.dy, to.dy, p);
    final arc = 70 * s.k;
    final lift = 4 * p * (1 - p) * arc;
    // Hopping towards us: small at the bus door, full size on the ground.
    final sc = s.kidScale * _mix(0.5, 1, Curves.easeOut.transform(p));
    final pose = _pose(i, land, p, (to.dx - from.dx).sign);

    final shadow = 1 - 0.5 * lift / arc;
    c.drawOval(Rect.fromCenter(center: Offset(x, groundY), width: 26 * sc * shadow, height: 5.5 * sc * shadow),
        Paint()..color = Colors.black.withValues(alpha: ink.shadowAlpha * shadow));

    final pos = Offset(x, groundY - lift);
    final fade = (p / 0.18).clamp(0.0, 1.0);
    if (fade < 1) {
      c.saveLayer(Rect.fromCircle(center: pos, radius: 90 * sc), Paint()..color = Colors.black.withValues(alpha: fade));
    } else {
      c.save();
    }
    c.translate(pos.dx, pos.dy);
    c.rotate(pose.lean);
    c.scale(sc * pose.sx, sc * pose.sy);
    _drawKid(c, _kids[i], pose);
    c.restore();
  }

  _Pose _pose(int i, double land, double p, double dir) {
    final o = _Pose();
    final wave = math.sin(t * math.pi * 2 * 8 + i * 1.3);
    if (p < 1) {
      // In the air: arms up, a little stretch, leaning into the hop.
      final air = math.sin(p * math.pi);
      o.left = o.right = 1.1 + 0.5 * air;
      o.sy = 1 + 0.07 * air;
      o.sx = 1 - 0.05 * air;
      o.lean = dir * 0.12 * air;
      o.swing = 0.35 * air;
      return o;
    }
    // Landing: squash, then a springy settle.
    final u = ((t - land) / 0.11).clamp(0.0, 1.0);
    final sq = (1 - u) * (1 - u) * math.cos(u * math.pi * 2.5);
    o.sy = 1 - 0.15 * sq;
    o.sx = 1 + 0.11 * sq;
    final settle = Curves.easeOut.transform(u);
    o.left = o.right = _mix(1.1, 0.22, settle);
    o.swing = 0.25 * math.sin(t * math.pi * 2 * 3 + i) * (1 - settle * 0.6);
    final up = _seg(t, land + 0.03, land + 0.10, Curves.easeOutBack);
    switch (i) {
      case 0: // waves
        o.left = _mix(o.left, 2.55 + 0.32 * wave, up);
      case 1: // raises the paper plane, throws it, then cheers
        final raise = _seg(t, land + 0.005, land + 0.04, Curves.easeOut);
        final swing = _seg(t, _T.plane0, _T.plane0 + 0.035, Curves.easeIn);
        final back = _seg(t, _T.plane0 + 0.035, _T.plane0 + 0.11, Curves.easeOut);
        o.right = _mix(_mix(_mix(o.right, 2.8, raise), 1.0, swing), 0.3, back);
        o.holdPlane = t >= land + 0.02 && t < _T.plane0;
        o.lean = -0.07 * math.sin(swing * math.pi);
        final cheer = _seg(t, 0.80, 0.88, Curves.easeOutBack);
        o.left = _mix(o.left, 2.3 + 0.16 * wave, cheer);
        o.right = _mix(o.right, 2.3 - 0.16 * wave, cheer);
      case 2: // cheers with both arms
        o.left = _mix(o.left, 2.35 + 0.2 * wave, up);
        o.right = _mix(o.right, 2.35 - 0.2 * wave, up);
      case 3: // waves
        o.right = _mix(o.right, 2.55 + 0.32 * wave, up);
    }
    o.blink = (t * 3.1 + i * 0.29) % 1.0 < 0.03 && t > land + 0.05;
    return o;
  }

  /// One student, front view, feet at the origin, about 66 units tall:
  /// uniform shirt and tie, shorts or skirt, school bag, own hair and face.
  void _drawKid(Canvas c, _Kid kid, _Pose pose) {
    final skin = Paint()..color = kid.skin;
    final hair = Paint()..color = kid.hairColor;
    final bag = Paint()..color = kid.bag;
    final shirt = Paint()..color = ink.shirt;
    final tie = Paint()..color = ink.tie;
    final bottoms = Paint()..color = ink.bottoms;

    // Legs, socks, shoes
    for (final lx in const [-6.6, 2.1]) {
      c.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(lx, -14, 4.5, 11), const Radius.circular(2)), skin);
      c.drawRect(Rect.fromLTWH(lx, -7, 4.5, 3.2), Paint()..color = Colors.white);
    }
    final shoe = Paint()..color = ink.shoe;
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-8.6, -4.4, 7.4, 4.4), const Radius.circular(2.2)), shoe);
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(1.2, -4.4, 7.4, 4.4), const Radius.circular(2.2)), shoe);

    // School bag, peeking out behind the body
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-14, -39, 28, 22), const Radius.circular(7)),
        Paint()..color = Color.lerp(kid.bag, Colors.black, 0.15)!);

    // Arms (short sleeves), behind the shirt and before the head, so the
    // sleeves join the shirt and a raised arm tucks behind the head.
    void arm(double side, double a) {
      c.save();
      c.translate(side * 8.3, -34);
      c.rotate(-side * a);
      c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-2.5, 0, 5, 12.5), const Radius.circular(2.5)), skin);
      c.drawCircle(const Offset(0, 12.6), 2.9, skin);
      c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-3.2, -2, 6.4, 6.5), const Radius.circular(3)), shirt);
      c.restore();
    }

    arm(-1, pose.left);
    arm(1, pose.right);
    // Shorts or skirt
    if (kid.skirt) {
      c.drawPath(
          Path()
            ..moveTo(-9, -22)
            ..lineTo(9, -22)
            ..lineTo(12, -11.5)
            ..quadraticBezierTo(0, -10, -12, -11.5)
            ..close(),
          bottoms);
      final pleat = Paint()
        ..color = Colors.white.withValues(alpha: 0.16)
        ..strokeWidth = 0.8;
      c.drawLine(const Offset(-4, -21), const Offset(-5.6, -11.2), pleat);
      c.drawLine(const Offset(0, -21), const Offset(0, -10.6), pleat);
      c.drawLine(const Offset(4, -21), const Offset(5.6, -11.2), pleat);
    } else {
      c.drawRRect(
          RRect.fromRectAndCorners(const Rect.fromLTWH(-9.5, -22, 19, 10),
              bottomLeft: const Radius.circular(2), bottomRight: const Radius.circular(2)),
          bottoms);
      c.drawLine(const Offset(0, -17), const Offset(0, -12),
          Paint()
            ..color = Colors.black.withValues(alpha: 0.25)
            ..strokeWidth = 0.8);
    }

    // Shirt, bag straps, collar, tie
    c.drawRRect(
        RRect.fromRectAndCorners(const Rect.fromLTWH(-9.5, -37, 19, 16.5),
            topLeft: const Radius.circular(7),
            topRight: const Radius.circular(7),
            bottomLeft: const Radius.circular(3),
            bottomRight: const Radius.circular(3)),
        shirt);
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-7.8, -36.2, 3, 14), const Radius.circular(1.5)), bag);
    c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(4.8, -36.2, 3, 14), const Radius.circular(1.5)), bag);
    final collar = Paint()..color = Color.lerp(ink.shirt, ink.tie, 0.14)!;
    c.drawPath(Path()..moveTo(-1.4, -36.8)..lineTo(-5.6, -36.6)..lineTo(-2.6, -33)..close(), collar);
    c.drawPath(Path()..moveTo(1.4, -36.8)..lineTo(5.6, -36.6)..lineTo(2.6, -33)..close(), collar);
    c.drawRect(const Rect.fromLTWH(-1.5, -36.2, 3, 2.3), tie);
    c.drawPath(
        Path()
          ..moveTo(-1.7, -33.9)
          ..lineTo(1.7, -33.9)
          ..lineTo(1.3, -26.5)
          ..lineTo(0, -25)
          ..lineTo(-1.3, -26.5)
          ..close(),
        tie);

    if (pose.holdPlane) {
      final hp = _Stage.handLocal(pose.right);
      c.save();
      c.translate(hp.dx, hp.dy);
      c.rotate(-1.1);
      c.scale(0.5);
      _paperPlane(c, ink.p.accent);
      c.restore();
    }

    // Hair that sits behind the head
    switch (kid.hair) {
      case _Hair.pigtails:
        for (final side in const [-1.0, 1.0]) {
          c.save();
          c.translate(side * 16.5, -42);
          c.rotate(side * (0.3 + pose.swing * 0.5));
          c.drawOval(Rect.fromCenter(center: Offset.zero, width: 8.5, height: 14), hair);
          c.restore();
        }
      case _Hair.ponytail:
        c.save();
        c.translate(10, -58);
        c.rotate(pose.swing);
        c.drawPath(
            Path()
              ..moveTo(0, 0)
              ..cubicTo(12, -4, 16, 10, 11, 22)
              ..cubicTo(8, 14, 4, 8, -1, 5)
              ..close(),
            hair);
        c.restore();
      case _Hair.short:
      case _Hair.curly:
        break;
    }

    // Head and ears
    c.drawCircle(const Offset(-13, -48.5), 3, skin);
    c.drawCircle(const Offset(13, -48.5), 3, skin);
    c.drawCircle(const Offset(0, -49.5), 13.5, skin);

    // Hair on top
    switch (kid.hair) {
      case _Hair.short:
        c.drawPath(
            Path()
              ..moveTo(-14.2, -46)
              ..cubicTo(-15.5, -58, -8, -65.5, 0.5, -65)
              ..cubicTo(9, -64.5, 15.5, -59, 14.2, -46)
              ..cubicTo(13, -50.5, 11.5, -53, 9.5, -54)
              ..cubicTo(5, -52, -2, -52.5, -6, -56)
              ..cubicTo(-8, -53, -11, -51, -14.2, -46)
              ..close(),
            hair);
      case _Hair.pigtails:
        c.drawPath(
            Path()
              ..moveTo(-14.3, -45)
              ..cubicTo(-15.5, -59, -7.5, -65.5, 0, -65.2)
              ..cubicTo(7.5, -65.5, 15.5, -59, 14.3, -45)
              ..cubicTo(13.2, -50, 9, -55.5, 1, -55.8)
              ..lineTo(-1, -55.8)
              ..cubicTo(-9, -55.5, -13.2, -50, -14.3, -45)
              ..close(),
            hair);
        final tieColor = Paint()..color = kid.accessory;
        c.drawCircle(const Offset(-14.8, -47.5), 2.4, tieColor);
        c.drawCircle(const Offset(14.8, -47.5), 2.4, tieColor);
      case _Hair.curly:
        c.drawOval(Rect.fromCenter(center: const Offset(0, -56), width: 29, height: 17), hair);
        for (var deg = -170; deg <= -10; deg += 20) {
          final a = deg * math.pi / 180;
          c.drawCircle(const Offset(0, -50.5) + Offset(math.cos(a), math.sin(a)) * 12.8, 4.8, hair);
        }
        for (final cx in const [-8.0, -3.0, 2.5, 7.5]) {
          c.drawCircle(Offset(cx, -55.5), 3.6, hair);
        }
      case _Hair.ponytail:
        c.drawPath(
            Path()
              ..moveTo(-14.3, -44)
              ..cubicTo(-15.5, -59, -7.5, -65.5, 0, -65.2)
              ..cubicTo(7.5, -65.5, 15.5, -59, 14.3, -44)
              ..cubicTo(13, -49, 10.5, -53, 6, -54.5)
              ..cubicTo(1, -56, -6, -54, -9.5, -55)
              ..cubicTo(-12, -52, -13.5, -49, -14.3, -44)
              ..close(),
            hair);
        c.drawArc(
            Rect.fromCircle(center: const Offset(0, -50), radius: 12.6),
            math.pi * 1.12,
            math.pi * 0.76,
            false,
            Paint()
              ..color = kid.accessory
              ..style = PaintingStyle.stroke
              ..strokeWidth = 2.4
              ..strokeCap = StrokeCap.round);
    }

    // Face
    final faceInk = Paint()..color = ink.face;
    for (final side in const [-1.0, 1.0]) {
      final eye = Offset(side * 4.6, -47.8);
      if (pose.blink) {
        c.drawLine(eye - const Offset(1.8, 0), eye + const Offset(1.8, 0),
            Paint()
              ..color = ink.face
              ..strokeWidth = 1.2
              ..strokeCap = StrokeCap.round);
      } else {
        c.drawOval(Rect.fromCenter(center: eye, width: 3.4, height: 4.0), faceInk);
        c.drawCircle(eye + const Offset(0.7, -0.9), 0.75, Paint()..color = Colors.white);
      }
      c.drawCircle(Offset(side * 8.4, -43.6), 2.3, Paint()..color = const Color(0xFFFF7B7B).withValues(alpha: 0.4));
    }
    if (kid.openSmile) {
      c.drawPath(
          Path()
            ..moveTo(-3, -43.4)
            ..quadraticBezierTo(0, -38.4, 3, -43.4)
            ..close(),
          faceInk);
      c.drawOval(Rect.fromCenter(center: const Offset(0, -41.4), width: 2.8, height: 1.4), Paint()..color = const Color(0xFFFF8A8A));
    } else {
      c.drawPath(
          Path()
            ..moveTo(-2.7, -43.2)
            ..quadraticBezierTo(0, -40.4, 2.7, -43.2),
          Paint()
            ..color = ink.face
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.3
            ..strokeCap = StrokeCap.round);
    }
    if (kid.glasses) {
      final frame = Paint()
        ..color = ink.face
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.1;
      c.drawCircle(const Offset(-4.6, -47.8), 3.8, frame);
      c.drawCircle(const Offset(4.6, -47.8), 3.8, frame);
      c.drawLine(const Offset(-0.8, -48.2), const Offset(0.8, -48.2), frame);
    }
  }

  @override
  bool shouldRepaint(covariant _ScenePainter old) =>
      old.t != t || old.logo != logo || old.s.w != s.w || old.s.h != s.h || old.ink.dark != ink.dark || old.ink.p != ink.p;
}

// ─────────────────────────────── paper plane ────────────────────────────────

class _PlanePainter extends CustomPainter {
  _PlanePainter({required this.t, required this.s, required this.accent});
  final double t;
  final _Stage s;
  final Color accent;

  @override
  void paint(Canvas c, Size size) {
    if (t <= _T.plane0 || t >= _T.plane1) return;
    final p = _seg(t, _T.plane0, _T.plane1, Curves.easeInOutSine);
    // Leaves the hand of the student holding it up.
    final from = s.kidFeet(1) + _Stage.handLocal(2.8) * s.kidScale;
    final m = s.planePath(from).computeMetrics().first;
    final len = m.length, d = len * p;
    final fade = 1 - _seg(p, 0.8, 1.0);

    // Dashed trail, fading towards its tail.
    final tail = math.max(0.0, d - len * 0.36);
    final dash = Paint()
      ..strokeWidth = 2.0 * s.tk
      ..strokeCap = StrokeCap.round;
    final step = 10 * s.tk, seg = 4.5 * s.tk;
    for (double x = tail; x < d - 16 * s.tk; x += step) {
      final a = (x - tail) / math.max(1.0, d - tail);
      dash.color = accent.withValues(alpha: 0.5 * a * fade);
      c.drawLine(m.getTangentForOffset(x)!.position, m.getTangentForOffset(math.min(x + seg, d))!.position, dash);
    }

    final tan = m.getTangentForOffset(d)!;
    c.save();
    c.translate(tan.position.dx, tan.position.dy);
    c.rotate(-tan.angle);
    c.scale(0.5 * s.kidScale + 0.6 * s.tk * math.sin(p * math.pi));
    _paperPlane(c, accent);
    c.restore();
  }

  @override
  bool shouldRepaint(covariant _PlanePainter old) => old.t != t || old.s.w != s.w || old.s.h != s.h || old.accent != accent;
}

/// Paper plane pointing right, about 26 units long, centred on the origin.
void _paperPlane(Canvas c, Color accent) {
  final top = Path()
    ..moveTo(13, 0)
    ..lineTo(-13, -9)
    ..lineTo(-7, 0)
    ..close();
  final under = Path()
    ..moveTo(13, 0)
    ..lineTo(-7, 0)
    ..lineTo(-11, 6.5)
    ..close();
  final edge = Paint()
    ..color = accent
    ..style = PaintingStyle.stroke
    ..strokeWidth = 1.1
    ..strokeJoin = StrokeJoin.round;
  c.drawPath(under, Paint()..color = const Color(0xFFDCD6FA));
  c.drawPath(top, Paint()..color = Colors.white);
  c.drawPath(under, edge);
  c.drawPath(top, edge);
}

// ───────────────────────────────── doodles ──────────────────────────────────

enum _DK { sparkle, pencil, book, atom, aplus, bulb }

class _Doodle {
  const _Doodle(this.kind, this.x, this.y, this.color, this.size, this.at, [this.rot = 0]);
  final _DK kind;
  final double x, y; // position as fractions of content width / screen height
  final Color color;
  final double size, at, rot;
}

/// A small school doodle in a 24-unit box centred on the origin.
void _drawDoodle(Canvas c, _DK kind, Color col, bool dark) {
  final stroke = Paint()
    ..color = col
    ..style = PaintingStyle.stroke
    ..strokeWidth = 2
    ..strokeCap = StrokeCap.round
    ..strokeJoin = StrokeJoin.round;
  final fill = Paint()..color = col;
  switch (kind) {
    case _DK.sparkle:
      const r = 12.0, q = r * 0.14;
      c.drawPath(
          Path()
            ..moveTo(0, -r)
            ..quadraticBezierTo(q, -q, r, 0)
            ..quadraticBezierTo(q, q, 0, r)
            ..quadraticBezierTo(-q, q, -r, 0)
            ..quadraticBezierTo(-q, -q, 0, -r)
            ..close(),
          fill);
    case _DK.pencil:
      c.drawRRect(RRect.fromRectAndRadius(const Rect.fromLTWH(-10, -3.6, 15, 7.2), const Radius.circular(1)), fill);
      c.drawLine(const Offset(-10, 0), const Offset(5, 0),
          Paint()
            ..color = Colors.white.withValues(alpha: 0.35)
            ..strokeWidth = 1);
      c.drawRect(const Rect.fromLTWH(-13, -3.6, 3, 7.2), Paint()..color = const Color(0xFFC9C6D8));
      c.drawRRect(
          RRect.fromRectAndCorners(const Rect.fromLTWH(-17, -3.6, 4.2, 7.2),
              topLeft: const Radius.circular(2.2), bottomLeft: const Radius.circular(2.2)),
          Paint()..color = const Color(0xFFFF9EB5));
      c.drawPath(Path()..moveTo(5, -3.6)..lineTo(11.5, 0)..lineTo(5, 3.6)..close(), Paint()..color = const Color(0xFFFFE1B5));
      c.drawPath(Path()..moveTo(9.2, -1.3)..lineTo(11.5, 0)..lineTo(9.2, 1.3)..close(), Paint()..color = const Color(0xFF3A3150));
    case _DK.book:
      final page = Paint()..color = dark ? const Color(0xFF26233A) : Colors.white;
      final left = Path()
        ..moveTo(0, -5)
        ..quadraticBezierTo(-5.5, -8.5, -12, -7)
        ..lineTo(-12, 7.5)
        ..quadraticBezierTo(-5.5, 6, 0, 9)
        ..close();
      final right = Path()
        ..moveTo(0, -5)
        ..quadraticBezierTo(5.5, -8.5, 12, -7)
        ..lineTo(12, 7.5)
        ..quadraticBezierTo(5.5, 6, 0, 9)
        ..close();
      c.drawPath(left, page);
      c.drawPath(right, page);
      c.drawPath(left, stroke);
      c.drawPath(right, stroke);
      final line = Paint()
        ..color = col.withValues(alpha: 0.6)
        ..strokeWidth = 1.3
        ..strokeCap = StrokeCap.round;
      for (final y in const [-2.0, 1.5]) {
        c.drawLine(Offset(-9, y), Offset(-3, y + 0.8), line);
        c.drawLine(Offset(3, y + 0.8), Offset(9, y), line);
      }
    case _DK.atom:
      final orbit = Paint()
        ..color = col
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.7;
      for (final a in const [0.0, math.pi / 3, 2 * math.pi / 3]) {
        c.save();
        c.rotate(a);
        c.drawOval(Rect.fromCenter(center: Offset.zero, width: 25, height: 9), orbit);
        c.restore();
      }
      c.drawCircle(Offset.zero, 2.8, fill);
    case _DK.aplus:
      c.drawCircle(
          Offset.zero,
          13,
          Paint()
            ..color = col.withValues(alpha: 0.55)
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.6);
      final tp = TextPainter(
        text: TextSpan(
            text: 'A+', style: TextStyle(fontFamily: AppTheme.fontFamily, fontSize: 13, fontWeight: FontWeight.w700, color: col)),
        textDirection: TextDirection.ltr,
      )..layout();
      tp.paint(c, Offset(-tp.width / 2, -tp.height / 2));
    case _DK.bulb:
      c.drawCircle(const Offset(0, -3), 7.5, Paint()..color = col.withValues(alpha: 0.22));
      c.drawCircle(const Offset(0, -3), 7.5, stroke);
      c.drawLine(const Offset(-3.5, 5.6), const Offset(3.5, 5.6), stroke);
      c.drawLine(const Offset(-2.6, 8.4), const Offset(2.6, 8.4), stroke);
      c.drawPath(
          Path()
            ..moveTo(-2.6, -2)
            ..lineTo(-1.3, 0.4)
            ..lineTo(0, -2)
            ..lineTo(1.3, 0.4)
            ..lineTo(2.6, -2),
          Paint()
            ..color = col
            ..style = PaintingStyle.stroke
            ..strokeWidth = 1.2
            ..strokeJoin = StrokeJoin.round);
      for (final r in const [
        [0.0, -13.5, 0.0, -16.5],
        [-8.6, -10.2, -10.8, -12.4],
        [8.6, -10.2, 10.8, -12.4],
      ]) {
        c.drawLine(Offset(r[0], r[1]), Offset(r[2], r[3]), stroke);
      }
  }
}

/// Hand-drawn crayon wave under "eCampus".
class _SquigglePainter extends CustomPainter {
  _SquigglePainter(this.v, this.color);
  final double v;
  final Color color;

  @override
  void paint(Canvas c, Size size) {
    if (v <= 0) return;
    final w = size.width, h = size.height;
    final path = Path()..moveTo(0, h * 0.6);
    const n = 48;
    for (var i = 1; i <= n; i++) {
      final f = i / n;
      path.lineTo(w * f, h * 0.55 + math.sin(f * math.pi * 4) * h * 0.2 - f * h * 0.1);
    }
    final m = path.computeMetrics().first;
    c.drawPath(
      m.extractPath(0, m.length * v),
      Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = h * 0.3
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );
  }

  @override
  bool shouldRepaint(covariant _SquigglePainter old) => old.v != v || old.color != color;
}
