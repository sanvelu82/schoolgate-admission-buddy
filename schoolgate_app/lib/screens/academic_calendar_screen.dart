import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import '../models/calendar_event.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

/// Parent view of the school's academic calendar (June → April).
/// Shows only events for all classes or for the parent's children's classes.
class AcademicCalendarScreen extends StatefulWidget {
  final List<String> childClasses;
  const AcademicCalendarScreen({super.key, this.childClasses = const []});

  @override
  State<AcademicCalendarScreen> createState() => _AcademicCalendarScreenState();
}

class _AcademicCalendarScreenState extends State<AcademicCalendarScreen> {
  AppPalette get p => context.palette;

  late final String _year;
  late final List<DateTime> _months;
  late final Stream<List<CalendarEvent>> _stream;
  late DateTime _month;
  String? _selectedDay;
  final _monthKeys = <int, GlobalKey>{};

  static const _weekdays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  @override
  void initState() {
    super.initState();
    final now = DateTime.now();
    _year = academicYearFor(now);
    _months = academicMonths(_year);
    _stream = watchAcademicCalendar(_year);
    _month = _months.firstWhere(
      (m) => m.year == now.year && m.month == now.month,
      orElse: () => _months.first,
    );
    WidgetsBinding.instance.addPostFrameCallback((_) => _scrollStripToMonth());
  }

  String get _today => dayKey(DateTime.now());

  void _scrollStripToMonth() {
    final ctx = _monthKeys[_months.indexOf(_month)]?.currentContext;
    if (ctx != null) {
      Scrollable.ensureVisible(ctx, alignment: 0.5, duration: const Duration(milliseconds: 250), curve: Curves.easeOutCubic);
    }
  }

