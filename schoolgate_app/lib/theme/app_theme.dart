import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Semantic colours for the app. Screens read these through `context.palette`
/// so every widget follows the active light / dark theme.
///
/// Matches the school website: violet accent (#6E5DEF light / #8171F4 dark),
/// soft lavender page with white cards in light mode, charcoal with raised
/// grey cards in dark mode.
@immutable
class AppPalette extends ThemeExtension<AppPalette> {
  final Color background; // page background
  final Color surface; // cards
  final Color surfaceAlt; // chips / inset tiles / inputs
  final Color border;
  final Color textPrimary;
  final Color textSecondary;
  final Color textTertiary;
  final Color accent; // primary action colour (violet, same as the website)
  final Color onAccent; // text & icons on accent
  final Color accentSoft; // tinted accent background
  final Color success;
  final Color successSoft;
  final Color danger;
  final Color dangerSoft;
  final Color warning;
  final Color warningSoft;
  final Color info;
  final Color infoSoft;
  final Color navBar; // floating bottom bar
  final Color shadow;

  const AppPalette({
    required this.background,
    required this.surface,
    required this.surfaceAlt,
    required this.border,
    required this.textPrimary,
    required this.textSecondary,
    required this.textTertiary,
    required this.accent,
    required this.onAccent,
    required this.accentSoft,
    required this.success,
    required this.successSoft,
    required this.danger,
    required this.dangerSoft,
    required this.warning,
    required this.warningSoft,
    required this.info,
    required this.infoSoft,
    required this.navBar,
    required this.shadow,
  });

  // Website dark theme: charcoal page (#0E0E11), raised cards (#1C1C21),
  // soft violet accent. Not pure black.
  static const dark = AppPalette(
    background: Color(0xFF0E0E11),
    surface: Color(0xFF1C1C21),
    surfaceAlt: Color(0xFF26262B),
    border: Color(0xFF303036),
    textPrimary: Color(0xFFF4F4F6),
    textSecondary: Color(0xFF9E9EA9),
    textTertiary: Color(0xFF6F6F7B),
    accent: Color(0xFF8171F4),
    onAccent: Color(0xFFFFFFFF),
    accentSoft: Color(0xFF28263B),
    success: Color(0xFF3DD68C),
    successSoft: Color(0xFF16322A),
    danger: Color(0xFFF26B6B),
    dangerSoft: Color(0xFF3A2125),
    warning: Color(0xFFFFB02E),
    warningSoft: Color(0xFF392E1A),
    info: Color(0xFF6FA8FF),
    infoSoft: Color(0xFF1F2B44),
    navBar: Color(0xFF1C1C21),
    shadow: Color(0x66000000),
  );

  // Website light theme: lavender page (#F4F3FC) with white cards.
  static const light = AppPalette(
    background: Color(0xFFF4F3FC),
    surface: Color(0xFFFFFFFF),
    surfaceAlt: Color(0xFFF1F1F6),
    border: Color(0xFFE4E4EC),
    textPrimary: Color(0xFF16161D),
    textSecondary: Color(0xFF6E6E7C),
    textTertiary: Color(0xFF9A9AA8),
    accent: Color(0xFF6E5DEF),
    onAccent: Color(0xFFFFFFFF),
    accentSoft: Color(0xFFF0EEFC),
    success: Color(0xFF1F9D5B),
    successSoft: Color(0xFFE3F5EB),
    danger: Color(0xFFE94949),
    dangerSoft: Color(0xFFFDEAEA),
    warning: Color(0xFFD98200),
    warningSoft: Color(0xFFFFF3DD),
    info: Color(0xFF2B6BD9),
    infoSoft: Color(0xFFE8F0FD),
    navBar: Color(0xFF1C1B26),
    shadow: Color(0x14301E96),
  );

