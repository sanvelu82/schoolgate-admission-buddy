import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import '../theme/app_theme.dart';
import '../utils/photo.dart';

/// Profile photo with the initial as placeholder / fallback. Loads a small
/// cached thumbnail (see utils/photo.dart), so scrolling a list or reopening
/// a screen costs no download.
class PhotoAvatar extends StatelessWidget {
  final String name;
  final String? photoUrl;
  final double size;
  /// null = circle; otherwise a rounded square with this corner radius.
  final double? radius;
  final Color? background;
  final Color? foreground;

  const PhotoAvatar({
    super.key,
    required this.name,
    this.photoUrl,
    this.size = 46,
    this.radius,
    this.background,
    this.foreground,
  });

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final initial = name.trim().isNotEmpty ? name.trim()[0].toUpperCase() : '?';
    final shape = radius == null
        ? const BoxDecoration(shape: BoxShape.circle)
        : BoxDecoration(borderRadius: BorderRadius.circular(radius!));

    final fallback = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: shape.copyWith(color: background ?? p.accentSoft),
      child: Text(initial, style: TextStyle(fontSize: size * 0.4, fontWeight: FontWeight.w600, color: foreground ?? p.accent)),
    );

    final url = photoUrl?.trim() ?? '';
    if (url.isEmpty || !url.startsWith('http')) return fallback;

    final px = photoBucket(size, MediaQuery.devicePixelRatioOf(context));
    final image = CachedNetworkImage(
      imageUrl: thumbUrl(url, px),
      cacheManager: PhotoCache.instance,
      width: size,
      height: size,
      fit: BoxFit.cover,
      memCacheWidth: px,
      memCacheHeight: px,
      fadeInDuration: const Duration(milliseconds: 160),
      fadeOutDuration: Duration.zero,
      placeholder: (_, __) => fallback,
      errorWidget: (_, __, ___) => fallback,
    );
    return radius == null
        ? ClipOval(child: SizedBox(width: size, height: size, child: image))
        : ClipRRect(borderRadius: BorderRadius.circular(radius!), child: SizedBox(width: size, height: size, child: image));
  }
}