  void _goToMonth(DateTime m, {String? select}) {
    HapticFeedback.selectionClick();
    setState(() {
      _month = m;
      _selectedDay = select;
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => _scrollStripToMonth());
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: p.background,
      appBar: const ZestTopBar(title: 'School Calendar'),
      body: StreamBuilder<List<CalendarEvent>>(
        stream: _stream,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting && !snap.hasData) {
            return const ZestSkeletonList(count: 3, padding: EdgeInsets.fromLTRB(16, 16, 16, 0));
          }
          if (snap.hasError) {
            return _empty(Icons.cloud_off_rounded, 'Could not load the calendar.\nPlease try again later.');
          }
          final events = (snap.data ?? []).where((e) => e.isForAny(widget.childClasses)).toList();
          return _content(events);
        },
      ),
    );
  }

  Widget _content(List<CalendarEvent> events) {
    final monthPrefix = DateFormat('yyyy-MM').format(_month);
    final first = '$monthPrefix-01';
    final last = dayKey(DateTime(_month.year, _month.month + 1, 0));
    final inMonth = events.where((e) => e.start.compareTo(last) <= 0 && e.end.compareTo(first) >= 0).toList();
    final shown = _selectedDay == null ? inMonth : events.where((e) => e.occursOn(_selectedDay!)).toList();
    final today = _today;
    final next = events.where((e) => e.end.compareTo(today) >= 0).toList();

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
      physics: const BouncingScrollPhysics(),
      children: [
        Text('Academic Year ${_year.replaceFirst('-', '–')}',
            style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: p.textSecondary)),
        const SizedBox(height: 10),
        if (next.isNotEmpty) ...[
          _nextUpCard(next.first),
          const SizedBox(height: 14),
        ],
        _monthStrip(events),
        const SizedBox(height: 12),
        _monthGrid(events),
        const SizedBox(height: 12),
        _legend(),
        const SizedBox(height: 20),
        Row(
          children: [
            Expanded(
              child: Text(
                _selectedDay == null
                    ? DateFormat('MMMM yyyy').format(_month)
                    : DateFormat('EEEE, d MMMM').format(parseDay(_selectedDay!)),
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: p.textPrimary, letterSpacing: -0.3),
              ),
            ),
            if (_selectedDay != null)
              TextButton(
                onPressed: () => setState(() => _selectedDay = null),
                child: Text('Whole month', style: TextStyle(color: p.accent, fontWeight: FontWeight.w600)),
              )
            else
              Text('${shown.length} event${shown.length == 1 ? '' : 's'}',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: p.textSecondary)),
          ],
        ),
        const SizedBox(height: 10),
        if (shown.isEmpty)
          _empty(Icons.event_available_rounded,
              _selectedDay == null ? 'Nothing planned this month.' : 'Nothing planned on this day.',
              compact: true)
        else
          for (final e in shown.asMap().entries) ZestFadeIn(index: e.key, child: _eventCard(e.value)),
      ],
    );
  }

  // ── Next up ────────────────────────────────────────────────────────────────

  Widget _nextUpCard(CalendarEvent e) {
    final start = parseDay(e.start);
    final today = parseDay(_today);
    final inDays = start.difference(today).inDays;
    final when = e.occursOn(_today)
        ? (e.type == 'holiday' ? 'Holiday today' : 'Today')
        : inDays == 1
            ? 'Tomorrow'
            : 'In $inDays days';
    return ZestCard(
      padding: const EdgeInsets.all(14),
      radius: 22,
      onTap: () {
        final m = DateTime(start.year, start.month, 1);
        _goToMonth(_months.firstWhere((x) => x == m, orElse: () => _month), select: e.start);
      },
      child: Row(
        children: [
          Container(
            width: 46,
            height: 46,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: e.info.color.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(14)),
            child: Text(e.info.emoji, style: const TextStyle(fontSize: 22)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('UP NEXT · ${when.toUpperCase()}',
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: e.info.color, letterSpacing: 0.4)),
                const SizedBox(height: 2),
                Text(e.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: p.textPrimary)),
                Text(_rangeLabel(e) + (e.time != null ? ' · ${e.time12}' : ''),
                    style: TextStyle(fontSize: 12.5, color: p.textSecondary)),
              ],
            ),
          ),
          Icon(Icons.chevron_right_rounded, color: p.textTertiary),
        ],
      ),
    );
  }

  // ── Month strip ────────────────────────────────────────────────────────────

  Widget _monthStrip(List<CalendarEvent> events) {
    return SizedBox(
      height: 54,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        physics: const BouncingScrollPhysics(),
        child: Row(
          children: List.generate(_months.length, (i) {
            final m = _months[i];
            final selected = m == _month;
            final prefix = DateFormat('yyyy-MM').format(m);
            final count = events.where((e) => e.start.startsWith(prefix)).length;
            final key = _monthKeys.putIfAbsent(i, () => GlobalKey());
            return Padding(
              key: key,
              padding: const EdgeInsets.only(right: 8),
              child: GestureDetector(
                onTap: () => _goToMonth(m),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  width: 58,
                  decoration: BoxDecoration(
                    color: selected ? p.accent : p.surface,
                    borderRadius: BorderRadius.circular(16),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(DateFormat('MMM').format(m),
                          style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: selected ? p.onAccent : p.textPrimary)),
                      const SizedBox(height: 2),
                      Text(count == 0 ? '–' : '$count',
                          style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: selected ? p.onAccent.withValues(alpha: 0.8) : p.textTertiary)),
                    ],
                  ),
                ),
              ),
            );
          }),
        ),
      ),
    );
  }

  // ── Month grid ─────────────────────────────────────────────────────────────

  Widget _monthGrid(List<CalendarEvent> events) {
    final firstDay = _month;
    final daysInMonth = DateTime(_month.year, _month.month + 1, 0).day;
    final lead = (firstDay.weekday + 6) % 7; // Monday = 0
    final cells = <String?>[
      ...List<String?>.filled(lead, null),
      ...List.generate(daysInMonth, (i) => dayKey(DateTime(_month.year, _month.month, i + 1))),
    ];
    while (cells.length % 7 != 0) {
      cells.add(null);
    }
    final today = _today;

    return Container(
      padding: const EdgeInsets.fromLTRB(10, 12, 10, 10),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(24)),
      child: Column(
        children: [
          Row(
            children: List.generate(7, (i) => Expanded(
                  child: Center(
                    child: Text(_weekdays[i],
                        style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: i == 6 ? p.danger : p.textTertiary)),
                  ),
                )),
          ),
          const SizedBox(height: 6),
          GridView.count(
            crossAxisCount: 7,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            childAspectRatio: 0.92,
            children: cells.map((day) {
              if (day == null) return const SizedBox.shrink();
              final list = events.where((e) => e.occursOn(day)).toList();
              final isHoliday = list.any((e) => e.type == 'holiday');
              final isToday = day == today;
              final selected = day == _selectedDay;
              final sunday = parseDay(day).weekday == DateTime.sunday;
              return GestureDetector(
                onTap: () {
                  HapticFeedback.selectionClick();
                  setState(() => _selectedDay = selected ? null : day);
                },
                child: Container(
                  margin: const EdgeInsets.all(2),
                  decoration: BoxDecoration(
                    color: isHoliday ? eventTypes['holiday']!.color.withValues(alpha: 0.12) : null,
                    borderRadius: BorderRadius.circular(12),
                    border: selected ? Border.all(color: p.accent, width: 2) : null,
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Container(
                        width: 28,
                        height: 28,
                        alignment: Alignment.center,
                        decoration: isToday ? BoxDecoration(color: p.accent, shape: BoxShape.circle) : null,
                        child: Text(
                          '${int.parse(day.substring(8))}',
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: isToday || list.isNotEmpty ? FontWeight.w800 : FontWeight.w500,
                            color: isToday
                                ? p.onAccent
                                : (sunday || isHoliday)
                                    ? p.danger
                                    : p.textPrimary,
                          ),
                        ),
                      ),
                      const SizedBox(height: 3),
                      SizedBox(
                        height: 6,
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: list.take(3).map((e) => Container(
                                width: 6,
                                height: 6,
                                margin: const EdgeInsets.symmetric(horizontal: 1),
                                decoration: BoxDecoration(color: e.info.color, shape: BoxShape.circle),
                              )).toList(),
                        ),
                      ),
                    ],
                  ),
                ),
              );
            }).toList(),
          ),
        ],
      ),
    );
  }

  Widget _legend() {
    return Wrap(
      spacing: 14,
      runSpacing: 6,
      children: eventTypes.values.map((t) => Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(width: 8, height: 8, decoration: BoxDecoration(color: t.color, shape: BoxShape.circle)),
              const SizedBox(width: 5),
              Text(t.label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: p.textSecondary)),
            ],
          )).toList(),
    );
  }

  // ── Event card ─────────────────────────────────────────────────────────────

  String _rangeLabel(CalendarEvent e) {
    final f = DateFormat('EEE, d MMM');
    if (!e.isMultiDay) return f.format(parseDay(e.start));
    return '${f.format(parseDay(e.start))} – ${f.format(parseDay(e.end))} (${e.days} days)';
  }

  Widget _eventCard(CalendarEvent e) {
    final start = parseDay(e.start);
    final c = e.info.color;
    final past = e.end.compareTo(_today) < 0;
    return Opacity(
      opacity: past ? 0.55 : 1,
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(20)),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 52,
              padding: const EdgeInsets.symmetric(vertical: 8),
              decoration: BoxDecoration(color: c.withValues(alpha: 0.13), borderRadius: BorderRadius.circular(14)),
              child: Column(
                children: [
                  Text(DateFormat('MMM').format(start).toUpperCase(),
                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w800, color: c, letterSpacing: 0.5)),
                  Text('${start.day}',
                      style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: c, height: 1.1)),
                  Text(DateFormat('EEE').format(start),
                      style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: c.withValues(alpha: 0.85))),
                ],
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(e.title,
                            style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: p.textPrimary, height: 1.25)),
                      ),
                      const SizedBox(width: 8),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                        decoration: BoxDecoration(color: c.withValues(alpha: 0.13), borderRadius: BorderRadius.circular(20)),
                        child: Text('${e.info.emoji} ${e.info.label}',
                            style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: c)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 12,
                    runSpacing: 4,
                    children: [
                      if (e.isMultiDay) _meta(Icons.date_range_rounded, _rangeLabel(e)),
                      if (e.time != null) _meta(Icons.schedule_rounded, e.time12),
                      _meta(Icons.groups_rounded, e.audience),
                    ],
                  ),
                  if (e.description != null) ...[
                    const SizedBox(height: 8),
                    Text(e.description!, style: TextStyle(fontSize: 13.5, color: p.textSecondary, height: 1.45)),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _meta(IconData icon, String text) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: p.textTertiary),
          const SizedBox(width: 4),
          Text(text, style: TextStyle(fontSize: 12.5, color: p.textSecondary, fontWeight: FontWeight.w500)),
        ],
      );

  Widget _empty(IconData icon, String text, {bool compact = false}) {
    final body = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 36, color: p.textTertiary),
        const SizedBox(height: 10),
        Text(text, textAlign: TextAlign.center, style: TextStyle(color: p.textSecondary, fontSize: 14)),
      ],
    );
    return compact
        ? Container(
            padding: const EdgeInsets.symmetric(vertical: 28),
            decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(20)),
            child: Center(child: body),
          )
        : Center(child: body);
  }
}
