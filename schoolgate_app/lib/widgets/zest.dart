import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/app_theme.dart';
import 'photo_avatar.dart';

/// Shared building blocks for the "Zest" look used across every role:
/// soft rounded surfaces (no borders in dark), ring icons, yellow / orange
/// hero cards, pill call-to-actions with a small dark circle icon, check
/// circles and a floating bottom bar. Colours always come from
/// `context.palette`, so each piece follows the light / dark theme.

const double kZestRadius = 22;
const double kZestCap = 22;
const double kZestGutter = 18;

/// Charcoal top area with a rounded sheet edge under it. Children read the
/// header palette, so text and buttons turn light automatically.
class ZestHeader extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? sheetColor;
  const ZestHeader({super.key, required this.child, this.padding = const EdgeInsets.fromLTRB(kZestGutter, 10, kZestGutter, 18), this.sheetColor});

  @override
  Widget build(BuildContext context) {
    final sheet = sheetColor ?? context.palette.background;
    final base = Theme.of(context);
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent),
      child: Container(
        color: AppPalette.header.background,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            SafeArea(
              bottom: false,
              child: Theme(
                data: base.copyWith(extensions: const [AppPalette.header]),
                child: Padding(padding: padding, child: child),
              ),
            ),
            Container(
              height: kZestCap,
              width: double.infinity,
              decoration: BoxDecoration(color: sheet, borderRadius: const BorderRadius.vertical(top: Radius.circular(kZestCap + 8))),
            ),
          ],
        ),
      ),
    );
  }
}

/// "Welcome back," + name, avatar on the left and round outline icon buttons
/// on the right (reference: dark home).
class ZestGreetingHeader extends StatelessWidget {
  final String name;
  final String greeting;
  final String? subtitle;
  final List<Widget> actions;
  final Widget? avatar;
  final String? photoUrl;

  const ZestGreetingHeader({
    super.key,
    required this.name,
    this.greeting = 'Welcome back,',
    this.subtitle,
    this.actions = const [],
    this.avatar,
    this.photoUrl,
  });

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Row(
      children: [
        avatar ?? ZestAvatar(name: name, size: 46, photoUrl: photoUrl),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(greeting, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: p.textSecondary, letterSpacing: 0)),
              const SizedBox(height: 1),
              Text(
                name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.3),
              ),
              if (subtitle != null)
                Text(subtitle!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: p.textTertiary, letterSpacing: 0)),
            ],
          ),
        ),
        for (final a in actions) ...[const SizedBox(width: 8), a],
      ],
    );
  }
}

/// Photo (cached thumbnail) or initial-letter avatar on a tinted disc.
class ZestAvatar extends StatelessWidget {
  final String name;
  final double size;
  final String? photoUrl;
  const ZestAvatar({super.key, required this.name, this.size = 46, this.photoUrl});

  @override
  Widget build(BuildContext context) {
    if (photoUrl != null && photoUrl!.trim().isNotEmpty) {
      return PhotoAvatar(name: name, photoUrl: photoUrl, size: size);
    }
    final p = context.palette;
    final initial = name.trim().isNotEmpty ? name.trim()[0].toUpperCase() : '?';
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: p.accentSoft, shape: BoxShape.circle),
      child: Text(initial, style: TextStyle(fontSize: size * 0.4, fontWeight: FontWeight.w600, color: p.accent)),
    );
  }
}

/// Round outline icon button (bell / calendar in the references).
class ZestCircleButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;
  final bool dot;
  final double size;
  final Color? color;
  final bool filled;
  final String? tooltip;

  const ZestCircleButton({
    super.key,
    required this.icon,
    this.onTap,
    this.dot = false,
    this.size = 44,
    this.color,
    this.filled = false,
    this.tooltip,
  });

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final btn = Material(
      color: filled ? p.surface : p.surface.withValues(alpha: 0),
      shape: CircleBorder(side: filled ? BorderSide.none : BorderSide(color: p.border, width: 1.2)),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap == null
            ? null
            : () {
                HapticFeedback.selectionClick();
                onTap!();
              },
        child: SizedBox(
          width: size,
          height: size,
          child: Stack(
            alignment: Alignment.center,
            children: [
              Icon(icon, size: size * 0.46, color: color ?? p.textPrimary),
              if (dot)
                Positioned(
                  top: size * 0.22,
                  right: size * 0.25,
                  child: Container(width: 7, height: 7, decoration: BoxDecoration(color: p.accent, shape: BoxShape.circle)),
                ),
            ],
          ),
        ),
      ),
    );
    return tooltip == null ? btn : Tooltip(message: tooltip!, child: btn);
  }
}

