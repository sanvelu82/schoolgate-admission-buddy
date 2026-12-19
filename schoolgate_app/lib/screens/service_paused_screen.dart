import 'package:flutter/material.dart';
import '../services/school_profile.dart';
import '../theme/app_theme.dart';

/// Shown instead of the whole app while the school's service is paused
/// (seller console, or subscription ended). Parents, teachers and drivers
/// are sent to the school office; the office sees the details on the website.
class ServicePausedScreen extends StatelessWidget {
  const ServicePausedScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final school = SchoolProfileService.current;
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
                Text('Service paused',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: p.textPrimary, letterSpacing: -0.5)),
                const SizedBox(height: 10),
                Text(
                  '${school.appName} is not available right now. Please contact the ${school.name} office.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 15, color: p.textSecondary, height: 1.5),
                ),
                if (school.contactPhone.isNotEmpty) ...[
                  const SizedBox(height: 20),
                  Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Icon(Icons.phone_rounded, size: 18, color: p.textSecondary),
                    const SizedBox(width: 8),
                    Text(school.contactPhone, style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: p.textPrimary)),
                  ]),
                ],
                const Spacer(flex: 5),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
