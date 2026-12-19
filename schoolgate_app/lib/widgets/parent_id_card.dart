import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:qr/qr.dart';
import '../models/parent_card.dart';
import '../utils/photo.dart';

/// The front of the school's parent ID card, the same as the one the website prints:
/// same picture, positions, sizes and QR code as `ParentIdCardFront` in
/// src/components/id-cards/ParentIdCard.tsx. Change both together.
///
/// The website's file for printing (html2canvas) draws each text lower than the website's own
/// preview does. `drop` below is that difference, so the card here matches the printed one.
///
/// The picture (assets/parent_id_front.webp) holds the school's name and logo: like the app
/// icon, each school's app is built with its own, made from that school's public/id-card/front.png.
class ParentIdCardFront extends StatelessWidget {
  static const double width = 600, height = 378;

  final ParentCard card;
  final ParentCardPerson? person;
  final DateTime today;
  const ParentIdCardFront({super.key, required this.card, required this.person, required this.today});

  // Positions on the 3451 × 2177 picture, as on the website.
  static double _x(double v) => v / 3451 * width;
  static double _y(double v) => v / 2177 * height;
  static double _pt(double points) => points * 96 / 72;

  static const _ink = Color(0xFF111111);
  static const _type = 'UniversTypewriter';
  static const _photo = (x: 204.0, y: 668.0, w: 925.0, h: 1096.0);

  static TextStyle _style(double points, {bool bold = true, String family = _type, double height = 1.3, double spacing = 0}) => TextStyle(
        inherit: false,
        color: _ink,
        fontFamily: family,
        fontSize: _pt(points),
        fontWeight: bold ? FontWeight.w700 : FontWeight.w400,
        height: height,
        letterSpacing: spacing,
        textBaseline: TextBaseline.alphabetic,
        leadingDistribution: TextLeadingDistribution.even, // as in a browser
      );

  static TextPainter _measure(String text, TextStyle style, double maxWidth) =>
      TextPainter(text: TextSpan(text: text, style: style), textDirection: TextDirection.ltr)..layout(maxWidth: maxWidth);

  static double _fitWidth(String text, double maxWidth, double points) {
    var size = points;
    while (size > 6 && _measure(text, _style(size), double.infinity).width > maxWidth) {
      size -= 0.25;
    }
    return size;
  }

  static double _fitLines(String text, double maxWidth, int lines, double points) {
    var size = points;
    while (size > 3 && _measure(text, _style(size, bold: false, height: 1.1), maxWidth).computeLineMetrics().length > lines) {
      size -= 0.25;
    }
    return size;
  }

  static String _titleCase(String s) =>
      s.toLowerCase().replaceAllMapped(RegExp(r'(^|[^a-z0-9])([a-z])'), (m) => '${m[1]}${m[2]!.toUpperCase()}');

  static String _phone(String s) => s.replaceFirstMapped(RegExp(r'(\d{3})(\d{3})(\d{4})'), (m) => '${m[1]} ${m[2]} ${m[3]}');

  static String _day(int y, int m, int d) => '$y ${'$m'.padLeft(2, '0')} ${'$d'.padLeft(2, '0')}';

  Widget _line(double x, double y, double h, double drop, String text, double points) => Positioned(
        left: _x(x),
        top: _y(y) + drop,
        child: ConstrainedBox(
          constraints: BoxConstraints(minHeight: _y(h)),
          child: Center(widthFactor: 1, heightFactor: 1, child: Text(text, softWrap: false, style: _style(points))),
        ),
      );

