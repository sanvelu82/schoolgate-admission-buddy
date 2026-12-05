import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import '../services/auth_service.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

/// Shown right after signing in with an old, office-reset or phone-number PIN.
/// The new PIN is checked and stored (hashed) by the server.
class SetPinScreen extends StatefulWidget {
  const SetPinScreen({super.key});

  /// Quick checks on the phone; the server checks again (and also rejects the phone's last digits).
  /// Visible for tests.
  static String? localProblem(String pin, String confirm) {
    if (!RegExp(r'^\d{6}$').hasMatch(pin)) return 'Your PIN must be 6 digits.';
    if (RegExp(r'^(\d)\1{5}$').hasMatch(pin)) return "Don't use the same digit six times.";
    if ('0123456789'.contains(pin) || '9876543210'.contains(pin)) return "Don't use digits in order like 123456.";
    if (pin != confirm) return "The two PINs don't match.";
    return null;
  }

  @override
  State<SetPinScreen> createState() => _SetPinScreenState();
}

class _SetPinScreenState extends State<SetPinScreen> {
  final _pin = TextEditingController();
  final _confirm = TextEditingController();
  final _confirmFocus = FocusNode();
  bool _saving = false;
  String? _error;

  AppPalette get p => context.palette;

  @override
  void dispose() {
    _pin.dispose();
    _confirm.dispose();
    _confirmFocus.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    HapticFeedback.lightImpact();
    final problem = SetPinScreen.localProblem(_pin.text.trim(), _confirm.text.trim());
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    final message = await context.read<AuthService>().setNewPin(_pin.text.trim());
    if (!mounted) return;
    setState(() {
      _saving = false;
      _error = message;
    });
  }

  Widget _field(String label, TextEditingController c, {FocusNode? focus, TextInputAction? action, ValueChanged<String>? onSubmitted}) {
    return Container(
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(18)),
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: p.textTertiary, letterSpacing: 0.5)),
          const SizedBox(height: 4),
          TextField(
            controller: c,
            focusNode: focus,
            obscureText: true,
            keyboardType: TextInputType.number,
            textInputAction: action,
            onSubmitted: onSubmitted,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
            autocorrect: false,
            enableSuggestions: false,
            style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: 6),
            decoration: InputDecoration(
              isDense: true,
              contentPadding: EdgeInsets.zero,
              border: InputBorder.none,
              hintText: '••••••',
              hintStyle: TextStyle(color: p.textTertiary, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthService>();
    return Scaffold(
      backgroundColor: p.background,
      body: GestureDetector(
        onTap: () => FocusScope.of(context).unfocus(),
        child: SingleChildScrollView(
          child: Column(
            children: [
              ZestHeader(
                padding: const EdgeInsets.fromLTRB(24, 28, 24, 22),
                child: SizedBox(
                  width: double.infinity,
                  child: Column(
                    children: [
                      Container(
                        width: 72,
                        height: 72,
                        decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle),
                        child: Icon(Icons.lock_reset_rounded, size: 38, color: p.accent),
                      ),
                      const SizedBox(height: 14),
                      const Text('Choose your PIN',
                          style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: Colors.white, letterSpacing: -0.4)),
                      const SizedBox(height: 4),
                      Text(
                        'Hi ${auth.currentUser?.name ?? ''}',
                        style: const TextStyle(fontSize: 13, color: Color(0xFFB9B9BF)),
                      ),
                    ],
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const SizedBox(height: 8),
                    Text(
                      "Pick a 6-digit PIN only you know. You'll use it every time you sign in. "
                      "Don't use your phone number or easy PINs like 123456.",
                      style: TextStyle(fontSize: 14, color: p.textSecondary, height: 1.45),
                    ),
                    const SizedBox(height: 24),
                    _field('NEW PIN', _pin, action: TextInputAction.next, onSubmitted: (_) => _confirmFocus.requestFocus()),
                    const SizedBox(height: 16),
                    _field('TYPE IT AGAIN', _confirm, focus: _confirmFocus, action: TextInputAction.done, onSubmitted: (_) {
                      if (!_saving) _save();
                    }),
                    if (_error != null) ...[
                      const SizedBox(height: 14),
                      Text(_error!, style: TextStyle(fontSize: 13.5, color: Colors.red.shade600, fontWeight: FontWeight.w600)),
                    ],
                    const SizedBox(height: 26),
                    CupertinoButton(
                      padding: EdgeInsets.zero,
                      onPressed: _saving ? null : _save,
                      child: Container(
                        height: 56,
                        width: double.infinity,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: _saving ? p.accent.withValues(alpha: 0.6) : p.accent,
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: _saving
                            ? SizedBox(width: 24, height: 24, child: CircularProgressIndicator(color: p.onAccent, strokeWidth: 3))
                            : Text('Save PIN',
                                style: TextStyle(fontFamily: AppTheme.fontFamily, fontSize: 16, fontWeight: FontWeight.w600, color: p.onAccent)),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Center(
                      child: TextButton(
                        onPressed: _saving ? null : () => context.read<AuthService>().logout(),
                        child: Text('Sign out', style: TextStyle(color: p.textSecondary, fontWeight: FontWeight.w600)),
                      ),
                    ),
                    const SizedBox(height: 24),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