/// Inner-page header: round back button, centred title, optional trailing icon.
class ZestTopBar extends StatelessWidget implements PreferredSizeWidget {
  final String title;
  final VoidCallback? onBack;
  final Widget? trailing;
  final bool showBack;

  const ZestTopBar({super.key, required this.title, this.onBack, this.trailing, this.showBack = true});

  @override
  Size get preferredSize => const Size.fromHeight(60 + kZestCap);

  @override
  Widget build(BuildContext context) {
    return ZestHeader(
      padding: const EdgeInsets.symmetric(horizontal: 12),
      child: SizedBox(
        height: 60,
        child: Builder(builder: (context) {
          final p = context.palette;
          return Row(
            children: [
              SizedBox(
                width: 48,
                child: showBack
                    ? Center(
                        child: ZestCircleButton(
                          icon: Icons.arrow_back_rounded,
                          filled: true,
                          size: 42,
                          onTap: onBack ?? () => Navigator.of(context).maybePop(),
                        ),
                      )
                    : null,
              ),
              Expanded(
                child: Text(
                  title,
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.2),
                ),
              ),
              SizedBox(
                width: 48,
                child: trailing == null ? null : IconTheme(data: IconThemeData(color: p.textPrimary), child: trailing!),
              ),
            ],
          );
        }),
      ),
    );
  }
}

/// Raised rounded tile holding an accent icon (the call / chat tiles in the
/// reference). [progress] is accepted for API compatibility.
class ZestRingIcon extends StatelessWidget {
  final IconData icon;
  final Color color;
  final double progress;
  final double size;
  final Color? fill;

  const ZestRingIcon({super.key, required this.icon, required this.color, this.progress = 0.72, this.size = 52, this.fill});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: fill ?? (context.isDark ? p.surfaceAlt : Colors.white),
        borderRadius: BorderRadius.circular(size * 0.32),
        boxShadow: context.isDark ? null : [BoxShadow(color: p.shadow, blurRadius: 12, offset: const Offset(0, 4))],
      ),
      child: Icon(icon, size: size * 0.46, color: color),
    );
  }
}

/// Big progress ring with a centred label (the "90%" on the Daily Score card).
class ZestProgressRing extends StatelessWidget {
  final double progress;
  final double size;
  final Color color;
  final Color track;
  final Widget? center;
  final double stroke;

  const ZestProgressRing({
    super.key,
    required this.progress,
    required this.color,
    required this.track,
    this.size = 86,
    this.center,
    this.stroke = 9,
  });

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _RingPainter(progress: progress.clamp(0.0, 1.0), color: color, track: track, stroke: stroke, knob: true),
        child: Center(child: center),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  final double progress;
  final Color color;
  final Color track;
  final double stroke;
  final bool knob;

  _RingPainter({required this.progress, required this.color, required this.track, required this.stroke, this.knob = false});

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset(stroke / 2, stroke / 2) & Size(size.width - stroke, size.height - stroke);
    final base = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..color = track;
    canvas.drawArc(rect, 0, math.pi * 2, false, base);
    if (progress <= 0) return;
    final arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..color = color;
    const start = -math.pi / 2;
    final sweep = math.pi * 2 * progress;
    canvas.drawArc(rect, start, sweep, false, arc);
    if (knob) {
      final r = rect.width / 2;
      final c = rect.center;
      final end = Offset(c.dx + r * math.cos(start + sweep), c.dy + r * math.sin(start + sweep));
      canvas.drawCircle(end, stroke * 0.55, Paint()..color = track.withOpacity(1));
      canvas.drawCircle(end, stroke * 0.3, Paint()..color = color);
    }
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) =>
      old.progress != progress || old.color != color || old.track != track || old.stroke != stroke;
}

/// Ring icon + big title + subtitle, centred (top of the widget screens).
class ZestScoreHeader extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String title;
  final String? strong; // bold lead-in of the subtitle, e.g. "1/6"
  final String? subtitle;
  final double progress;

  const ZestScoreHeader({
    super.key,
    required this.icon,
    required this.color,
    required this.title,
    this.strong,
    this.subtitle,
    this.progress = 0.72,
  });

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Column(
      children: [
        ZestRingIcon(icon: icon, color: color, progress: progress, size: 64),
        const SizedBox(height: 14),
        Text(
          title,
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 28, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.7, height: 1.1),
        ),
        if (subtitle != null || strong != null) ...[
          const SizedBox(height: 6),
          Text.rich(
            TextSpan(children: [
              if (strong != null) TextSpan(text: '$strong ', style: TextStyle(fontWeight: FontWeight.w600, color: p.textPrimary)),
              if (subtitle != null) TextSpan(text: subtitle),
            ]),
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 14, color: p.textSecondary, letterSpacing: 0),
          ),
        ],
      ],
    );
  }
}