  @override
  Widget build(BuildContext context) {
    const dash = '\u2014';
    String or(String? v) => v == null || v.isEmpty ? dash : v;
    final name = or(_titleCase(person?.name ?? ''));
    final address = or(card.address);
    final addressWidth = _x(966.9) + 4; // letters are a hair wider here than in a browser

    return Semantics(
      label: 'Parent identity card, $name, number ${card.parentId}',
      excludeSemantics: true,
      child: MediaQuery.withNoTextScaling(
        child: FittedBox(
          child: SizedBox(
            width: width,
            height: height,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: Stack(
                children: [
                  Positioned.fill(child: Image.asset('assets/parent_id_front.webp', fit: BoxFit.fill, filterQuality: FilterQuality.medium)),
                  Positioned(
                    left: _x(_photo.x),
                    top: _y(477.76) + 10,
                    width: _x(_photo.w),
                    height: _y(110.48),
                    child: OverflowBox(
                      maxHeight: double.infinity,
                      child: FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(card.parentId, softWrap: false, style: _style(14.4, family: 'GeneralSans', spacing: _pt(14.4) * 0.2)),
                      ),
                    ),
                  ),
                  Positioned(
                    left: _x(_photo.x),
                    top: _y(_photo.y),
                    width: _x(_photo.w),
                    height: _y(_photo.h),
                    child: Container(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(1),
                        border: Border.all(color: const Color(0x82000000), width: 3),
                      ),
                      child: _photoImage(person?.photoUrl ?? ''),
                    ),
                  ),
                  Positioned(
                    left: 215.1,
                    top: 130.2 + 13,
                    child: Transform.scale(
                      scale: 1.4,
                      alignment: Alignment.topLeft,
                      child: Text(name, softWrap: false, style: _style(_fitWidth(name, 107.1, 10.4))),
                    ),
                  ),
                  _line(1242.02, 990.86, 124.35, 11.5, person?.gender ?? dash, 14.9),
                  _line(1554.03, 1021.32, 92.89, 8.5, or(_phone(card.phone)), 10.64),
                  Positioned(
                    left: _x(1237.43),
                    top: _y(1264.76) + 6.5,
                    width: addressWidth,
                    child: Text(address, style: _style(_fitLines(address, addressWidth * 0.82, 3, 7), bold: false, height: 1.1)),
                  ),
                  Positioned(
                    left: _x(1239.43),
                    top: _y(1599.76) + 6.5,
                    child: Text(or(person?.email), softWrap: false, style: _style(7, bold: false)),
                  ),
                  Positioned(
                    left: width * 0.6644,
                    top: height * 0.4789,
                    width: width * 0.2469,
                    height: height * 0.3624,
                    child: Container(
                      padding: const EdgeInsets.all(5),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(3)),
                      child: AspectRatio(aspectRatio: 1, child: CustomPaint(painter: QrPainter(card.parentId))),
                    ),
                  ),
                  // The website prints the day of printing here; on the phone that is today.
                  _line(1199.03, 1987.45, 81.9, 6.5, _day(today.year, today.month, today.day), 9.2),
                  _line(1848.03, 1988.45, 81.9, 6.5, _day(card.expiryYear, 4, 30), 9.2),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  static Widget _photoImage(String url) {
    const empty = Center(child: Icon(Icons.person_rounded, size: 72, color: Color(0xFFC9CCD6)));
    if (!url.startsWith('http')) return empty;
    return CachedNetworkImage(
      imageUrl: cardPhotoUrl(url),
      cacheManager: PhotoCache.instance,
      fit: BoxFit.cover,
      width: double.infinity,
      height: double.infinity,
      fadeInDuration: Duration.zero,
      fadeOutDuration: Duration.zero,
      placeholder: (_, __) => empty,
      errorWidget: (_, __, ___) => empty,
    );
  }
}

/// A QR code with exactly [data] in it, black on the card's white box.
class QrPainter extends CustomPainter {
  final String data;
  final QrImage _qr;
  QrPainter(this.data) : _qr = QrImage(QrCode.fromData(data: data, errorCorrectLevel: QrErrorCorrectLevel.M));

  @override
  void paint(Canvas canvas, Size size) {
    final n = _qr.moduleCount;
    final m = size.width / n;
    final path = Path();
    for (var row = 0; row < n; row++) {
      for (var col = 0; col < n; col++) {
        if (_qr.isDark(row, col)) path.addRect(Rect.fromLTWH(col * m, row * m, m, m));
      }
    }
    canvas.drawPath(path, Paint()..color = Colors.black..isAntiAlias = false);
  }

  @override
  bool shouldRepaint(QrPainter old) => old.data != data;
}
