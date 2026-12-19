import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';
import '../utils/format.dart';
import '../widgets/photo_avatar.dart';
import 'receipt_screen.dart';

class StudentDetailScreen extends StatefulWidget {
  final String studentId;
  final String studentName;
  final String className;
  final String section;
  final String rollNumber;
  final String attendanceStatus;
  final String? photoUrl;

  const StudentDetailScreen({
    Key? key,
    required this.studentId,
    required this.studentName,
    required this.className,
    required this.section,
    required this.rollNumber,
    required this.attendanceStatus,
    this.photoUrl,
  }) : super(key: key);

  @override
  State<StudentDetailScreen> createState() => _StudentDetailScreenState();
}

class _StudentDetailScreenState extends State<StudentDetailScreen> with SingleTickerProviderStateMixin {
  AppPalette get p => context.palette;
  late TabController _tabController;

  /// Must match HOMEWORK_KEEP_DAYS in functions/src/homeworkLogic.ts.
  static const int _homeworkKeepDays = 7;

  // Streams are created once so tab switches / rebuilds don't resubscribe
  // (which re-read Firestore and flashed the loading spinner).
  late final Stream<QuerySnapshot> _marksStream;
  late final Stream<QuerySnapshot> _homeworkStream;
  late final Stream<DocumentSnapshot> _studentStream;
  late final Stream<QuerySnapshot> _feeBillsStream;

  /// Firestore values may be numbers or numeric strings; never throw.
  double _toDouble(dynamic v, [double fallback = 0]) {
    if (v is num) return v.toDouble();
    if (v is String) return double.tryParse(v.trim()) ?? fallback;
    return fallback;
  }