/// Soft grey rounded card.
class ZestCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? color;
  final double radius;
  final EdgeInsetsGeometry? margin;

  const ZestCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.onTap,
    this.color,
    this.radius = kZestRadius,
    this.margin,
  });

  @override
  Widget build(BuildContext context) {
    Widget card = Material(
      color: color ?? context.palette.surface,
      borderRadius: BorderRadius.circular(radius),
      clipBehavior: Clip.antiAlias,
      child: InkWell(onTap: onTap, child: Padding(padding: padding, child: child)),
    );
    if (onTap != null) card = ZestPressable(child: card);
    return margin == null ? card : Padding(padding: margin!, child: card);
  }
}

/// Accent hero card: bold title + subtitle on yellow (dark) / orange (light),
/// with an optional trailing widget (ring, dark circle icon…).
/// Reference: "Daily Score" and "Set notification".
class ZestHeroCard extends StatelessWidget {
  final String title;
  final String? subtitle;
  final IconData? icon; // optional leading icon
  final Widget? trailing;
  final IconData? trailingIcon;
  final VoidCallback? onTap;
  final Widget? footer;

  const ZestHeroCard({
    super.key,
    required this.title,
    this.subtitle,
    this.icon,
    this.trailing,
    this.trailingIcon,
    this.onTap,
    this.footer,
  });

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Material(
      color: p.accent,
      borderRadius: BorderRadius.circular(kZestRadius),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(22, 20, 18, 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  if (icon != null) ...[Icon(icon, size: 28, color: p.onAccent), const SizedBox(width: 14)],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title,
                            style: TextStyle(fontSize: 21, fontWeight: FontWeight.w600, color: p.onAccent, letterSpacing: -0.5, height: 1.15)),
                        if (subtitle != null) ...[
                          const SizedBox(height: 6),
                          Text(subtitle!,
                              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: p.onAccent.withOpacity(0.78), letterSpacing: 0, height: 1.3)),
                        ],
                      ],
                    ),
                  ),
                  if (trailing != null) ...[const SizedBox(width: 12), trailing!],
                  if (trailing == null && trailingIcon != null) ...[
                    const SizedBox(width: 12),
                    ZestDarkDot(icon: trailingIcon!, size: 48),
                  ],
                ],
              ),
              if (footer != null) ...[const SizedBox(height: 16), footer!],
            ],
          ),
        ),
      ),
    );
  }
}

/// Small white disc with an accent icon (sits on orange surfaces).
class ZestDarkDot extends StatelessWidget {
  final IconData icon;
  final double size;
  const ZestDarkDot({super.key, required this.icon, this.size = 30});

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
      child: Icon(icon, size: size * 0.5, color: context.palette.accent),
    );
  }
}

/// Primary call-to-action: solid rounded button with a centred label.
class ZestPillButton extends StatelessWidget {
  final String label;
  final IconData icon;
  final VoidCallback? onPressed;
  final bool loading;
  final Color? color;
  final Color? foreground;
  final double height;
  final bool expand;