  /// Colours for content on the deep-indigo header (both themes).
  static const header = AppPalette(
    background: Color(0xFF15141C),
    surface: Color(0xFF222030),
    surfaceAlt: Color(0xFF2B2940),
    border: Color(0xFF383652),
    textPrimary: Color(0xFFFFFFFF),
    textSecondary: Color(0xFFB9B8CC),
    textTertiary: Color(0xFF8D8CA6),
    accent: Color(0xFF9387F7),
    onAccent: Color(0xFFFFFFFF),
    accentSoft: Color(0xFF2F2B55),
    success: Color(0xFF3DD68C),
    successSoft: Color(0xFF16322A),
    danger: Color(0xFFF26B6B),
    dangerSoft: Color(0xFF3A2125),
    warning: Color(0xFFFFB02E),
    warningSoft: Color(0xFF392E1A),
    info: Color(0xFF6FA8FF),
    infoSoft: Color(0xFF1F2B44),
    navBar: Color(0xFF15141C),
    shadow: Color(0x66000000),
  );

  @override
  AppPalette copyWith() => this;

  @override
  AppPalette lerp(ThemeExtension<AppPalette>? other, double t) {
    if (other is! AppPalette) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return AppPalette(
      background: l(background, other.background),
      surface: l(surface, other.surface),
      surfaceAlt: l(surfaceAlt, other.surfaceAlt),
      border: l(border, other.border),
      textPrimary: l(textPrimary, other.textPrimary),
      textSecondary: l(textSecondary, other.textSecondary),
      textTertiary: l(textTertiary, other.textTertiary),
      accent: l(accent, other.accent),
      onAccent: l(onAccent, other.onAccent),
      accentSoft: l(accentSoft, other.accentSoft),
      success: l(success, other.success),
      successSoft: l(successSoft, other.successSoft),
      danger: l(danger, other.danger),
      dangerSoft: l(dangerSoft, other.dangerSoft),
      warning: l(warning, other.warning),
      warningSoft: l(warningSoft, other.warningSoft),
      info: l(info, other.info),
      infoSoft: l(infoSoft, other.infoSoft),
      navBar: l(navBar, other.navBar),
      shadow: l(shadow, other.shadow),
    );
  }
}

extension AppPaletteContext on BuildContext {
  AppPalette get palette => Theme.of(this).extension<AppPalette>() ?? AppPalette.light;
  bool get isDark => Theme.of(this).brightness == Brightness.dark;
}

/// Remembers the user's Light / Dark / System choice. Dark until they choose.
class ThemeController extends ChangeNotifier {
  static const _key = 'app_theme_mode';
  ThemeMode _mode;
  ThemeController._(this._mode);

  ThemeMode get mode => _mode;

  static Future<ThemeController> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(_key);
      return ThemeController._(ThemeMode.values.firstWhere(
        (m) => m.name == saved,
        orElse: () => ThemeMode.dark,
      ));
    } catch (_) {
      return ThemeController._(ThemeMode.dark);
    }
  }

  Future<void> setMode(ThemeMode mode) async {
    if (mode == _mode) return;
    _mode = mode;
    notifyListeners();
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_key, mode.name);
    } catch (_) {}
  }
}

class AppTheme {
  static const fontFamily = 'GeneralSans';

  static ThemeData light() => _build(Brightness.light, AppPalette.light);
  static ThemeData dark() => _build(Brightness.dark, AppPalette.dark);

