import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:schoolgate_app/theme/app_theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('a new user starts in dark mode', () async {
    SharedPreferences.setMockInitialValues({});
    expect((await ThemeController.load()).mode, ThemeMode.dark);
  });

  test('switching to light is remembered after a restart', () async {
    SharedPreferences.setMockInitialValues({});
    await (await ThemeController.load()).setMode(ThemeMode.light);
    expect((await ThemeController.load()).mode, ThemeMode.light);
  });

  test('switching back to dark, or to auto, is remembered', () async {
    SharedPreferences.setMockInitialValues({'app_theme_mode': 'light'});
    await (await ThemeController.load()).setMode(ThemeMode.dark);
    expect((await ThemeController.load()).mode, ThemeMode.dark);
    await (await ThemeController.load()).setMode(ThemeMode.system);
    expect((await ThemeController.load()).mode, ThemeMode.system);
  });

  test('an unreadable saved value falls back to dark', () async {
    SharedPreferences.setMockInitialValues({'app_theme_mode': 'purple'});
    expect((await ThemeController.load()).mode, ThemeMode.dark);
  });
}