  const ZestPillButton({
    super.key,
    required this.label,
    this.icon = Icons.add_rounded,
    this.onPressed,
    this.loading = false,
    this.color,
    this.foreground,
    this.height = 56,
    this.expand = true,
  });

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final bg = color ?? p.accent;
    final fg = foreground ?? p.onAccent;
    return Opacity(
      opacity: onPressed == null && !loading ? 0.55 : 1,
      child: Material(
        color: bg,
        borderRadius: BorderRadius.circular(18),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onPressed == null || loading
              ? null
              : () {
                  HapticFeedback.lightImpact();
                  onPressed!();
                },
          child: SizedBox(
            height: height,
            width: expand ? double.infinity : null,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Row(
                mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (loading)
                    SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: fg))
                  else ...[
                    Icon(icon, size: 21, color: fg),
                    const SizedBox(width: 10),
                    Flexible(
                      child: Text(label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: fg, letterSpacing: -0.2)),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Secondary pill (white / surface) used next to the accent pill
/// ("End fasting").
class ZestGhostPill extends StatelessWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final Color? foreground;
  const ZestGhostPill({super.key, required this.label, this.icon, this.onPressed, this.foreground});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final fg = foreground ?? p.textPrimary;
    return Material(
      color: p.surfaceAlt,
      shape: const StadiumBorder(),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onPressed,
        child: SizedBox(
          height: 54,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              if (icon != null) ...[Icon(icon, size: 20, color: fg), const SizedBox(width: 8)],
              Text(label, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: fg, letterSpacing: -0.1)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Check circle: filled (white in dark / ink in light) with a check when
/// done, thin outline when not.
class ZestCheckCircle extends StatelessWidget {
  final bool checked;
  final double size;
  final Color? color;
  const ZestCheckCircle({super.key, required this.checked, this.size = 26, this.color});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final fill = color ?? (context.isDark ? Colors.white : p.textPrimary);
    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: checked ? fill : fill.withValues(alpha: 0),
        border: checked ? null : Border.all(color: p.textTertiary.withOpacity(0.7), width: 1.4),
      ),
      child: checked ? Icon(Icons.check_rounded, size: size * 0.62, color: context.isDark ? p.background : Colors.white) : null,
    );
  }
}

/// List row: leading icon, title, one or two caption lines, trailing widget.
/// Put several inside a [ZestGroupCard] for the "My Plan" look.
class ZestListRow extends StatelessWidget {
  final Widget? leading;
  final IconData? icon;
  final Color? iconColor;
  final String title;
  final String? subtitle;
  final String? caption;
  final Color? captionColor;
  final Widget? trailing;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry padding;

  const ZestListRow({
    super.key,
    this.leading,
    this.icon,
    this.iconColor,
    required this.title,
    this.subtitle,
    this.caption,
    this.captionColor,
    this.trailing,
    this.onTap,
    this.padding = const EdgeInsets.symmetric(vertical: 14),
  });

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final lead = leading ??
        (icon == null
            ? null
            : Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(color: (iconColor ?? p.accent).withOpacity(0.14), shape: BoxShape.circle),
                child: Icon(icon, size: 22, color: iconColor ?? p.accent),
              ));
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(16),
      child: Padding(
        padding: padding,
        child: Row(
          children: [
            if (lead != null) ...[lead, const SizedBox(width: 14)],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 16, fontWeight: FontWeight.w500, color: p.textPrimary, letterSpacing: -0.2)),
                  if (subtitle != null) ...[
                    const SizedBox(height: 3),
                    Text(subtitle!, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: p.textSecondary, letterSpacing: 0)),
                  ],
                  if (caption != null) ...[
                    const SizedBox(height: 2),
                    Text(caption!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: captionColor ?? p.textSecondary, letterSpacing: 0)),
                  ],
                ],
              ),
            ),
            if (trailing != null) ...[const SizedBox(width: 12), trailing!],
          ],
        ),
      ),
    );
  }
}

/// Card that stacks rows with hairline dividers between them, with an
/// optional title ("My Plan").
class ZestGroupCard extends StatelessWidget {
  final String? title;
  final Widget? titleTrailing;
  final List<Widget> children;
  const ZestGroupCard({super.key, this.title, this.titleTrailing, required this.children});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final items = <Widget>[];
    for (var i = 0; i < children.length; i++) {
      items.add(children[i]);
      if (i != children.length - 1) items.add(const ZestDashedDivider());
    }
    return ZestCard(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 6),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (title != null)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Row(
                children: [
                  Expanded(
                    child: Text(title!, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.3)),
                  ),
                  if (titleTrailing != null) titleTrailing!,
                ],
              ),
            ),
          ...items,
        ],
      ),
    );
  }
}

/// Square-ish metric tile: ring icon top-right, big value, label, caption.
/// Reference: Sleep / Sunlight / Fasting / Supplements tiles.
class ZestMetricTile extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String value;
  final String label;
  final String? caption;
  final double progress;
  final VoidCallback? onTap;
  final bool solidIcon;

  const ZestMetricTile({
    super.key,
    required this.icon,
    required this.color,
    required this.value,
    required this.label,
    this.caption,
    this.progress = 0.7,
    this.onTap,
    this.solidIcon = false,
  });

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return ZestCard(
      onTap: onTap,
      padding: const EdgeInsets.fromLTRB(18, 16, 16, 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Align(
            alignment: Alignment.topRight,
            child: solidIcon
                ? Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(color: color, shape: BoxShape.circle),
                    child: Icon(icon, color: Colors.white, size: 22),
                  )
                : ZestRingIcon(icon: icon, color: color, progress: progress, size: 48),
          ),
          const Spacer(),
          Text(value,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 28, fontWeight: FontWeight.w500, color: p.textPrimary, letterSpacing: -0.8, height: 1.05)),
          const SizedBox(height: 8),
          Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.2)),
          if (caption != null) ...[
            const SizedBox(height: 2),
            Text(caption!, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: p.textTertiary, letterSpacing: 0)),
          ],
        ],
      ),
    );
  }
}

