import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:provider/provider.dart';
import 'firebase_options.dart';
import 'services/firebase_service.dart';
import 'services/auth_service.dart';
import 'services/notification_service.dart';
import 'screens/login_screen.dart';
import 'screens/parent_home_screen.dart';
import 'screens/driver_home_screen.dart';
import 'screens/teacher_home_screen.dart';
import 'screens/transport_admin_home_screen.dart';
import 'screens/splash_screen.dart';

bool globalHasPlayedAppSplash = false;

void main() async {
  WidgetsFlutterBinding.ensureInitialized();

  // Avoid duplicate-app crash from native auto-init + Dart init.
  try {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp(
        options: DefaultFirebaseOptions.currentPlatform,
      );
    } else {
      Firebase.app();
    }
  } on FirebaseException catch (e) {
    if (e.code != 'duplicate-app') {
      rethrow;
    }
    Firebase.app();
  }

  // Initialize Firebase service with local storage sync
  final firebaseService = FirebaseService();
  await firebaseService.initializeLocalStorage();

  final notificationService = NotificationService();
  await notificationService.initialize();

  runApp(MyApp(
    firebaseService: firebaseService,
    notificationService: notificationService,
  ));
}

class MyApp extends StatelessWidget {
  final FirebaseService firebaseService;
  final NotificationService notificationService;

  const MyApp({Key? key, required this.firebaseService, required this.notificationService}) : super(key: key);

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        Provider<FirebaseService>.value(value: firebaseService),
        Provider<NotificationService>.value(value: notificationService),
        ChangeNotifierProvider(create: (_) => AuthService()),
      ],
      child: MaterialApp(
        title: 'SVV eCampus',
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(
            seedColor: Colors.blue,
          ),
          useMaterial3: true,
        ),
        home: const AppRoot(),
      ),
    );
  }
}

class AppRoot extends StatefulWidget {
  const AppRoot({Key? key}) : super(key: key);

  @override
  State<AppRoot> createState() => _AppRootState();
}

class _AppRootState extends State<AppRoot> {
  bool _showSplash = !globalHasPlayedAppSplash;

  @override
  Widget build(BuildContext context) {
    return AnimatedSwitcher(
      duration: const Duration(milliseconds: 600),
      switchInCurve: Curves.easeOut,
      switchOutCurve: Curves.easeIn,
      child: _showSplash
          ? SplashScreen(
              key: const ValueKey('splash'),
              onFinish: () {
                globalHasPlayedAppSplash = true;
                setState(() {
                  _showSplash = false;
                });
              },
            )
          : Consumer<AuthService>(
              key: const ValueKey('auth'),
              builder: (context, authService, _) {
                if (authService.isInitializing || authService.isLoggingOut) {
                  return const Scaffold(
                    body: Center(
                      child: CircularProgressIndicator(),
                    ),
                  );
                }

                if (!authService.isAuthenticated) {
                  return const LoginScreen();
                }

                // Route based on user role
                if (authService.currentUser?.role == 'parent') {
                  return const ParentHomeScreen();
                } else if (authService.currentUser?.role == 'driver') {
                  return const DriverHomeScreen();
                } else if (authService.currentUser?.role == 'teacher') {
                  return const TeacherHomeScreen();
                } else if (authService.currentUser?.role == 'transport_admin') {
                  return const TransportAdminHomeScreen();
                }

                return const LoginScreen();
              },
            ),
    );
  }
}
