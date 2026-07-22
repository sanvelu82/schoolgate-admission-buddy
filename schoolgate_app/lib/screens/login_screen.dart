import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../services/firebase_service.dart';
import '../services/notification_service.dart';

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

  static const Color parentColor = Color(0xFF00C853);
  static const Color staffColor = Color(0xFF6200EA);

  @override
  void dispose() {
    _userIdController.dispose();
    _pinController.dispose();
    super.dispose();
  }

  Future<void> _handleLogin() async {
    final userId = _userIdController.text.trim();
    final pin = _pinController.text.trim();

    if (userId.isEmpty || pin.isEmpty) {
      _showErrorDialog("Missing Info", "Please enter your ID and Password to continue.");
      return;
    }

    setState(() => _loading = true);

    if (!mounted) return;
    final authService = context.read<AuthService>();
    
    // Original flutter backend logic mapped securely
    final success = await authService.loginWithPIN(
      userId: userId,
      pin: pin,
      role: _role,
    );

    setState(() => _loading = false);

    if (!mounted) return;
    if (!success && authService.errorMessage != null) {
      _showErrorDialog("Login Failed", authService.errorMessage!);
      return;
    }

    if (success && authService.currentUser != null && authService.currentUser!.role.toLowerCase() == 'parent') {
      final notificationService = context.read<NotificationService>();
      final firebaseService = context.read<FirebaseService>();
      await notificationService.syncParentToken(
        parentId: authService.currentUser!.id,
        firebaseService: firebaseService,
      );
    }
  }

  void _showErrorDialog(String title, String message) {
    showDialog(
      context: context,
      builder: (_) => AlertDialog(
        title: Text(title, style: const TextStyle(fontWeight: FontWeight.bold)),
        content: Text(message),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text("OK")),
        ],
      ),
    );
  }

  Color get _activeColor => _role == 'parent' ? parentColor : staffColor;

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.dark,
      child: Scaffold(
      backgroundColor: const Color(0xFFFFFFFF),
      // SafeArea equivalent to avoiding basic StatusBar bounds
      body: SafeArea(
        child: GestureDetector(
          onTap: () => FocusScope.of(context).unfocus(),
          child: LayoutBuilder(
            builder: (context, constraints) {
              return SingleChildScrollView(
                physics: const ClampingScrollPhysics(),
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: constraints.maxHeight),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 30.0),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.center,
                      children: [
                        const SizedBox(height: 20),
                        // HEADER SECTION
                        Image.asset(
                          'assets/logo.png',
                          width: 150,
                          height: 150,
                          fit: BoxFit.contain,
                        ),
                        const SizedBox(height: 15),
                        const Text(
                          'SVV HI-TECH',
                          style: TextStyle(
                            fontSize: 26,
                            fontWeight: FontWeight.w900,
                            color: Colors.black,
                            letterSpacing: -0.5,
                          ),
                        ),
                        const SizedBox(height: 4),
                        const Text(
                          'FUTURE READY EDUCATION',
                          style: TextStyle(
                            fontSize: 14,
                            color: Color(0xFF888888),
                            fontWeight: FontWeight.w500,
                            letterSpacing: 1.0,
                          ),
                        ),
                        const SizedBox(height: 40),

                        // TAB CONTAINER
                        Container(
                          decoration: BoxDecoration(
                            color: const Color(0xFFF5F5F5),
                            borderRadius: BorderRadius.circular(50),
                          ),
                          padding: const EdgeInsets.all(5),
                          child: Row(
                            children: [
                              _buildTabItem('parent', 'Parent'),
                              _buildTabItem('staff', 'Staff'),
                            ],
                          ),
                        ),
                        const SizedBox(height: 40),

                        // FORM SECTION
                        SizedBox(
                          width: double.infinity,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                _role == 'parent' ? 'Hello, Parent! 👋' : 'Welcome Back, Staff!',
                                style: const TextStyle(
                                  fontSize: 22,
                                  fontWeight: FontWeight.w800,
                                  color: Colors.black,
                                ),
                              ),
                              const SizedBox(height: 8),
                              const Text(
                                'Enter your credentials to access the portal.',
                                style: TextStyle(
                                  fontSize: 14,
                                  color: Color(0xFF888888),
                                  height: 1.4,
                                ),
                              ),
                              const SizedBox(height: 30),

                              // INPUTS
                              _buildInputField(
                                label: _role == 'parent' ? 'PARENT ID' : 'USERNAME / ID',
                                hint: _role == 'parent' ? 'P12345' : 'staff_01',
                                controller: _userIdController,
                                keyboardType: TextInputType.text,
                              ),
                              const SizedBox(height: 20),
                              _buildInputField(
                                label: 'PASSWORD',
                                hint: '••••••••',
                                controller: _pinController,
                                isPassword: true,
                              ),
                              const SizedBox(height: 30),

                              // LOGIN BUTTON
                              ElevatedButton(
                                onPressed: _loading ? null : _handleLogin,
                                style: ElevatedButton.styleFrom(
                                  backgroundColor: _activeColor,
                                  disabledBackgroundColor: _activeColor.withOpacity(0.6),
                                  minimumSize: const Size.fromHeight(60),
                                  shadowColor: Colors.black,
                                  elevation: 5,
                                  shape: RoundedRectangleBorder(
                                    borderRadius: BorderRadius.circular(16),
                                  ),
                                ),
                                child: _loading
                                    ? const SizedBox(
                                        width: 24,
                                        height: 24,
                                        child: CircularProgressIndicator(
                                          color: Colors.white,
                                          strokeWidth: 3,
                                        ),
                                      )
                                    : const Text(
                                        'Sign In',
                                        style: TextStyle(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w800,
                                          color: Colors.white,
                                          letterSpacing: 0.5,
                                        ),
                                      ),
                              ),

                              // HELP LINK
                              Padding(
                                padding: const EdgeInsets.only(top: 25.0, bottom: 20),
                                child: Center(
                                  child: RichText(
                                    text: TextSpan(
                                      text: 'Trouble signing in? ',
                                      style: const TextStyle(
                                        fontSize: 13,
                                        color: Color(0xFF999999),
                                        fontFamily: 'Inter',
                                      ),
                                      children: [
                                        TextSpan(
                                          text: 'Get Help',
                                          style: TextStyle(
                                            color: _activeColor,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ],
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
                ),
              );
            },
          ),
        ),
      ),
    ),
    );
  }

  Widget _buildTabItem(String roleKey, String label) {
    final isActive = _role == roleKey;
    final bgColor = isActive ? (roleKey == 'parent' ? parentColor : staffColor) : Colors.transparent;
    final textColor = isActive ? Colors.white : const Color(0xFF888888);

    return Expanded(
      child: GestureDetector(
        onTap: () => setState(() => _role = roleKey),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12),
          decoration: BoxDecoration(
            color: bgColor,
            borderRadius: BorderRadius.circular(40),
            boxShadow: isActive
                ? [
                    const BoxShadow(
                      color: Colors.black12,
                      blurRadius: 4,
                      offset: Offset(0, 2),
                    )
                  ]
                : [],
          ),
          alignment: Alignment.center,
          child: Text(
            label,
            style: TextStyle(
              fontSize: 13,
              fontWeight: isActive ? FontWeight.bold : FontWeight.w600,
              color: textColor,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildInputField({
    required String label,
    required String hint,
    required TextEditingController controller,
    bool isPassword = false,
    TextInputType keyboardType = TextInputType.text,
  }) {
    final hasText = controller.text.isNotEmpty;

    return Container(
      decoration: BoxDecoration(
        color: const Color(0xFFFAFAFA),
        border: Border.all(
          color: hasText ? _activeColor : const Color(0xFFEAEAEA),
          width: 1,
        ),
        borderRadius: BorderRadius.circular(16),
      ),
      padding: const EdgeInsets.only(left: 20, right: 20, top: 14, bottom: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(
              fontSize: 10,
              fontWeight: FontWeight.w800,
              color: Color(0xFFAAAAAA),
              letterSpacing: 0.5,
            ),
          ),
          const SizedBox(height: 4),
          TextField(
            controller: controller,
            obscureText: isPassword,
            keyboardType: keyboardType,
            style: const TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              color: Colors.black,
            ),
            decoration: InputDecoration(
              isDense: true,
              contentPadding: EdgeInsets.zero,
              border: InputBorder.none,
              hintText: hint,
              hintStyle: const TextStyle(
                color: Color(0xFFBBBBBB),
                fontWeight: FontWeight.w600,
              ),
            ),
            onChanged: (_) => setState(() {}),
          ),
        ],
      ),
    );
  }
}
