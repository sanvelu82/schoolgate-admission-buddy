import 'package:flutter/foundation.dart';
import 'school_profile.dart';
import 'package:flutter/material.dart';
import 'package:in_app_update/in_app_update.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import '../screens/update_required_screen.dart';
import '../theme/app_theme.dart';

/// "Please update" flow, for every role.
///
/// Once per app start the app asks Google Play whether a newer version is
/// available (Play's in-app update API: no Firestore reads, nothing to set by
/// hand when a release goes out). If there is one:
///  - the first [kMaxUpdateReminders] app starts show a reminder that can be
///    dismissed ("Later");
///  - after that the app shows a screen that only offers "Update now".
/// Reminders are counted per new version, on this phone.
///
/// Builds not installed from Play (debug builds, side-loaded APKs) can't ask
/// Play, so they never see the prompt. For testing in debug:
///   flutter run --dart-define=FAKE_UPDATE=true
const int kMaxUpdateReminders = 3;
const String kPackageName = 'com.sandeepv.svv_ecampus';
const bool _fakeUpdate = bool.fromEnvironment('FAKE_UPDATE');

enum UpdateStep { none, remind, required }

class UpdateDecision {
  final UpdateStep step;
  /// Which reminder this is (1-based) when [step] is remind.
  final int reminderNumber;
  const UpdateDecision(this.step, [this.reminderNumber = 0]);
}

/// [remindersShown]: reminders already shown for this version on this phone.
UpdateDecision decideUpdate({required bool updateAvailable, required int remindersShown}) {
  if (!updateAvailable) return const UpdateDecision(UpdateStep.none);
  if (remindersShown >= kMaxUpdateReminders) return const UpdateDecision(UpdateStep.required);
  return UpdateDecision(UpdateStep.remind, remindersShown + 1);
}

class UpdateGate {
  static bool _checkedThisRun = false;

  static String _key(int? versionCode) => 'update_reminders_v${versionCode ?? 0}';

  /// Call once the first screen is showing. Safe to call more than once.
  static Future<void> check(BuildContext context) async {
    if (_checkedThisRun) return;
    _checkedThisRun = true;

    bool available;
    int? versionCode;
    if (kDebugMode && _fakeUpdate) {
      available = true;
      versionCode = 999999;
    } else {
      try {
        final info = await InAppUpdate.checkForUpdate();
        available = info.updateAvailability == UpdateAvailability.updateAvailable ||
            info.updateAvailability == UpdateAvailability.developerTriggeredUpdateInProgress;
        versionCode = info.availableVersionCode;
      } catch (_) {
        return; // offline, or not installed from Google Play
      }
    }

    final prefs = await SharedPreferences.getInstance();
    final shown = prefs.getInt(_key(versionCode)) ?? 0;
    final decision = decideUpdate(updateAvailable: available, remindersShown: shown);
    if (!context.mounted) return;

    switch (decision.step) {
      case UpdateStep.none:
        return;
      case UpdateStep.remind:
        await prefs.setInt(_key(versionCode), shown + 1); // counts even if dismissed
        if (context.mounted) await _showReminder(context, decision.reminderNumber);
      case UpdateStep.required:
        Navigator.of(context).push(PageRouteBuilder(
          opaque: true,
          pageBuilder: (_, __, ___) => const UpdateRequiredScreen(),
          transitionsBuilder: (_, a, __, child) => FadeTransition(opacity: a, child: child),
        ));
    }
  }

  /// Play's full-screen update; falls back to the Play Store page.
  static Future<void> startUpdate() async {
    if (!(kDebugMode && _fakeUpdate)) {
      try {
        final result = await InAppUpdate.performImmediateUpdate();
        if (result == AppUpdateResult.success) return;
        if (result == AppUpdateResult.userDeniedUpdate) return;
      } catch (_) {/* fall back to the store page */}
    }
    final market = Uri.parse('market://details?id=$kPackageName');
    final web = Uri.parse('https://play.google.com/store/apps/details?id=$kPackageName');
    try {
      if (await launchUrl(market, mode: LaunchMode.externalApplication)) return;
    } catch (_) {}
    await launchUrl(web, mode: LaunchMode.externalApplication);
  }

  static Future<void> _showReminder(BuildContext context, int number) {
    final p = context.palette;
    final left = kMaxUpdateReminders - number;
    return showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (c) => AlertDialog(
        icon: Container(
          width: 56,
          height: 56,
          decoration: BoxDecoration(color: p.accentSoft, shape: BoxShape.circle),
          child: Icon(Icons.system_update_rounded, color: p.accent, size: 28),
        ),
        title: const Text('Update available', textAlign: TextAlign.center),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'A new version of ${SchoolProfileService.current.appName} is ready, with improvements and fixes. It takes less than a minute.',
              textAlign: TextAlign.center,
              style: TextStyle(color: p.textSecondary, height: 1.45),
            ),
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: p.warningSoft, borderRadius: BorderRadius.circular(12)),
              child: Text(
                left > 0
                    ? 'Reminder $number of $kMaxUpdateReminders. After $left more, you will need to update to keep using the app.'
                    : 'Last reminder. Next time, you will need to update to keep using the app.',
                textAlign: TextAlign.center,
                style: TextStyle(color: p.warning, fontSize: 12.5, fontWeight: FontWeight.w600, height: 1.35),
              ),
            ),
          ],
        ),
        actionsAlignment: MainAxisAlignment.spaceBetween,
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c),
            child: Text('Later', style: TextStyle(color: p.textSecondary)),
          ),
          FilledButton(
            onPressed: () {
              Navigator.pop(c);
              startUpdate();
            },
            child: const Text('Update now'),
          ),
        ],
      ),
    );
  }
}