/// Section heading with an optional "See all" style action on the right.
class ZestSectionTitle extends StatelessWidget {
  final String title;
  final String? action;
  final VoidCallback? onAction;
  final IconData? leadingIcon;
  final bool center;

  const ZestSectionTitle(this.title, {super.key, this.action, this.onAction, this.leadingIcon, this.center = false});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final text = Text(title, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.3));
    if (center) {
      return Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          if (leadingIcon != null) ...[Icon(leadingIcon, size: 20, color: p.accent), const SizedBox(width: 8)],
          text,
        ],
      );
    }
    return Row(
      children: [
        if (leadingIcon != null) ...[Icon(leadingIcon, size: 20, color: p.accent), const SizedBox(width: 8)],
        Expanded(child: text),
        if (action != null)
          GestureDetector(
            onTap: onAction,
            child: Text(action!, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: p.textSecondary, letterSpacing: 0)),
          ),
      ],
    );
  }
}

/// Rounded search pill with an optional filter disc on the right
/// (light reference).
class ZestSearchPill extends StatelessWidget {
  final TextEditingController? controller;
  final String hint;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onFilter;
  final Widget? suffix;

  const ZestSearchPill({super.key, this.controller, this.hint = 'Search...', this.onChanged, this.onFilter, this.suffix});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Row(
      children: [
        Expanded(
          child: Container(
            height: 52,
            padding: const EdgeInsets.symmetric(horizontal: 18),
            decoration: BoxDecoration(
              color: p.surface,
              borderRadius: BorderRadius.circular(26),
              boxShadow: context.isDark ? null : [BoxShadow(color: p.shadow, blurRadius: 14, offset: const Offset(0, 4))],
            ),
            child: Row(
              children: [
                Icon(Icons.search_rounded, color: p.textSecondary, size: 22),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: controller,
                    onChanged: onChanged,
                    style: TextStyle(fontSize: 14, color: p.textPrimary, fontWeight: FontWeight.w500),
                    decoration: InputDecoration(
                      hintText: hint,
                      hintStyle: TextStyle(color: p.textTertiary, fontSize: 14),
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      filled: false,
                      isDense: true,
                    ),
                  ),
                ),
                if (suffix != null) suffix!,
              ],
            ),
          ),
        ),
        if (onFilter != null) ...[
          const SizedBox(width: 10),
          ZestCircleButton(icon: Icons.tune_rounded, onTap: onFilter, size: 52, filled: true),
        ],
      ],
    );
  }
}

/// Small rounded status chip (e.g. "Present", "Live").
class ZestChip extends StatelessWidget {
  final String label;
  final Color color;
  final Color? background;
  final IconData? icon;
  const ZestChip({super.key, required this.label, required this.color, this.background, this.icon});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
      decoration: BoxDecoration(color: background ?? color.withOpacity(0.14), borderRadius: BorderRadius.circular(20)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[Icon(icon, size: 13, color: color), const SizedBox(width: 5)],
          Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: color, letterSpacing: 0)),
        ],
      ),
    );
  }
}

/// Empty / info state: ring icon, title, message.
class ZestEmptyState extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? message;
  final Color? color;
  final Widget? action;
  /// Sits near the top (inside a scrolling tab) instead of the middle of the screen.
  final bool compact;
  const ZestEmptyState({super.key, required this.icon, required this.title, this.message, this.color, this.action, this.compact = false});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    if (compact) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(24, 48, 24, 24),
        child: Column(
          children: [
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(color: (color ?? p.accent).withValues(alpha: 0.12), shape: BoxShape.circle),
              child: Icon(icon, size: 30, color: color ?? p.accent),
            ),
            const SizedBox(height: 16),
            Text(title, textAlign: TextAlign.center, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.3)),
            if (message != null) ...[
              const SizedBox(height: 6),
              Text(message!, textAlign: TextAlign.center, style: TextStyle(fontSize: 13.5, color: p.textSecondary, height: 1.45)),
            ],
            if (action != null) ...[const SizedBox(height: 18), action!],
          ],
        ),
      );
    }
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ZestRingIcon(icon: icon, color: color ?? p.accent, size: 72, progress: 0.66),
            const SizedBox(height: 18),
            Text(title, textAlign: TextAlign.center, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.4)),
            if (message != null) ...[
              const SizedBox(height: 6),
              Text(message!, textAlign: TextAlign.center, style: TextStyle(fontSize: 14, color: p.textSecondary, letterSpacing: 0, height: 1.4)),
            ],
            if (action != null) ...[const SizedBox(height: 22), action!],
          ],
        ),
      ),
    );
  }
}

