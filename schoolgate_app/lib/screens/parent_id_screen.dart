import 'dart:async';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:share_plus/share_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/parent_card.dart';
import '../services/pickup_code_service.dart';
import '../services/school_profile.dart';
import '../theme/app_theme.dart';
import '../widgets/parent_id_card.dart';
import '../widgets/zest.dart';

/// The parent ID card to show at the school office, and below it the one-time passcode for a
/// relative who comes without the card. Everything on the card is already on the phone, so it
/// opens without internet; only making a passcode needs the server.
class ParentIdScreen extends StatefulWidget {
  final String parentId;
  final ParentCard? card;
  final Map<String, String> children; // student id → name
  final PickupCodeService? service;
  final Stream<RemoteMessage>? messages;

  const ParentIdScreen({super.key, required this.parentId, required this.card, required this.children, this.service, this.messages});

  @override
  State<ParentIdScreen> createState() => _ParentIdScreenState();
}

class _ParentIdScreenState extends State<ParentIdScreen> with WidgetsBindingObserver {
  late final PickupCodeService _service = widget.service ?? PickupCodeService();
  StreamSubscription<RemoteMessage>? _messages;
  Timer? _clock;
  DateTime _now = DateTime.now();
  int _person = 0;

  PickupCode? _code;
  String? _note; // what happened to the last passcode
  bool _otherPhone = false;
  bool _busy = false;