  static ThemeData _build(Brightness brightness, AppPalette p) {
    final isDark = brightness == Brightness.dark;
    final scheme = ColorScheme(
      brightness: brightness,
      primary: p.accent,
      onPrimary: p.onAccent,
      primaryContainer: p.accentSoft,
      onPrimaryContainer: p.textPrimary,
      secondary: p.textPrimary,
      onSecondary: p.background,
      surface: p.surface,
      onSurface: p.textPrimary,
      surfaceContainerHighest: p.surfaceAlt,
      surfaceContainerHigh: p.surfaceAlt,
      surfaceContainer: p.surface,
      surfaceContainerLow: p.surface,
      onSurfaceVariant: p.textSecondary,
      error: p.danger,
      onError: Colors.white,
      outline: p.border,
      outlineVariant: p.border,
      shadow: p.shadow,
    );

    TextStyle t(double size, FontWeight w, Color c, {double ls = -0.2, double? h}) =>
        TextStyle(fontFamily: fontFamily, fontSize: size, fontWeight: w, color: c, letterSpacing: ls, height: h);

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      fontFamily: fontFamily,
      colorScheme: scheme,
      scaffoldBackgroundColor: p.background,
      canvasColor: p.background,
      dividerColor: p.border,
      extensions: [p],
      splashFactory: InkSparkle.splashFactory,
      // Smooth, quick fade-and-slide between screens (same feel on every page).
      pageTransitionsTheme: const PageTransitionsTheme(builders: {
        TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
      }),
      scrollbarTheme: const ScrollbarThemeData(thickness: WidgetStatePropertyAll(3)),
      appBarTheme: AppBarTheme(
        backgroundColor: AppPalette.header.background,
        foregroundColor: Colors.white,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: true,
        iconTheme: const IconThemeData(color: Colors.white),
        systemOverlayStyle: SystemUiOverlayStyle.light,
        titleTextStyle: t(18, FontWeight.w600, Colors.white),
      ),
      cardTheme: CardThemeData(
        color: p.surface,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        shadowColor: p.shadow,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide.none,
        ),
        clipBehavior: Clip.antiAlias,
        margin: EdgeInsets.zero,
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: p.background,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26)),
        titleTextStyle: t(19, FontWeight.w600, p.textPrimary),
        contentTextStyle: t(14, FontWeight.w400, p.textSecondary, ls: 0, h: 1.45),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: p.background,
        surfaceTintColor: Colors.transparent,
        modalBackgroundColor: p.background,
        shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(30))),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: isDark ? p.surfaceAlt : p.textPrimary,
        contentTextStyle: t(14, FontWeight.w500, isDark ? p.textPrimary : Colors.white, ls: 0),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      ),
      inputDecorationTheme: InputDecorationTheme(
        // Fill only where a field asks for it, so custom pill/search fields keep their look.
        filled: false,
        fillColor: p.surfaceAlt,
        hintStyle: TextStyle(color: p.textTertiary),
        labelStyle: TextStyle(color: p.textSecondary),
        floatingLabelStyle: TextStyle(color: p.accent),
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          backgroundColor: p.accent,
          foregroundColor: p.onAccent,
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
          padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 16),
          textStyle: t(15, FontWeight.w600, p.onAccent, ls: 0),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: p.accent,
          foregroundColor: p.onAccent,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
          textStyle: t(15, FontWeight.w600, p.onAccent, ls: 0),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: p.textPrimary,
          side: BorderSide(color: p.border),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(foregroundColor: p.accent),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: p.accent,
        foregroundColor: p.onAccent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: p.textPrimary,
        unselectedLabelColor: p.textSecondary,
        indicatorColor: p.textPrimary,
        dividerColor: Colors.transparent,
        labelStyle: t(14, FontWeight.w600, p.textPrimary, ls: 0),
        unselectedLabelStyle: t(14, FontWeight.w500, p.textSecondary, ls: 0),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: p.surfaceAlt,
        selectedColor: p.accent,
        labelStyle: t(13, FontWeight.w500, p.textPrimary, ls: 0),
        side: BorderSide.none,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
      listTileTheme: ListTileThemeData(
        iconColor: p.textSecondary,
        textColor: p.textPrimary,
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: p.accent, linearTrackColor: p.surfaceAlt, circularTrackColor: p.surfaceAlt),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.onAccent : p.textTertiary),
        trackColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? p.accent : p.surfaceAlt),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: p.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      textTheme: TextTheme(
        displayLarge: t(34, FontWeight.w600, p.textPrimary, ls: -0.8, h: 1.15),
        displayMedium: t(28, FontWeight.w600, p.textPrimary, ls: -0.6),
        headlineSmall: t(22, FontWeight.w600, p.textPrimary, ls: -0.4),
        titleLarge: t(18, FontWeight.w600, p.textPrimary),
        titleMedium: t(16, FontWeight.w600, p.textPrimary),
        titleSmall: t(14, FontWeight.w600, p.textPrimary, ls: 0),
        bodyLarge: t(16, FontWeight.w400, p.textPrimary, ls: 0, h: 1.4),
        bodyMedium: t(14, FontWeight.w400, p.textSecondary, ls: 0, h: 1.4),
        bodySmall: t(12, FontWeight.w400, p.textTertiary, ls: 0),
        labelLarge: t(15, FontWeight.w600, p.textPrimary, ls: 0),
      ),
    );
  }
}