class ZestNavItem {
  final IconData icon;
  final IconData? activeIcon;
  final String label;
  const ZestNavItem({required this.icon, required this.label, this.activeIcon});
}

/// Floating charcoal bottom bar; the active tab sits in an orange block.
class ZestBottomBar extends StatelessWidget {
  final List<ZestNavItem> items;
  final int currentIndex;
  final ValueChanged<int> onTap;

  const ZestBottomBar({super.key, required this.items, required this.currentIndex, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Container(
      color: p.background,
      child: SafeArea(
        top: false,
        minimum: const EdgeInsets.only(bottom: 8),
        child: Container(
          margin: const EdgeInsets.fromLTRB(16, 6, 16, 4),
          padding: const EdgeInsets.all(7),
          decoration: BoxDecoration(
            color: AppPalette.header.background,
            borderRadius: BorderRadius.circular(26),
            boxShadow: const [BoxShadow(color: Color(0x33000000), blurRadius: 20, offset: Offset(0, 8))],
          ),
          child: Row(
            children: [
              for (var i = 0; i < items.length; i++)
                Expanded(
                  child: _ZestNavButton(
                    item: items[i],
                    selected: i == currentIndex,
                    onTap: () {
                      HapticFeedback.selectionClick();
                      onTap(i);
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ZestNavButton extends StatelessWidget {
  final ZestNavItem item;
  final bool selected;
  final VoidCallback onTap;
  const _ZestNavButton({required this.item, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = selected ? Colors.white : const Color(0xFF9C9CA3);
    return Semantics(
      button: true,
      selected: selected,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: BoxDecoration(
            color: selected ? context.palette.accent : context.palette.accent.withValues(alpha: 0),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(selected ? (item.activeIcon ?? item.icon) : item.icon, size: 22, color: c),
              const SizedBox(height: 3),
              Text(item.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 11, fontWeight: selected ? FontWeight.w600 : FontWeight.w500, color: c, letterSpacing: 0)),
            ],
          ),
        ),
      ),
    );
  }
}

/// Profile block shared by every role: avatar, name, role chip, info rows,
/// appearance switch slot and a log-out pill.
class ZestProfileView extends StatelessWidget {
  final String name;
  final String role;
  final List<(IconData, String, String)> rows;
  final Widget? appearance;
  final VoidCallback? onLogout;
  final List<Widget> extra;
  final EdgeInsetsGeometry padding;

  final String? photoUrl;
  const ZestProfileView({
    super.key,
    this.photoUrl,
    required this.name,
    required this.role,
    this.rows = const [],
    this.appearance,
    this.onLogout,
    this.extra = const [],
    this.padding = const EdgeInsets.fromLTRB(kZestGutter, 4, kZestGutter, 32),
  });

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        ZestHeader(
          child: SizedBox(
            width: double.infinity,
            child: Builder(builder: (context) {
              final p = context.palette;
              return Column(
                children: [
                  ZestAvatar(name: name, size: 84, photoUrl: photoUrl),
                  const SizedBox(height: 12),
                  Text(name, textAlign: TextAlign.center, style: TextStyle(fontSize: 23, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.5)),
                  const SizedBox(height: 8),
                  ZestChip(label: role, color: p.accent),
                ],
              );
            }),
          ),
        ),
        Expanded(child: _body(context)),
      ],
    );
  }

  Widget _body(BuildContext context) {
    final p = context.palette;
    return ListView(
      physics: const BouncingScrollPhysics(),
      padding: padding,
      children: [
        if (rows.isNotEmpty)
          ZestGroupCard(
            children: [
              for (final (icon, label, value) in rows)
                ZestListRow(leading: ZestRingIcon(icon: icon, color: p.accent, size: 46), title: value.isEmpty ? '—' : value, subtitle: label),
            ],
          ),
        ...extra,
        if (appearance != null) ...[
          const SizedBox(height: 22),
          Padding(
            padding: const EdgeInsets.only(left: 4, bottom: 10),
            child: Text('Appearance', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: p.textSecondary, letterSpacing: 0)),
          ),
          appearance!,
        ],
        if (onLogout != null) ...[
          const SizedBox(height: 24),
          ZestPillButton(label: 'Log out', icon: Icons.logout_rounded, color: p.dangerSoft, foreground: p.danger, onPressed: onLogout),
        ],
      ],
    );
  }
}

/// Wraps a subtree so stock Material form widgets (TextFormField, dropdowns,
/// Cards, ListTiles, Elevated buttons) pick up the Zest look: filled rounded
/// inputs, soft cards, pill buttons. Used for older form-heavy screens
/// without touching their logic.
class ZestFormTheme extends StatelessWidget {
  final Widget child;
  const ZestFormTheme({super.key, required this.child});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final base = Theme.of(context);
    OutlineInputBorder b(Color c, [double w = 1]) =>
        OutlineInputBorder(borderRadius: BorderRadius.circular(18), borderSide: BorderSide(color: c, width: w));
    return Theme(
      data: base.copyWith(
        inputDecorationTheme: base.inputDecorationTheme.copyWith(
          filled: true,
          fillColor: p.surfaceAlt,
          contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
          border: b(Colors.transparent),
          enabledBorder: b(Colors.transparent),
          focusedBorder: b(p.accent, 1.4),
          errorBorder: b(p.danger),
          focusedErrorBorder: b(p.danger, 1.4),
          labelStyle: TextStyle(color: p.textSecondary, fontSize: 14),
          floatingLabelStyle: TextStyle(color: p.accent, fontWeight: FontWeight.w500),
          hintStyle: TextStyle(color: p.textTertiary, fontSize: 14),
        ),
        cardTheme: base.cardTheme.copyWith(
          color: p.surface,
          elevation: 0,
          surfaceTintColor: Colors.transparent,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
        ),
        listTileTheme: base.listTileTheme.copyWith(
          contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4),
          titleTextStyle: TextStyle(fontSize: 15, fontWeight: FontWeight.w500, color: p.textPrimary, letterSpacing: -0.2, fontFamily: AppTheme.fontFamily),
          subtitleTextStyle: TextStyle(fontSize: 13, color: p.textSecondary, fontFamily: AppTheme.fontFamily),
        ),
        elevatedButtonTheme: ElevatedButtonThemeData(
          style: ElevatedButton.styleFrom(
            backgroundColor: p.accent,
            foregroundColor: p.onAccent,
            elevation: 0,
            minimumSize: const Size(64, 52),
            shape: const StadiumBorder(),
            textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, fontFamily: AppTheme.fontFamily),
          ),
        ),
      ),
      child: child,
    );
  }
}

/// Hairline dashed divider (order summary style).
class ZestDashedDivider extends StatelessWidget {
  const ZestDashedDivider({super.key});