  AppPalette get p => context.palette;
  List<ParentCardPerson> get _people => widget.card?.people ?? const [];
  ParentCardPerson? get _shown => _people.isEmpty ? null : _people[_person];
  String get _personKey => 'parent_id_person_${widget.parentId}';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _clock = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
    // The office used the passcode while this screen is open.
    _messages = (widget.messages ?? FirebaseMessaging.onMessage).listen((m) {
      if (m.data['type'] == 'emergency_pickup') _refresh();
    });
    _open();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _clock?.cancel();
    _messages?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _refresh();
  }

  void _tick() {
    setState(() => _now = DateTime.now());
    final code = _code;
    if (code != null && code.leftAt(_now) == Duration.zero) {
      _drop('The last passcode ended at ${code.until}.');
    }
  }

  Future<void> _open() async {
    final prefs = await SharedPreferences.getInstance();
    final code = await _service.saved(widget.parentId);
    if (!mounted) return;
    setState(() {
      // The mother's phone keeps opening the mother's card.
      final last = _people.indexWhere((x) => x.relation == prefs.getString(_personKey));
      if (last > 0) _person = last;
      _code = code;
    });
    await _refresh();
  }

  /// Asks the server what became of the passcode. Offline the phone's own copy stays on screen.
  Future<void> _refresh() async {
    final PickupCodeStatus s;
    try {
      s = await _service.status();
    } catch (_) {
      return;
    }
    if (!mounted || _busy) return;
    final code = _code;
    if (code == null || code.codeId != s.codeId) {
      if (code != null) _drop(s.state == 'active' ? null : 'The last passcode does not work any more.');
      setState(() => _otherPhone = s.state == 'active');
    } else if (s.state == 'used') {
      final at = DateFormat('h:mm a').format(DateTime.fromMillisecondsSinceEpoch(s.usedAtMs));
      _drop('${code.visitorName} used the passcode at $at.');
    } else if (s.state != 'active') {
      _drop('The last passcode does not work any more.');
    }
  }

  void _drop(String? note) {
    _service.forget(widget.parentId);
    setState(() {
      _code = null;
      _note = note;
    });
  }

  Future<void> _create() async {
    HapticFeedback.selectionClick();
    final made = await showModalBottomSheet<PickupCode>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      builder: (_) => _CreateSheet(parentId: widget.parentId, children: widget.children, service: _service),
    );
    if (made == null || !mounted) return;
    HapticFeedback.mediumImpact();
    setState(() {
      _code = made;
      _note = null;
      _otherPhone = false;
    });
  }

  Future<void> _cancel() async {
    final code = _code;
    if (code == null) return;
    final yes = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        title: const Text('Cancel this passcode?', style: TextStyle(fontWeight: FontWeight.bold)),
        content: Text('${code.visitorName} will not be able to use it.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: Text('Keep it', style: TextStyle(color: p.textPrimary))),
          TextButton(
            onPressed: () => Navigator.pop(c, true),
            child: Text('Cancel passcode', style: TextStyle(color: p.danger, fontWeight: FontWeight.bold)),
          ),
        ],
      ),
    );
    if (yes != true || !mounted) return;
    setState(() => _busy = true);
    try {
      final s = await _service.cancel();
      if (!mounted) return;
      _drop(s.state == 'used' ? '${code.visitorName} had already used the passcode.' : 'The passcode was cancelled.');
    } catch (e) {
      // Not cancelled: it may still work, so it stays on screen.
      if (mounted) _say('The passcode was not cancelled. ${PickupCodeService.describeError(e)}');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  void _say(String text) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text), behavior: SnackBarBehavior.floating));

  void _enlarge() {
    HapticFeedback.selectionClick();
    Navigator.push(
      context,
      PageRouteBuilder(
        opaque: false,
        pageBuilder: (_, __, ___) => _BigCard(card: widget.card!, person: _shown),
        transitionsBuilder: (_, a, __, child) => FadeTransition(opacity: a, child: child),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final card = widget.card;
    return Scaffold(
      backgroundColor: p.background,
      appBar: const ZestTopBar(title: 'Parent ID'),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 28),
        children: [
          if (card == null)
            const ZestCard(
              child: ZestEmptyState(
                icon: Icons.badge_rounded,
                title: 'No Parent ID yet',
                message: 'Please ask the school office to give your family a parent number.',
              ),
            )
          else ...[
            if (_people.length > 1) ...[
              ZestSegmented<int>(
                options: [for (final (i, x) in _people.indexed) (i, x.relation)],
                value: _person,
                onChanged: (i) async {
                  setState(() => _person = i);
                  (await SharedPreferences.getInstance()).setString(_personKey, _people[i].relation);
                },
              ),
              const SizedBox(height: 12),
            ],
            GestureDetector(
              onTap: _enlarge,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(8),
                  boxShadow: [BoxShadow(color: p.shadow, blurRadius: 18, offset: const Offset(0, 6))],
                ),
                child: ParentIdCardFront(card: card, person: _shown, today: _now),
              ),
            ),
            const SizedBox(height: 10),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const _LiveDot(),
                    const SizedBox(width: 7),
                    Text(
                      DateFormat('d MMM, h:mm:ss a').format(_now),
                      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: p.textSecondary, fontFeatures: const [FontFeature.tabularFigures()]),
                    ),
                  ],
                ),
                TextButton.icon(
                  onPressed: _enlarge,
                  icon: Icon(Icons.open_in_full_rounded, size: 17, color: p.accent),
                  label: Text('Make it bigger', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: p.accent)),
                ),
              ],
            ),
          ],
          const SizedBox(height: 10),
          _code == null ? _idle() : _active(_code!),
        ],
      ),
    );
  }

  Widget _idle() => ZestCard(
        padding: const EdgeInsets.all(18),
        radius: 24,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(color: p.accentSoft, borderRadius: BorderRadius.circular(14)),
                  child: Icon(Icons.password_rounded, color: p.accent, size: 22),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Someone else collecting?',
                          style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.textPrimary, letterSpacing: -0.2)),
                      const SizedBox(height: 2),
                      Text('Give them a 6-digit passcode. It works once, for 3 hours.',
                          style: TextStyle(fontSize: 13, height: 1.3, color: p.textSecondary)),
                    ],
                  ),
                ),
              ],
            ),
            if (_note != null || _otherPhone) ...[
              const SizedBox(height: 14),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: p.surfaceAlt, borderRadius: BorderRadius.circular(14)),
                child: Text(
                  _otherPhone
                      ? 'You have a working passcode that was made on another phone. A new one here will replace it.'
                      : _note!,
                  style: TextStyle(fontSize: 13.5, height: 1.35, fontWeight: FontWeight.w500, color: p.textPrimary),
                ),
              ),
            ],
            const SizedBox(height: 14),
            ZestPillButton(
              label: 'Create pickup passcode',
              icon: Icons.add_rounded,
              height: 50,
              onPressed: widget.children.isEmpty ? null : _create,
            ),
          ],
        ),
      );

  Widget _active(PickupCode code) {
    final left = code.leftAt(_now);
    final minutes = (left.inSeconds / 60).ceil();
    final leftText = minutes >= 60 ? '${minutes ~/ 60} h ${minutes % 60} min left' : '$minutes min left';
    final total = code.expiresAtMs - code.createdAtMs;
    return ZestCard(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 10),
      radius: 24,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 6,
            children: [
              Text('Pickup passcode', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: p.textPrimary, letterSpacing: -0.2)),
              ZestChip(label: leftText, icon: Icons.timer_outlined, color: minutes <= 15 ? p.danger : p.success),
            ],
          ),
          const SizedBox(height: 12),
          Semantics(
            label: 'Passcode ${code.code.split('').join(' ')}',
            excludeSemantics: true,
            child: MediaQuery.withNoTextScaling(
              child: Row(
                children: [
                  for (var i = 0; i < 6; i++) ...[
                    if (i == 3) const SizedBox(width: 12),
                    Expanded(
                      child: Container(
                        height: 58,
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        alignment: Alignment.center,
                        decoration: BoxDecoration(color: p.accentSoft, borderRadius: BorderRadius.circular(14)),
                        child: Text(code.code[i], style: TextStyle(fontSize: 31, fontWeight: FontWeight.w700, color: p.textPrimary)),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: total <= 0 ? 0 : (left.inMilliseconds / total).clamp(0.0, 1.0),
              minHeight: 5,
              color: p.accent,
              backgroundColor: p.surfaceAlt,
            ),
          ),
          const SizedBox(height: 14),
          _line(Icons.person_rounded, '${code.visitorName} (${code.relation})'),
          _line(Icons.school_rounded, joinNames(code.children)),
          _line(Icons.schedule_rounded, 'Works once, until ${code.until}'),
          const SizedBox(height: 10),
          ZestPillButton(
            label: 'Send to ${code.visitorName.split(' ').first}',
            icon: Icons.share_rounded,
            height: 50,
            onPressed: () => Share.share(code.shareText(SchoolProfileService.current.name)),
          ),
          Center(
            child: TextButton(
              onPressed: _busy ? null : _cancel,
              child: Text('Cancel this passcode', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: p.danger)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _line(IconData icon, String text) => Padding(
        padding: const EdgeInsets.only(bottom: 7),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(padding: const EdgeInsets.only(top: 1), child: Icon(icon, size: 17, color: p.textSecondary)),
            const SizedBox(width: 9),
            Expanded(child: Text(text, style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500, color: p.textPrimary))),
          ],
        ),
      );
}

/// Shows that this is the app and not a saved picture.
class _LiveDot extends StatelessWidget {
  const _LiveDot();
  @override
  Widget build(BuildContext context) =>
      Container(width: 8, height: 8, decoration: BoxDecoration(color: context.palette.success, shape: BoxShape.circle));
}

/// The card turned sideways over the whole screen: about the size of the printed card.
class _BigCard extends StatefulWidget {
  final ParentCard card;
  final ParentCardPerson? person;
  const _BigCard({required this.card, required this.person});

  @override
  State<_BigCard> createState() => _BigCardState();
}

class _BigCardState extends State<_BigCard> {
  late final Timer _clock = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));

  @override
  void initState() {
    super.initState();
    _clock; // start
  }

  @override
  void dispose() {
    _clock.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    return Material(
      color: const Color(0xF2101014),
      child: InkWell(
        onTap: () => Navigator.pop(context),
        child: SafeArea(
          child: Center(
            child: RotatedBox(
              quarterTurns: MediaQuery.orientationOf(context) == Orientation.portrait ? 1 : 0,
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Flexible(child: ParentIdCardFront(card: widget.card, person: widget.person, today: now)),
                    const SizedBox(height: 6),
                    Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const _LiveDot(),
                        const SizedBox(width: 7),
                        Text(
                          '${DateFormat('d MMM, h:mm:ss a').format(now)}   Tap to close',
                          style: const TextStyle(fontSize: 13, color: Colors.white70, fontFeatures: [FontFeature.tabularFigures()]),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _CreateSheet extends StatefulWidget {
  final String parentId;
  final Map<String, String> children;
  final PickupCodeService service;
  const _CreateSheet({required this.parentId, required this.children, required this.service});

  @override
  State<_CreateSheet> createState() => _CreateSheetState();
}

class _CreateSheetState extends State<_CreateSheet> {
  final _name = TextEditingController();
  late final Set<String> _chosen = widget.children.keys.toSet();
  String? _relation;
  String? _error;
  bool _busy = false;

  AppPalette get p => context.palette;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final name = _name.text.trim().replaceAll(RegExp(r'\s+'), ' ');
    final missing = name.length < 2
        ? 'Enter the name of the person who is coming.'
        : _relation == null
            ? 'Choose who they are to your child.'
            : _chosen.isEmpty
                ? 'Choose at least one child.'
                : null;
    if (missing != null) {
      setState(() => _error = missing);
      return;
    }
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final code = await widget.service.create(
        parentId: widget.parentId,
        visitorName: name,
        relation: _relation!,
        children: {for (final e in widget.children.entries) if (_chosen.contains(e.key)) e.key: e.value},
      );
      if (mounted) Navigator.pop(context, code);
    } catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = PickupCodeService.describeError(e);
        });
      }
    }
  }

  Widget _label(String text) => Padding(
        padding: const EdgeInsets.only(top: 18, bottom: 9),
        child: Text(text, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: p.textSecondary)),
      );

  Widget _chip(String text, bool on, VoidCallback onTap, {bool tick = false}) => Semantics(
        button: true,
        selected: on,
        child: Material(
          color: on ? p.accent : p.surfaceAlt,
          borderRadius: BorderRadius.circular(16),
          child: InkWell(
            borderRadius: BorderRadius.circular(16),
            onTap: _busy ? null : onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 12),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (tick && on) ...[Icon(Icons.check_rounded, size: 17, color: p.onAccent), const SizedBox(width: 6)],
                  Flexible(child: Text(text, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: on ? p.onAccent : p.textPrimary))),
                ],
              ),
            ),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: Material(
        color: p.background,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
        child: SafeArea(
          top: false,
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(22, 12, 22, 22),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Center(child: Container(width: 42, height: 5, decoration: BoxDecoration(color: p.border, borderRadius: BorderRadius.circular(3)))),
                const SizedBox(height: 18),
                Text('Who is coming?', style: TextStyle(fontSize: 23, fontWeight: FontWeight.w700, color: p.textPrimary, letterSpacing: -0.5)),
                const SizedBox(height: 4),
                Text('The school office will see this name and check it.', style: TextStyle(fontSize: 14, color: p.textSecondary)),
                _label('Name'),
                TextField(
                  controller: _name,
                  enabled: !_busy,
                  maxLength: 60,
                  textCapitalization: TextCapitalization.words,
                  textInputAction: TextInputAction.done,
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w500, color: p.textPrimary),
                  decoration: InputDecoration(
                    hintText: 'For example, Murugan',
                    hintStyle: TextStyle(color: p.textTertiary, fontWeight: FontWeight.w400),
                    counterText: '',
                    filled: true,
                    fillColor: p.surface,
                    contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: p.border)),
                    disabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: p.border)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(16), borderSide: BorderSide(color: p.accent, width: 1.6)),
                  ),
                ),
                _label('Who are they to your child?'),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (final r in pickupRelations)
                      _chip(r == 'Sibling' ? 'Brother / Sister' : r, _relation == r, () => setState(() => _relation = r)),
                  ],
                ),
                if (widget.children.length > 1) ...[
                  _label('Which children?'),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      for (final e in widget.children.entries)
                        _chip(
                          e.value,
                          _chosen.contains(e.key),
                          () => setState(() => _chosen.contains(e.key) ? _chosen.remove(e.key) : _chosen.add(e.key)),
                          tick: true,
                        ),
                    ],
                  ),
                ],
                const SizedBox(height: 22),
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 14),
                    child: Semantics(
                      liveRegion: true,
                      child: Text(_error!, style: TextStyle(fontSize: 14, height: 1.35, fontWeight: FontWeight.w600, color: p.danger)),
                    ),
                  ),
                ZestPillButton(label: 'Create passcode', icon: Icons.password_rounded, loading: _busy, onPressed: _busy ? null : _submit),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
