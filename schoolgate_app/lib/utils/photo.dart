import 'package:flutter_cache_manager/flutter_cache_manager.dart';

/// Profile photos are stored on Cloudinary. Instead of downloading the full
/// upload (often hundreds of KB) every time, the app asks Cloudinary for a
/// small, face-centred, auto-compressed square (a few KB) and keeps it on the
/// phone (see [PhotoCache]).
///
/// Sizes are rounded up to a few fixed buckets so the same photo shown at
/// slightly different sizes shares one cached file.
const List<int> _buckets = [96, 192, 320];

int photoBucket(double logicalSize, double devicePixelRatio) {
  final px = (logicalSize * devicePixelRatio).ceil();
  return _buckets.firstWhere((b) => b >= px, orElse: () => _buckets.last);
}

/// Cloudinary URL for a [px]×[px] thumbnail; other URLs are returned unchanged.
/// A URL that already carries a transformation is left alone.
String thumbUrl(String url, int px) {
  const marker = '/image/upload/';
  final i = url.indexOf(marker);
  if (!url.contains('res.cloudinary.com') || i < 0) return url;
  final rest = url.substring(i + marker.length);
  // Already transformed (e.g. "w_200,..." or "c_fill/...") → keep.
  if (RegExp(r'^[a-z]{1,3}_[^/]*/').hasMatch(rest)) return url;
  return '${url.substring(0, i + marker.length)}c_fill,g_face,w_$px,h_$px,q_auto,f_auto/$rest';
}

/// Disk cache for photos: a file is reused for 30 days without asking the
/// network again. A changed photo gets a new Cloudinary URL (new version
/// number), so it is fetched once as a new file.
class PhotoCache {
  static final CacheManager instance = CacheManager(
    Config(
      'svv_photos',
      stalePeriod: const Duration(days: 30),
      maxNrOfCacheObjects: 800,
    ),
  );
}

/// Cloudinary URL for a parent's photo on the ID card: the whole picture, uncropped
/// (the card crops it the way the printed card does), but small enough to keep on the phone.
String cardPhotoUrl(String url) {
  const marker = '/image/upload/';
  final i = url.indexOf(marker);
  if (!url.contains('res.cloudinary.com') || i < 0) return url;
  final rest = url.substring(i + marker.length);
  if (RegExp(r'^[a-z]{1,3}_[^/]*/').hasMatch(rest)) return url;
  return '${url.substring(0, i + marker.length)}c_limit,w_640,q_auto,f_auto/$rest';
}
