import 'package:flutter/material.dart';
import '../services/school_profile.dart';
import '../services/update_gate.dart';
import '../theme/app_theme.dart';

/// Shown after the update reminders run out: the app can only be updated.
/// Back does nothing; updating restarts the app on the new version.
class UpdateRequiredScreen extends StatelessWidget {
  const UpdateRequiredScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return PopScope(
      canPop: false,
      child: Scaffold(
        backgroundColor: p.background,
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 28),
            child: Column(
              children: [
                const Spacer(flex: 3),
                Container(
                  width: 96,
                  height: 96,
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, boxShadow: [
                    BoxShadow(color: p.shadow, blurRadius: 24, offset: const Offset(0, 8)),
                  ]),
                  child: Image.asset('assets/logo.png', fit: BoxFit.contain),
                ),
                const SizedBox(height: 28),
                Text('Update required',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: p.textPrimary, letterSpacing: -0.5)),
                const SizedBox(height: 10),
                Text(
                  'This version of ${SchoolProfileService.current.appName} is out of date. Please update to keep receiving bus tracking, homework and school notifications.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 15, color: p.textSecondary, height: 1.5),
                ),
                const Spacer(flex: 4),
                SizedBox(
                  width: double.infinity,
                  height: 54,
                  child: FilledButton.icon(
                    onPressed: UpdateGate.startUpdate,
                    icon: const Icon(Icons.system_update_rounded),
                    label: const Text('Update now'),
                  ),
                ),
                const SizedBox(height: 12),
                Text('Opens Google Play. It takes less than a minute.',
                    textAlign: TextAlign.center, style: TextStyle(fontSize: 12.5, color: p.textTertiary)),
                const SizedBox(height: 24),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