  DateTime _parseDate(dynamic dateVal) {
    if (dateVal is Timestamp) return dateVal.toDate();
    if (dateVal is String) return DateTime.tryParse(dateVal) ?? DateTime.now();
    return DateTime.now();
  }

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    final db = FirebaseFirestore.instance;
    _marksStream = db.collection('marks').where('studentId', isEqualTo: widget.studentId).snapshots();
    // Homework is per class AND section; the server deletes anything older
    // than 7 days every night, so this stays a small set.
    Query<Map<String, dynamic>> hw = db.collection('homeworks').where('className', isEqualTo: widget.className);
    if (widget.section.trim().isNotEmpty) hw = hw.where('section', isEqualTo: widget.section.trim());
    _homeworkStream = hw.snapshots();
    _studentStream = db.collection('students').doc(widget.studentId).snapshots();
    _feeBillsStream = db.collection('feeBills').where('regNo', isEqualTo: widget.rollNumber).snapshots();
  }

  String get _subtitle {
    final cls = [widget.className.trim(), widget.section.trim()].where((e) => e.isNotEmpty).join(' - ');
    return [
      if (cls.isNotEmpty) 'Class $cls',
      if (widget.rollNumber.trim().isNotEmpty) 'Reg No: ${widget.rollNumber.trim()}',
    ].join(' • ');
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: p.background,
      body: NestedScrollView(
        headerSliverBuilder: (context, innerBoxIsScrolled) {
          return [
            SliverAppBar(
              expandedHeight: 252,
              pinned: true,
              centerTitle: true,
              title: AnimatedOpacity(
                opacity: innerBoxIsScrolled ? 1 : 0,
                duration: const Duration(milliseconds: 200),
                child: Text(widget.studentName,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: Colors.white)),
              ),
              backgroundColor: AppPalette.header.background,
              foregroundColor: Colors.white,
              iconTheme: const IconThemeData(color: Colors.white),
              flexibleSpace: FlexibleSpaceBar(
                background: Container(
                  color: AppPalette.header.background,
                  child: SafeArea(
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 72.0), // Padding for TabBar
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const SizedBox(height: 8),
                        Hero(
                          tag: 'avatar_${widget.studentId}',
                          child: PhotoAvatar(
                            name: widget.studentName,
                            photoUrl: widget.photoUrl,
                            size: 68,
                            background: AppPalette.header.accentSoft,
                            foreground: AppPalette.header.accent,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 24),
                          child: Text(
                            widget.studentName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            textAlign: TextAlign.center,
                            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, color: Colors.white),
                          ),
                        ),
                        if (_subtitle.isNotEmpty) ...[
                          const SizedBox(height: 4),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 24),
                            child: Text(
                              _subtitle,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              textAlign: TextAlign.center,
                              style: TextStyle(fontSize: 14, color: AppPalette.header.textSecondary),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
            ),
            bottom: PreferredSize(
                preferredSize: const Size.fromHeight(48 + kZestCap),
                child: Column(
                  children: [
                    TabBar(
                      dividerColor: Colors.transparent,
                      controller: _tabController,
                      indicatorSize: TabBarIndicatorSize.tab,
                      indicatorPadding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                      indicator: BoxDecoration(color: p.accent, borderRadius: BorderRadius.circular(14)),
                      labelColor: Colors.white,
                      unselectedLabelColor: AppPalette.header.textSecondary,
                      labelStyle: const TextStyle(fontWeight: FontWeight.w600, fontFamily: AppTheme.fontFamily),
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      tabs: const [
                        Tab(text: 'Exams'),
                        Tab(text: 'Homework'),
                        Tab(text: 'Fees'),
                      ],
                    ),
                    Container(
                      height: kZestCap,
                      width: double.infinity,
                      decoration: BoxDecoration(color: p.background, borderRadius: const BorderRadius.vertical(top: Radius.circular(kZestCap + 8))),
                    ),
                  ],
                ),
              ),
            ),
          ];
        },
        body: TabBarView(
          controller: _tabController,
          children: [
            _buildExamsTab(),
            _buildHomeworkTab(),
            _buildFeesTab(),
          ],
        ),
      ),
    );
  }

  // ── EXAMS TAB (GRAPH) ────────────────────────────────────────────────────────

  Widget _buildExamsTab() {
    return StreamBuilder<QuerySnapshot>(
      stream: _marksStream,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const ZestSkeletonList();
        }
        if (snapshot.hasError) {
          return _buildEmptyState('Could not load', message: 'Check your internet connection and try again.', icon: Icons.cloud_off_rounded);
        }

        final docs = snapshot.data?.docs ?? [];
        if (docs.isEmpty) {
          return _buildEmptyState('No exam marks yet', message: 'Marks appear here as soon as the class teacher enters them.', icon: Icons.insights_rounded);
        }

        // Parse and sort by date descending
        final List<Map<String, dynamic>> marks = docs.map((d) {
          final data = d.data() as Map<String, dynamic>;
          return {
            'date': _parseDate(data['date'] ?? data['createdAt']),
            'score': _toDouble(data['score']),
            // Guard against 0 / missing max score (would produce NaN in the chart).
            'maxScore': () {
              final m = _toDouble(data['maxScore'], 100);
              return m > 0 ? m : 100.0;
            }(),
            'title': data['title']?.toString() ?? 'Weekly Exam',
          };
        }).toList();

        marks.sort((a, b) => b['date'].compareTo(a['date'])); // Descending

        // Take up to 50 recent marks to prevent overload, but allow history
        final chartMarks = marks.take(50).toList();
        // Sort ascending for the graph (left to right)
        chartMarks.sort((a, b) => a['date'].compareTo(b['date']));

        // Chart sizing: fit the card; scroll sideways only when there are many exams,
        // opening on the newest. Date labels thin out so they never overlap.
        final chartAvail = MediaQuery.sizeOf(context).width - 40;
        final chartWidth = chartMarks.length * 44.0 > chartAvail ? chartMarks.length * 44.0 : chartAvail;
        final labelStep = ((58 * chartMarks.length) / chartWidth).ceil().clamp(1, 1000);
        final chartPan = TransformationController(
            Matrix4.translationValues(chartWidth > chartAvail ? -(chartWidth - chartAvail) : 0, 0, 0));

        final pcts = marks.map((m) => (m['score'] / m['maxScore']) as double).toList();
        final avg = pcts.reduce((a, b) => a + b) / pcts.length;
        final best = pcts.reduce((a, b) => a > b ? a : b);
        final latest = pcts.first;

        return ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 28),
          children: [
            ZestFadeIn(
              child: Row(
                children: [
                  Expanded(child: _statTile('Average', formatPercent(avg), _scoreColor(avg))),
                  const SizedBox(width: 10),
                  Expanded(child: _statTile('Best', formatPercent(best), _scoreColor(best))),
                  const SizedBox(width: 10),
                  Expanded(child: _statTile('Latest', formatPercent(latest), _scoreColor(latest))),
                ],
              ),
            ),
            const SizedBox(height: 22),
            Text('Performance trend',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: p.textPrimary, letterSpacing: -0.3)),
            const SizedBox(height: 12),
            
            // GRAPH CONTAINER
            Container(
              height: 260,
              padding: const EdgeInsets.only(top: 20, bottom: 12),
              decoration: BoxDecoration(
                color: p.surface, // Deep dark background like the stock app
                borderRadius: BorderRadius.circular(22),
              ),
              child: LayoutBuilder(builder: (context, box) => ClipRRect(
                borderRadius: BorderRadius.circular(22),
                child: InteractiveViewer(
                  transformationController: chartPan,
                  panEnabled: true,
                  scaleEnabled: true,
                  constrained: false, // This is CRITICAL. It allows the graph to be wider than the screen!
                  minScale: 0.5,
                  maxScale: 3.0,
                  boundaryMargin: const EdgeInsets.symmetric(horizontal: 20),
                  child: Container(
                    height: 228, // 260 - top(20) - bottom(12) padding
                    // Give each point roughly 60px of width, so it's horizontally scrollable if there are many
                    // Fits the card; only grows (and pans sideways) when there are many exams.
                    width: chartWidth < box.maxWidth ? box.maxWidth : chartWidth,
                    padding: const EdgeInsets.only(right: 20, left: 10),
                    child: LineChart(
                LineChartData(
                  minY: 0,
                  maxY: 120, // Increased to provide headroom for the tooltips
                  // Breathing room so the first / last point and label stay inside the card.
                  minX: -0.4,
                  maxX: chartMarks.length - 0.6,
                  gridData: FlGridData(
                    show: true,
                    drawVerticalLine: false, // No vertical lines in the reference
                    horizontalInterval: 25,
                    getDrawingHorizontalLine: (value) => FlLine(color: p.border.withOpacity(0.6), strokeWidth: 1),
                  ),
                  titlesData: FlTitlesData(
                    show: true,
                    bottomTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        reservedSize: 30,
                        interval: 1,
                        getTitlesWidget: (value, meta) {
                          final index = value.toInt();
                          if (index < 0 || index >= chartMarks.length || value != index.toDouble()) return const SizedBox.shrink();
                          // Always label the newest point; thin the rest so labels don't collide.
                          if ((chartMarks.length - 1 - index) % labelStep != 0) return const SizedBox.shrink();
                          
                          final date = chartMarks[index]['date'] as DateTime;
                          final month = DateFormat('MMM').format(date);
                          final weekNo = ((date.day - 1) / 7).floor() + 1;
                          
                          return Padding(
                            padding: const EdgeInsets.only(top: 8.0),
                            child: Text('$month W$weekNo', style: TextStyle(fontSize: 10, color: p.textTertiary, fontWeight: FontWeight.w500)),
                          );
                        },
                      ),
                    ),
                    leftTitles: AxisTitles(
                      sideTitles: SideTitles(
                        showTitles: true,
                        reservedSize: 35,
                        interval: 25,
                        getTitlesWidget: (value, meta) {
                          if (value % 25 != 0) return const SizedBox.shrink();
                          return Text('${value.toInt()}', style: TextStyle(fontSize: 10, color: p.textTertiary, fontWeight: FontWeight.w500));
                        },
                      ),
                    ),
                    rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                    topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  ),
                  borderData: FlBorderData(show: false),
                  lineBarsData: [
                    LineChartBarData(
                      spots: chartMarks.asMap().entries.map((e) {
                        final percentage = (e.value['score'] / e.value['maxScore']) * 100;
                        return FlSpot(e.key.toDouble(), percentage.toDouble());
                      }).toList(),
                      isCurved: true,
                      preventCurveOverShooting: true,
                      curveSmoothness: 0.25,
                      color: p.accent,
                      barWidth: 3,
                      isStrokeCapRound: true,
                      dotData: FlDotData(
                        show: true,
                        getDotPainter: (spot, percent, bar, index) =>
                            FlDotCirclePainter(radius: 3.5, color: p.accent, strokeWidth: 2, strokeColor: p.surface),
                      ),
                      belowBarData: BarAreaData(
                        show: true,
                        gradient: LinearGradient(
                          colors: [
                            p.accent.withOpacity(0.22),
                            p.accent.withOpacity(0.0),
                          ],
                          begin: Alignment.topCenter,
                          end: Alignment.bottomCenter,
                        ),
                      ),
                    ),
                  ],
                  lineTouchData: LineTouchData(
                    getTouchedSpotIndicator: (LineChartBarData barData, List<int> spotIndexes) {
                      return spotIndexes.map((index) {
                        return TouchedSpotIndicatorData(
                          FlLine(color: p.textTertiary, strokeWidth: 1, dashArray: [4, 4]),
                          FlDotData(
                            show: true,
                            getDotPainter: (spot, percent, barData, index) {
                              return FlDotCirclePainter(
                                radius: 5,
                                color: p.accent,
                                strokeWidth: 2,
                                strokeColor: p.surface,
                              );
                            },
                          ),
                        );
                      }).toList();
                    },
                    touchTooltipData: LineTouchTooltipData(
                      fitInsideHorizontally: true,
                      fitInsideVertically: true,
                      getTooltipColor: (touchedSpot) => p.textPrimary,
                      tooltipBorderRadius: BorderRadius.circular(8),
                      getTooltipItems: (touchedSpots) {
                        return touchedSpots.map((LineBarSpot touchedSpot) {
                          return LineTooltipItem(
                            '${touchedSpot.y.round()}%\n${chartMarks[touchedSpot.x.toInt()]['title']}',
                            TextStyle(color: p.background, fontWeight: FontWeight.bold, fontSize: 12),
                          );
                        }).toList();
                      },
                    ),
                    ),
                  ),
                ),
              ),
            ),
          )),
        ),
            
            const SizedBox(height: 26),
            Text('Recent marks', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: p.textPrimary, letterSpacing: -0.3)),
            const SizedBox(height: 12),
            for (final entry in marks.asMap().entries)
              ZestFadeIn(index: entry.key, child: _markRow(entry.value)),
          ],
        );
      },
    );
  }

  // ── HOMEWORK TAB ─────────────────────────────────────────────────────────────

  Widget _buildHomeworkTab() {
    return StreamBuilder<QuerySnapshot>(
      stream: _homeworkStream,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const ZestSkeletonList();
        }
        if (snapshot.hasError) {
          return _buildEmptyState('Could not load', message: 'Check your internet connection and try again.', icon: Icons.cloud_off_rounded);
        }

        // Only the last 7 days (today + 6 before), same window the server keeps.
        final nowLocal = DateTime.now();
        final cutoff = DateTime(nowLocal.year, nowLocal.month, nowLocal.day)
            .subtract(const Duration(days: _homeworkKeepDays - 1));
        // Same subject + text + day appears once, even if it was posted twice
        // (a repeated post, or one copy per section when the section is blank).
        final seen = <String>{};
        final docs = (snapshot.data?.docs ?? []).where((d) {
          final data = d.data() as Map<String, dynamic>;
          final date = _parseDate(data['date'] ?? data['createdAt']);
          if (date.isBefore(cutoff)) return false;
          final key = '${DateTime(date.year, date.month, date.day)}|'
              '${(data['subject'] ?? '').toString().trim().toLowerCase()}|'
              '${(data['description'] ?? '').toString().trim().toLowerCase()}';
          return seen.add(key);
        }).toList();
        if (docs.isEmpty) {
          return _buildEmptyState('No homework this week', message: 'Homework from the last $_homeworkKeepDays days shows here. You also get a notification when new homework is posted.', icon: Icons.menu_book_rounded);
        }

        // Group by Date
        final groupedHomework = <DateTime, List<Map<String, dynamic>>>{};
        
        for (final d in docs) {
          final data = d.data() as Map<String, dynamic>;
          final parsedDate = _parseDate(data['date'] ?? data['createdAt']);
          final normalizedDate = DateTime(parsedDate.year, parsedDate.month, parsedDate.day);
          
          groupedHomework.putIfAbsent(normalizedDate, () => []).add({
            'subject': data['subject']?.toString() ?? 'Unknown',
            'description': data['description']?.toString() ?? '',
            'originalDate': parsedDate,
          });
        }
        
        final sortedDates = groupedHomework.keys.toList()
          ..sort((a, b) => b.compareTo(a));
        for (final list in groupedHomework.values) {
          list.sort((a, b) => (b['originalDate'] as DateTime).compareTo(a['originalDate'] as DateTime));
        }

        return ListView.builder(
          padding: const EdgeInsets.all(20),
          itemCount: sortedDates.length,
          itemBuilder: (context, index) {
            final date = sortedDates[index];
            final homeworkList = groupedHomework[date]!;
            
            // Format the date header
            final now = DateTime.now();
            final today = DateTime(now.year, now.month, now.day);
            final yesterday = today.subtract(const Duration(days: 1));
            
            String dateHeader;
            if (date == today) {
              dateHeader = 'Today';
            } else if (date == yesterday) {
              dateHeader = 'Yesterday';
            } else {
              dateHeader = DateFormat('dd MMM yyyy').format(date);
            }
            
            return Container(
              margin: const EdgeInsets.only(bottom: 14),
              decoration: BoxDecoration(
                color: p.surface,
                borderRadius: BorderRadius.circular(22),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Date Header
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: BoxDecoration(
                      color: p.accentSoft,
                      borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.calendar_today, size: 16, color: p.accent),
                        const SizedBox(width: 8),
                        Text(
                          dateHeader, 
                          style: TextStyle(fontWeight: FontWeight.bold, color: p.textPrimary, fontSize: 14)
                        ),
                      ],
                    ),
                  ),
                  
                  // Homework Subjects
                  ...homeworkList.asMap().entries.map((entry) {
                    final isLast = entry.key == homeworkList.length - 1;
                    final hw = entry.value;
                    
                    return Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(
                        border: isLast ? null : Border(bottom: BorderSide(color: p.border)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(hw['subject'], style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: p.textPrimary)),
                          const SizedBox(height: 8),
                          Text(hw['description'], style: TextStyle(fontSize: 14, color: p.textSecondary, height: 1.5)),
                        ],
                      ),
                    );
                  }).toList(),
                ],
              ),
            );
          },
        );
      },
    );
  }

  // ── FEES TAB ─────────────────────────────────────────────────────────────────

  Widget _buildFeesTab() {
    return StreamBuilder<DocumentSnapshot>(
      stream: _studentStream,
      builder: (context, studentSnapshot) {
        if (studentSnapshot.connectionState == ConnectionState.waiting) {
          return const ZestSkeletonList();
        }
        if (studentSnapshot.hasError) {
          return _buildEmptyState('Could not load fee details', message: 'Check your internet connection and try again.', icon: Icons.cloud_off_rounded);
        }

        final studentData = (studentSnapshot.data?.data() as Map<String, dynamic>?) ?? {};
        
        // CRITICAL FIX: We must use finalFee/totalFee to account for Scholarships and RTE discounts.
        // We cannot just use 'academicFee' because it is the base fee before discounts!
        final double totalFinalFee = _toDouble(studentData['finalFee'] ?? studentData['totalFee']);
        final double totalBusFee = _toDouble(studentData['vanFee']);
        
        // The academic fee is simply the final discounted total minus the fixed bus fee.
        double totalAcademicFee = totalFinalFee - totalBusFee;
        if (totalAcademicFee < 0) totalAcademicFee = 0;
        // Old balance (unpaid fee from earlier years, entered on the website) is
        // collected as academic fee, same as the website's Collect Fee screen.
        final double oldBalance = _toDouble(studentData['oldBalance']);
        if (oldBalance > 0) totalAcademicFee += oldBalance;

        return StreamBuilder<QuerySnapshot>(
          stream: _feeBillsStream,
          builder: (context, feeSnapshot) {
            if (feeSnapshot.connectionState == ConnectionState.waiting) {
              return const ZestSkeletonList();
            }
            if (feeSnapshot.hasError) {
              return _buildEmptyState('Could not load payments', message: 'Check your internet connection and try again.', icon: Icons.cloud_off_rounded);
            }

            // Only bills of the student's current academic year count. What was
            // left unpaid in earlier years is already in the old balance (the
            // website carries it over when the student is promoted).
            final String studentYear = (studentData['academicYear'] ?? '').toString().trim();
            String yearOf(QueryDocumentSnapshot d) => ((d.data() as Map<String, dynamic>)['academicYear'] ?? '').toString().trim();
            int newestFirst(QueryDocumentSnapshot a, QueryDocumentSnapshot b) {
              final da = _parseDate((a.data() as Map<String, dynamic>)['createdAt'] ?? (a.data() as Map<String, dynamic>)['updatedAt']);
              final db = _parseDate((b.data() as Map<String, dynamic>)['createdAt'] ?? (b.data() as Map<String, dynamic>)['updatedAt']);
              return db.compareTo(da);
            }
            final allDocs = feeSnapshot.data?.docs ?? [];
            final docs = allDocs.where((d) => yearOf(d) == studentYear).toList()..sort(newestFirst);
            final earlierDocs = allDocs.where((d) => yearOf(d) != studentYear).toList()
              ..sort((a, b) => yearOf(b).compareTo(yearOf(a)) != 0 ? yearOf(b).compareTo(yearOf(a)) : newestFirst(a, b));

            double totalAcademicPaid = 0;
            double totalBusPaid = 0;

            for (var doc in docs) {
              final data = doc.data() as Map<String, dynamic>;
              totalAcademicPaid += _toDouble(data['academicPaid']);
              totalBusPaid += _toDouble(data['busPaid']);
            }

            final double academicBalance = totalAcademicFee - totalAcademicPaid;
            final double busBalance = totalBusFee - totalBusPaid;
            final double totalBalance = academicBalance + busBalance;
            
            final double totalAmount = totalAcademicFee + totalBusFee;
            final double totalPaid = totalAcademicPaid + totalBusPaid;

            return ListView(
              padding: const EdgeInsets.all(20),
              children: [
                // Fee summary
                ZestFadeIn(
                  child: ZestCard(
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(totalBalance > 0 ? 'Balance to pay' : 'Fees status',
                            style: TextStyle(color: p.textSecondary, fontSize: 13, fontWeight: FontWeight.w600)),
                        const SizedBox(height: 4),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Expanded(
                              child: Text(totalBalance > 0 ? formatRupees(totalBalance) : 'Fully paid',
                                  style: TextStyle(
                                      color: totalBalance > 0 ? p.textPrimary : p.success,
                                      fontSize: 30,
                                      fontWeight: FontWeight.w700,
                                      letterSpacing: -0.8)),
                            ),
                            if (totalAmount > 0)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 6),
                                child: Text('${formatPercent(totalPaid / totalAmount)} paid',
                                    style: TextStyle(color: p.accent, fontSize: 13, fontWeight: FontWeight.w700)),
                              ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: LinearProgressIndicator(
                            value: totalAmount > 0 ? (totalPaid / totalAmount).clamp(0.0, 1.0) : 1,
                            minHeight: 8,
                            color: totalBalance > 0 ? p.accent : p.success,
                            backgroundColor: p.surfaceAlt,
                          ),
                        ),
                        const SizedBox(height: 16),
                        _buildFeeBreakdownLine('Total fee', formatRupees(totalAmount)),
                        const SizedBox(height: 8),
                        _buildFeeBreakdownLine('Paid so far', formatRupees(totalPaid)),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 16),

                // Detailed Breakdown Cards
                Row(
                  children: [
                    Expanded(child: _buildBalanceCard('School fee due', academicBalance, totalAcademicFee, totalAcademicPaid, Icons.school,
                        note: oldBalance > 0 ? 'Includes old balance ${formatRupees(oldBalance)}' : null)),
                    const SizedBox(width: 16),
                    Expanded(child: _buildBalanceCard('Bus fee due', busBalance, totalBusFee, totalBusPaid, Icons.directions_bus)),
                  ],
                ),
                
                const SizedBox(height: 26),
                Text('Payment history', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: p.textPrimary, letterSpacing: -0.3)),
                const SizedBox(height: 12),

                if (docs.isEmpty)
                  ZestEmptyState(compact: true, icon: Icons.receipt_long_rounded, title: earlierDocs.isEmpty ? 'No payments yet' : 'No payments this year yet', message: 'Receipts appear here after each payment at the school office.'),

                ...(() {
                  double runningBalance = totalBalance;
                  final List<Widget> transactionCards = [];
                  // This year's receipts (with the running balance), then earlier years' receipts.
                  final entries = <MapEntry<QueryDocumentSnapshot, String?>>[
                    for (final d in docs) MapEntry(d, null),
                    for (final d in earlierDocs) MapEntry(d, yearOf(d)),
                  ];
                  String? lastEarlierYear;
                  bool earlierHeadingShown = false;
                  for (var i = 0; i < entries.length; i++) {
                    final d = entries[i].key;
                    final earlierYear = entries[i].value;
                    final data = d.data() as Map<String, dynamic>;
                    final acadPaid = _toDouble(data['academicPaid']);
                    final bPaid = _toDouble(data['busPaid']);
                    final totPaid = _toDouble(data['totalPaid']);
                    final date = _parseDate(data['createdAt'] ?? data['updatedAt']);
                    final billNo = data['billNumber']?.toString() ?? '';

                    final String balanceText;
                    if (earlierYear == null) {
                      balanceText = 'Balance ${formatRupees(runningBalance)}';
                      // Add this payment back for the next older receipt
                      runningBalance += totPaid.toDouble();
                    } else {
                      balanceText = earlierYear.isEmpty ? 'Earlier year' : 'Year $earlierYear';
                      if (!earlierHeadingShown || earlierYear != lastEarlierYear) {
                        transactionCards.add(Padding(
                          padding: const EdgeInsets.only(top: 8, bottom: 10),
                          child: Text(earlierYear.isEmpty ? 'Earlier academic years' : 'Academic year $earlierYear',
                              style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: p.textSecondary)),
                        ));
                        earlierHeadingShown = true;
                        lastEarlierYear = earlierYear;
                      }
                    }

                    transactionCards.add(
                      Container(
                        margin: const EdgeInsets.only(bottom: 12),
                        decoration: BoxDecoration(
                          color: p.surface,
                          borderRadius: BorderRadius.circular(18),
                        ),
                        child: Column(
                          children: [
                            ListTile(
                              contentPadding: const EdgeInsets.only(left: 16, right: 16, top: 8, bottom: 0),
                              leading: Container(
                                width: 44,
                                height: 44,
                                decoration: BoxDecoration(
                                  color: p.successSoft,
                                  borderRadius: BorderRadius.circular(14),
                                ),
                                child: Icon(Icons.receipt_long_rounded, color: p.success, size: 22),
                              ),
                              title: Text(billNo.isNotEmpty ? 'Receipt #$billNo' : 'Payment receipt', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15, color: p.textPrimary)),
                              subtitle: Padding(
                                padding: const EdgeInsets.only(top: 4.0),
                                child: Text(DateFormat('d MMM yyyy').format(date), style: TextStyle(color: p.textTertiary, fontSize: 12.5, fontWeight: FontWeight.w500)),
                              ),
                              trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text(formatRupees(totPaid), style: TextStyle(color: p.success, fontWeight: FontWeight.w700, fontSize: 16)),
                                  Text(balanceText, style: TextStyle(color: p.textTertiary, fontWeight: FontWeight.w600, fontSize: 12)),
                                ],
                              ),
                            ),
                            Divider(height: 16, indent: 16, endIndent: 16, color: p.border, thickness: 1),
                            Padding(
                              padding: const EdgeInsets.only(left: 16, right: 16, bottom: 14),
                              child: Column(
                                children: [
                                  if (acadPaid > 0)
                                    _buildFeeBreakdownRow('School fee', acadPaid.toDouble()),
                                  if (bPaid > 0)
                                    _buildFeeBreakdownRow('Bus fee', bPaid.toDouble()),
                                  const SizedBox(height: 10),
                                  ReceiptButtons(
                                    key: ValueKey('receipt_${d.id}'),
                                    billId: d.id,
                                    title: billNo.isNotEmpty ? 'Receipt #$billNo' : 'Payment receipt',
                                  ),
                                ],
                              ),
                            )
                          ],
                        ),
                      )
                    );
                  }
                  return transactionCards;
                })(),
              ],
            );
          },
        );
      },
    );
  }

  Color _scoreColor(double fraction) => fraction >= 0.8 ? p.success : (fraction >= 0.5 ? p.warning : p.danger);

  Widget _statTile(String label, String value, Color color) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(18)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: p.textSecondary)),
          const SizedBox(height: 4),
          Text(value, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: color, letterSpacing: -0.5)),
        ],
      ),
    );
  }

  /// One exam: score badge, title + date, and a thin score bar.
  Widget _markRow(Map<String, dynamic> mark) {
    final fraction = ((mark['score'] / mark['maxScore']) as double).clamp(0.0, 1.0);
    final c = _scoreColor(fraction);
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(color: p.surface, borderRadius: BorderRadius.circular(18)),
      child: Row(
        children: [
          Container(
            width: 52,
            height: 52,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: c.withValues(alpha: 0.13), borderRadius: BorderRadius.circular(15)),
            child: Text(formatPercent(fraction), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: c)),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(mark['title'],
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: p.textPrimary)),
                    ),
                    Text('${_fmtScore(mark['score'])}/${_fmtScore(mark['maxScore'])}',
                        style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: p.textSecondary)),
                  ],
                ),
                const SizedBox(height: 3),
                Text(DateFormat('d MMM yyyy').format(mark['date']), style: TextStyle(fontSize: 12.5, color: p.textTertiary)),
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(value: fraction, minHeight: 5, color: c, backgroundColor: p.surfaceAlt),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// Shows 85 instead of 85.0 while keeping real decimals like 42.5.
  String _fmtScore(dynamic v) {
    final d = _toDouble(v);
    return d == d.roundToDouble() ? d.toStringAsFixed(0) : d.toString();
  }

  Widget _buildBalanceCard(String title, double balance, double total, double paid, IconData icon, {String? note}) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: p.surface,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: p.accent, size: 22),
          const SizedBox(height: 10),
          Text(title, style: TextStyle(color: p.textSecondary, fontSize: 12, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text(balance > 0 ? formatRupees(balance) : 'Paid', style: TextStyle(color: balance > 0 ? p.textPrimary : p.success, fontSize: 21, fontWeight: FontWeight.w700, letterSpacing: -0.4)),
          const SizedBox(height: 10),
          ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(
              value: total > 0 ? (paid / total).clamp(0.0, 1.0) : 1,
              minHeight: 5,
              color: balance > 0 ? p.warning : p.success,
              backgroundColor: p.surfaceAlt,
            ),
          ),
          const SizedBox(height: 6),
          Text('of ${formatRupees(total)}', style: TextStyle(color: p.textTertiary, fontSize: 11.5)),
          if (note != null) ...[
            const SizedBox(height: 4),
            Text(note, style: TextStyle(color: p.warning, fontSize: 11.5, fontWeight: FontWeight.w600)),
          ],
        ],
      ),
    );
  }

  Widget _buildFeeBreakdownLine(String label, String value) {
    return Row(
      children: [
        Expanded(child: Text(label, style: TextStyle(color: p.textSecondary, fontSize: 14))),
        Text(value, style: TextStyle(color: p.textPrimary, fontSize: 15, fontWeight: FontWeight.w600)),
      ],
    );
  }

  Widget _buildFeeBreakdownRow(String label, num amount) {
    if (amount == 0) return const SizedBox.shrink();
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: TextStyle(color: p.textSecondary, fontSize: 14)),
        Text(formatRupees(amount), style: TextStyle(color: p.textPrimary, fontWeight: FontWeight.w600, fontSize: 14)),
      ],
    );
  }

  /// Scrollable (so the header still collapses), top-aligned empty / error state.
  Widget _buildEmptyState(String title, {String? message, IconData icon = Icons.inbox_rounded}) {
    return ListView(
      padding: const EdgeInsets.symmetric(horizontal: 20),
      children: [ZestEmptyState(compact: true, icon: icon, title: title, message: message)],
    );
  }
}
