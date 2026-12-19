import 'package:flutter/cupertino.dart';
import '../services/school_profile.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({Key? key}) : super(key: key);

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _userIdController = TextEditingController();
  final _pinController = TextEditingController();
  String _role = 'parent';
  bool _loading = false;

  AppPalette get p => context.palette;

  @override
  void dispose() {
    _userIdController.dispose();
    _pinController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    HapticFeedback.lightImpact();
    final userId = _userIdController.text.trim();
    final pin = _pinController.text.trim();

    if (userId.isEmpty || pin.isEmpty) {
      _showErrorDialog("Missing Info", "Please enter your ID and PIN to continue.");
      return;
    }
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) {
      _showErrorDialog("Check your PIN", "Your PIN is 6 digits.");
      return;
    }

    setState(() => _loading = true);

    if (!mounted) return;
    final authService = context.read<AuthService>();
    final notificationService = context.read<NotificationService>();
    final firebaseService = context.read<FirebaseService>();

    // Original flutter backend logic mapped securely
    bool success = false;
    try {
      success = await authService.loginWithPIN(
        userId: userId,
        pin: pin,
        role: _role,
      );
      // First sign-in with no PIN yet: the server also wants a child's date of birth.
      if (!success && authService.needsChildDob && mounted) {
        final dob = await _askChildDob();
        if (dob != null) {
          success = await authService.loginWithPIN(
            userId: userId,
            pin: pin,
            role: _role,
            childDob: dob,
          );
        } else {
          if (mounted) setState(() => _loading = false);
          return;
        }
      }
    } catch (e) {
      debugPrint("Login error: $e");
    }

    // Sync notification token using the safe pre-captured service references
    if (success && authService.currentUser != null && authService.currentUser!.role.toLowerCase() == 'parent') {
      try {
        await notificationService.syncParentToken(
          parentId: authService.currentUser!.id,
          firebaseService: firebaseService,
        );
      } catch (e) {
        debugPrint("Error syncing parent token: $e");
      }
    }

    // If login succeeded, Consumer<AuthService> unmounted this LoginScreen.
    // Check mounted BEFORE calling setState or using context!
    if (!mounted) return;

    setState(() => _loading = false);

    if (!success) {
      _showErrorDialog(
        "Login Failed",
        authService.errorMessage ?? "Something went wrong. Please check your connection and try again.",
      );
      return;
    }
  }

  /// Returns yyyy-MM-dd, or null if cancelled.
  Future<String?> _askChildDob() async {
    final go = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text('First-time sign in', style: TextStyle(fontWeight: FontWeight.bold, letterSpacing: -0.3)),
        content: const Text(
          "To make sure it's really you, choose your child's date of birth.",
          style: TextStyle(fontSize: 14, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(dialogContext, false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.pop(dialogContext, true),
            child: const Text('Choose date', style: TextStyle(fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
    if (go != true || !mounted) return null;
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime(now.year - 8, 6, 1),
      firstDate: DateTime(now.year - 25),
      lastDate: now,
      initialEntryMode: DatePickerEntryMode.calendarOnly,
      helpText: "CHILD'S DATE OF BIRTH",
    );
    if (picked == null) return null;
    String two(int n) => n.toString().padLeft(2, '0');
    return '${picked.year}-${two(picked.month)}-${two(picked.day)}';
  }

  void _showHelp() {
    HapticFeedback.lightImpact();
    _showErrorDialog(
      'Trouble signing in?',
      _role == 'parent'
          ? "First time? Use your phone number as the Parent ID and the last 6 digits of that number as the PIN. "
              "We'll also ask your child's date of birth, then you choose your own PIN.\n\n"
              "Forgot your PIN? Call the school office. They'll give you a one-time code to use as your PIN, then you choose a new one."
          : "First time or forgot your PIN? Ask the school office for a one-time code. Use it as your PIN, then choose your own PIN.",
    );
  }

  void _showErrorDialog(String title, String message) {
    HapticFeedback.mediumImpact();
    showDialog(
      context: context,
      builder: (dialogContext) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold, letterSpacing: -0.3)),
        content: Text(message, style: const TextStyle(fontSize: 14, height: 1.4)),
        actions: [
          TextButton(
            onPressed: () {
              HapticFeedback.lightImpact();
              Navigator.pop(dialogContext);
            },
            child: const Text("OK", style: TextStyle(fontWeight: FontWeight.w600)),
          ),
        ],
      ),
    );
  }


  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: p.background,
      body: GestureDetector(
          onTap: () => FocusScope.of(context).unfocus(),
          child: LayoutBuilder(
            builder: (context, constraints) {
              return SingleChildScrollView(
                physics: const BouncingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: constraints.maxHeight),
                  child: Column(
                      children: [
                        // HEADER SECTION
                        ZestHeader(
                          padding: const EdgeInsets.fromLTRB(24, 28, 24, 22),
                          child: SizedBox(
                            width: double.infinity,
                            child: Column(
                              children: [
                                Container(
                                  width: 116,
                                  height: 116,
                                  padding: const EdgeInsets.all(10),
                                  decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                                  child: Image.asset('assets/logo.png', fit: BoxFit.contain),
                                ),
                                const SizedBox(height: 16),
                                Text(SchoolProfileService.current.shortName, style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700, color: Colors.white, letterSpacing: -0.5)),
                                const SizedBox(height: 4),
                                const Text('FUTURE READY EDUCATION', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Color(0xFFB9B9BF), letterSpacing: 1.4)),
                              ],
                            ),
                          ),
                        ),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 24),
                          child: Column(
                            children: [
                        const SizedBox(height: 4),

                        // TAB CONTAINER
                        ZestSegmented<String>(
                          options: const [('parent', 'Parent'), ('staff', 'Staff')],
                          value: _role,
                          onChanged: (v) => setState(() => _role = v),
                        ),
                        const SizedBox(height: 28),

                        // FORM SECTION
                        SizedBox(
                          width: double.infinity,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _role == 'parent' ? 'Hello, Parent! 👋' : 'Welcome Back, Staff!',
                                style: TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w600,
                                  color: p.textPrimary,
                                ),
                              ),
                              const SizedBox(height: 8),
                              Text(
                                'Enter your ID and 6-digit PIN to continue.',
                                style: TextStyle(
                                  fontSize: 14,
                                  color: p.textSecondary,
                                  height: 1.4,
                                ),
                              ),
                              if (context.watch<AuthService>().notice != null) ...[
                                const SizedBox(height: 12),
                                Text(
                                  context.watch<AuthService>().notice!,
                                  style: TextStyle(fontSize: 13, color: p.accent, fontWeight: FontWeight.w600, height: 1.4),
                                ),
                              ],
                              const SizedBox(height: 30),

                              // INPUTS
                              _buildInputField(
                                label: _role == 'parent' ? 'PARENT ID (PHONE NUMBER)' : 'STAFF ID',
                                hint: _role == 'parent' ? '98XXXXXXXX' : SchoolProfileService.current.exampleStaffId,
                                controller: _userIdController,
                                keyboardType: TextInputType.text,
                                textInputAction: TextInputAction.next,
                              ),
                              const SizedBox(height: 20),
                              _buildInputField(
                                label: 'PIN',
                                hint: '••••••',
                                controller: _pinController,
                                isPassword: true,
                                digitsOnly: true,
                                textInputAction: TextInputAction.done,
                                onSubmitted: (_) {
                                  if (!_loading) _handleLogin();
                                },
                              ),
                              const SizedBox(height: 30),

                              // LOGIN BUTTON (Apple-style Cupertino button with no Material ink renderer GlobalKey)
                              CupertinoButton(
                                padding: EdgeInsets.zero,
                                onPressed: _loading ? null : _handleLogin,
                                child: Container(
                                  height: 56,
                                  width: double.infinity,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    color: _loading ? p.accent.withValues(alpha: 0.6) : p.accent,
                                    borderRadius: BorderRadius.circular(18),
                                  ),
                                  child: _loading
                                      ? SizedBox(
                                          width: 24,
                                          height: 24,
                                          child: CircularProgressIndicator(color: p.onAccent, strokeWidth: 3),
                                        )
                                      : Text('Sign In', style: TextStyle(fontFamily: AppTheme.fontFamily, fontSize: 16, fontWeight: FontWeight.w600, color: p.onAccent)),
                                ),
                              ),

                              // HELP LINK
                              Padding(
                                padding: const EdgeInsets.only(top: 25.0, bottom: 20),
                                child: Center(
                                  child: GestureDetector(
                                  onTap: _showHelp,
                                  behavior: HitTestBehavior.opaque,
                                  child: RichText(
                                    text: TextSpan(
                                      text: 'Trouble signing in? ',
                                      style: TextStyle(
                                        fontFamily: AppTheme.fontFamily,
                                        fontSize: 13,
                                        color: p.textSecondary,
                                        
                                      ),
                                      children: [
                                        TextSpan(
                                          text: 'Get Help',
                                          style: TextStyle(
                                            color: p.accent,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                            ],
                          ),
                        ),
                      ],
                    ),
                ),
              );
            },
          ),
        ),
    );
  }

  Widget _buildInputField({
    required String label,
    required String hint,
    required TextEditingController controller,
    bool isPassword = false,
    bool digitsOnly = false,
    TextInputType keyboardType = TextInputType.text,
    TextInputAction? textInputAction,
    ValueChanged<String>? onSubmitted,
  }) {
    final hasText = controller.text.isNotEmpty;

    return Container(
      decoration: BoxDecoration(
        color: p.surface,
        border: Border.all(
          color: hasText ? p.accent : Colors.transparent,
          width: 1.4,
        ),
        borderRadius: BorderRadius.circular(18),
      ),
      padding: const EdgeInsets.only(left: 20, right: 20, top: 14, bottom: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w800,
              color: p.textTertiary,
              letterSpacing: 0.5,
            ),
          ),
          const SizedBox(height: 4),
          TextField(
            controller: controller,
            obscureText: isPassword,
            keyboardType: digitsOnly ? TextInputType.number : keyboardType,
            inputFormatters: digitsOnly
                ? [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)]
                : null,
            textInputAction: textInputAction,
            onSubmitted: onSubmitted,
            autocorrect: false,
            enableSuggestions: false,
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              color: p.textPrimary,
            ),
            decoration: InputDecoration(
              isDense: true,
              contentPadding: EdgeInsets.zero,
              border: InputBorder.none,
              hintText: hint,
              hintStyle: TextStyle(
                color: p.textTertiary,
                fontWeight: FontWeight.w600,
              ),
            ),
            // Only rebuild when the empty/non-empty state flips (border colour).
            onChanged: (value) {
              if (value.isEmpty != !hasText) setState(() {});
            },
          ),
        ],
      ),
    );
  }
}
