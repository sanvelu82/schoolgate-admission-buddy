import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Semantic colours for the app. Screens read these through `context.palette`
/// so every widget follows the active light / dark theme.
///
/// Monochrome "analytics dashboard" look in both themes: grey tiles, ink
/// actions, purple for charts / highlights.
@immutable
class AppPalette extends ThemeExtension<AppPalette> {
  final Color background; // page background
  final Color surface; // cards
  final Color surfaceAlt; // chips / inset tiles / inputs
  final Color border;
  final Color textPrimary;
  final Color textSecondary;
  final Color textTertiary;
  final Color accent; // primary action colour (yellow / orange)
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

  // Monochrome analytics look: near-black / soft-grey surfaces, ink as the
  // action colour, purple only for charts and highlights, green / red deltas.
  static const dark = AppPalette(
    background: Color(0xFF18191C),
    surface: Color(0xFF232428),
    surfaceAlt: Color(0xFF2E2F34),
    border: Color(0xFF383A40),
    textPrimary: Color(0xFFFFFFFF),
    textSecondary: Color(0xFFACADB4),
    textTertiary: Color(0xFF7B7D85),
    accent: Color(0xFFFF5F0F),
    onAccent: Color(0xFFFFFFFF),
    accentSoft: Color(0xFF3A261C),
    success: Color(0xFF3DD68C),
    successSoft: Color(0xFF1B3529),
    danger: Color(0xFFFF6464),
    dangerSoft: Color(0xFF3D2325),
    warning: Color(0xFFFFB02E),
    warningSoft: Color(0xFF3B2F1B),
    info: Color(0xFF6FA8FF),
    infoSoft: Color(0xFF1F2D45),
    navBar: Color(0xFF232428),
    shadow: Color(0x66000000),
  );

  static const light = AppPalette(
    background: Color(0xFFFFFFFF),
    surface: Color(0xFFF5F5F6),
    surfaceAlt: Color(0xFFECECEF),
    border: Color(0xFFE2E2E6),
    textPrimary: Color(0xFF17171A),
    textSecondary: Color(0xFF66666E),
    textTertiary: Color(0xFF9A9AA2),
    accent: Color(0xFFFA5A05),
    onAccent: Color(0xFFFFFFFF),
    accentSoft: Color(0xFFFFEDE2),
    success: Color(0xFF1F9D5B),
    successSoft: Color(0xFFE3F5EB),
    danger: Color(0xFFDC3B32),
    dangerSoft: Color(0xFFFDEAE8),
    warning: Color(0xFFD98200),
    warningSoft: Color(0xFFFFF3DD),
    info: Color(0xFF2B6BD9),
    infoSoft: Color(0xFFE8F0FD),
    navBar: Color(0xFF242426),
    shadow: Color(0x14000000),
  );

  /// Colours for content on the charcoal header (both themes).
  static const header = AppPalette(
    background: Color(0xFF242426),
    surface: Color(0xFF37373A),
    surfaceAlt: Color(0xFF414145),
    border: Color(0xFF47474B),
    textPrimary: Color(0xFFFFFFFF),
    textSecondary: Color(0xFFB9B9BF),
    textTertiary: Color(0xFF8C8C93),
    accent: Color(0xFFFF6414),
    onAccent: Color(0xFFFFFFFF),
    accentSoft: Color(0xFF4A3025),
    success: Color(0xFF3DD68C),
    successSoft: Color(0xFF1B3529),
    danger: Color(0xFFFF6464),
    dangerSoft: Color(0xFF3D2325),
    warning: Color(0xFFFFB02E),
    warningSoft: Color(0xFF3B2F1B),
    info: Color(0xFF6FA8FF),
    infoSoft: Color(0xFF1F2D45),
    navBar: Color(0xFF242426),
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