  @override
  Widget build(BuildContext context) =>
      SizedBox(height: 1, width: double.infinity, child: CustomPaint(painter: _DashPainter(context.palette.border)));
}

class _DashPainter extends CustomPainter {
  final Color color;
  _DashPainter(this.color);

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1.2;
    for (double x = 0; x < size.width; x += 10) {
      canvas.drawLine(Offset(x, 0), Offset((x + 5).clamp(0, size.width).toDouble(), 0), paint);
    }
  }

  @override
  bool shouldRepaint(covariant _DashPainter old) => old.color != color;
}

/// Grey track with a raised block on the selected option.
class ZestSegmented<T> extends StatelessWidget {
  final List<(T, String)> options;
  final T value;
  final ValueChanged<T> onChanged;
  const ZestSegmented({super.key, required this.options, required this.value, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final selectedColor = context.isDark ? p.surfaceAlt : Colors.white;
    return Container(
      padding: const EdgeInsets.all(5),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(20)),
      child: Row(
        children: [
          for (final (v, label) in options)
            Expanded(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () {
                  HapticFeedback.selectionClick();
                  onChanged(v);
                },
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  curve: Curves.easeOutCubic,
                  height: 44,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    // Fade to a see-through copy of the same colour: Colors.transparent is
                    // see-through *black*, which flashes grey halfway through the animation.
                    color: v == value ? selectedColor : selectedColor.withValues(alpha: 0),
                    borderRadius: BorderRadius.circular(16),
                    boxShadow: v == value && !context.isDark ? [BoxShadow(color: p.shadow, blurRadius: 10, offset: const Offset(0, 3))] : null,
                  ),
                  child: Text(label,
                      style: TextStyle(fontSize: 14, fontWeight: v == value ? FontWeight.w600 : FontWeight.w500, color: v == value ? p.textPrimary : p.textSecondary, letterSpacing: 0)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

// ── Motion helpers ─────────────────────────────────────────────────────────
// Small, quick and subtle. All of them switch off when Android's
// "Remove animations" accessibility setting is on.

bool _reduceMotion(BuildContext context) => MediaQuery.maybeDisableAnimationsOf(context) ?? false;

/// Gently shrinks its child while pressed (tap feedback for cards and rows).
/// Does not handle the tap itself, so it can wrap an InkWell / GestureDetector.
class ZestPressable extends StatefulWidget {
  final Widget child;
  final double pressedScale;
  const ZestPressable({super.key, required this.child, this.pressedScale = 0.975});

  @override
  State<ZestPressable> createState() => _ZestPressableState();
}

class _ZestPressableState extends State<ZestPressable> {
  bool _down = false;

  void _set(bool v) {
    if (_down != v && mounted) setState(() => _down = v);
  }

  @override
  Widget build(BuildContext context) {
    if (_reduceMotion(context)) return widget.child;
    return Listener(
      onPointerDown: (_) => _set(true),
      onPointerUp: (_) => _set(false),
      onPointerCancel: (_) => _set(false),
      child: AnimatedScale(
        scale: _down ? widget.pressedScale : 1,
        duration: Duration(milliseconds: _down ? 90 : 160),
        curve: Curves.easeOutCubic,
        child: widget.child,
      ),
    );
  }
}

/// Fades and lifts its child in once, the first time it is built. [index]
/// staggers items in a list (capped, so long lists don't wait).
class ZestFadeIn extends StatefulWidget {
  final Widget child;
  final int index;
  const ZestFadeIn({super.key, required this.child, this.index = 0});

  @override
  State<ZestFadeIn> createState() => _ZestFadeInState();
}

class _ZestFadeInState extends State<ZestFadeIn> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 260));
  late final Animation<double> _t = CurvedAnimation(parent: _c, curve: Curves.easeOutCubic);

  @override
  void initState() {
    super.initState();
    final delay = Duration(milliseconds: 35 * widget.index.clamp(0, 6));
    Future.delayed(delay, () {
      if (mounted) _c.forward();
    });
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_reduceMotion(context)) return widget.child;
    return AnimatedBuilder(
      animation: _t,
      child: widget.child,
      builder: (context, child) => Opacity(
        opacity: _t.value,
        child: Transform.translate(offset: Offset(0, 10 * (1 - _t.value)), child: child),
      ),
    );
  }
}

/// Soft shimmering placeholder block shown while data loads.
class ZestSkeleton extends StatefulWidget {
  final double height;
  final double? width;
  final double radius;
  const ZestSkeleton({super.key, required this.height, this.width, this.radius = 14});

  @override
  State<ZestSkeleton> createState() => _ZestSkeletonState();
}

class _ZestSkeletonState extends State<ZestSkeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1300))..repeat();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final base = p.surfaceAlt;
    final glow = Color.lerp(p.surfaceAlt, p.surface, 0.6)!;
    final box = BorderRadius.circular(widget.radius);
    if (_reduceMotion(context)) {
      return Container(height: widget.height, width: widget.width, decoration: BoxDecoration(color: base, borderRadius: box));
    }
    return AnimatedBuilder(
      animation: _c,
      builder: (context, _) {
        final x = -1.5 + 3 * _c.value;
        return Container(
          height: widget.height,
          width: widget.width,
          decoration: BoxDecoration(
            borderRadius: box,
            gradient: LinearGradient(
              begin: Alignment(x - 1, 0),
              end: Alignment(x + 1, 0),
              colors: [base, glow, base],
              stops: const [0.25, 0.5, 0.75],
            ),
          ),
        );
      },
    );
  }
}

/// A few card-shaped placeholders for a loading list.
class ZestSkeletonList extends StatelessWidget {
  final int count;
  final double itemHeight;
  final EdgeInsetsGeometry padding;
  const ZestSkeletonList({super.key, this.count = 4, this.itemHeight = 76, this.padding = const EdgeInsets.all(20)});

  @override
  Widget build(BuildContext context) {
    return ListView.separated(
      padding: padding,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: count,
      separatorBuilder: (_, __) => const SizedBox(height: 12),
      itemBuilder: (_, i) => ZestSkeleton(height: i == 0 ? itemHeight * 1.6 : itemHeight, radius: 20),
    );
  }
}
