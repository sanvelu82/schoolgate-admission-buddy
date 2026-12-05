import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';
import '../widgets/zest.dart';

class StudentDetailScreen extends StatefulWidget {
  final String studentId;
  final String studentName;
  final String className;
  final String section;
  final String rollNumber;
  final String attendanceStatus;

  const StudentDetailScreen({
    Key? key,
    required this.studentId,
    required this.studentName,
    required this.className,
    required this.section,
    required this.rollNumber,
    required this.attendanceStatus,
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
              expandedHeight: 284,
              pinned: true,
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
                          const SizedBox(height: 20),
                        Hero(
                          tag: 'avatar_${widget.studentId}',
                          child: Container(
                            width: 80,
                            height: 80,
                            decoration: BoxDecoration(
                              color: AppPalette.header.accentSoft,
                              shape: BoxShape.circle,
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              widget.studentName.isNotEmpty ? widget.studentName[0].toUpperCase() : 'S',
                              style: TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: p.accent),
                            ),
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
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return _buildEmptyState('Could not load data. Please try again later.');
        }

        final docs = snapshot.data?.docs ?? [];
        if (docs.isEmpty) {
          return _buildEmptyState('No exam marks available yet.');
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

        return ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text('Performance Trend (All Exams)',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.3)),
            const SizedBox(height: 20),
            
            // GRAPH CONTAINER
            Container(
              height: 280,
              padding: const EdgeInsets.only(top: 24, bottom: 12), // Remove horizontal padding for edge-to-edge scroll
              decoration: BoxDecoration(
                color: p.surface, // Deep dark background like the stock app
                borderRadius: BorderRadius.circular(22),
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(22),
                child: InteractiveViewer(
                  panEnabled: true,
                  scaleEnabled: true,
                  constrained: false, // This is CRITICAL. It allows the graph to be wider than the screen!
                  minScale: 0.5,
                  maxScale: 3.0,
                  boundaryMargin: const EdgeInsets.symmetric(horizontal: 20),
                  child: Container(
                    height: 244, // 280 - top(24) - bottom(12) padding = 244
                    // Give each point roughly 60px of width, so it's horizontally scrollable if there are many
                    width: chartMarks.length * 60.0 < MediaQuery.of(context).size.width - 40 
                        ? MediaQuery.of(context).size.width - 40 
                        : chartMarks.length * 60.0,
                    padding: const EdgeInsets.only(right: 20, left: 10),
                    child: LineChart(
                LineChartData(
                  minY: 0,
                  maxY: 120, // Increased to provide headroom for the tooltips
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
                          if (index < 0 || index >= chartMarks.length) return const SizedBox.shrink();
                          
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
                      isCurved: false, // Angular, jagged line like a stock chart
                      color: p.accent,
                      barWidth: 2.5,
                      isStrokeCapRound: true,
                      dotData: const FlDotData(
                        show: false, // Hide dots to make it look like a pure trend line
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
          ),
        ),
            
            const SizedBox(height: 30),
            Text('Recent Marks', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: p.textPrimary, letterSpacing: -0.3)),
            const SizedBox(height: 10),
            
            ...marks.map((mark) {
              final percentage = (mark['score'] / mark['maxScore']) * 100;
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22)),
                elevation: 0,
                child: ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                  title: Text(mark['title'], style: const TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: Text(DateFormat('dd MMM yyyy').format(mark['date'])),
                  trailing: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(
                      color: percentage >= 80 ? p.successSoft : (percentage >= 50 ? p.warningSoft : p.dangerSoft),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      '${_fmtScore(mark['score'])} / ${_fmtScore(mark['maxScore'])}',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: percentage >= 80 ? p.success : (percentage >= 50 ? p.warning : p.danger),
                      ),
                    ),
                  ),
                ),
              );
            }).toList(),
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
          return const Center(child: CircularProgressIndicator());
        }
        if (snapshot.hasError) {
          return _buildEmptyState('Could not load data. Please try again later.');
        }

        // Only the last 7 days (today + 6 before), same window the server keeps.
        final nowLocal = DateTime.now();
        final cutoff = DateTime(nowLocal.year, nowLocal.month, nowLocal.day)
            .subtract(const Duration(days: _homeworkKeepDays - 1));
        final docs = (snapshot.data?.docs ?? []).where((d) {
          final data = d.data() as Map<String, dynamic>;
          return !_parseDate(data['date'] ?? data['createdAt']).isBefore(cutoff);
        }).toList();
        if (docs.isEmpty) {
          return _buildEmptyState('No homework in the last $_homeworkKeepDays days.');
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
          return const Center(child: CircularProgressIndicator());
        }
        if (studentSnapshot.hasError) {
          return _buildEmptyState('Could not load fee details.');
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
              return const Center(child: CircularProgressIndicator());
            }
            if (feeSnapshot.hasError) {
              return _buildEmptyState('Could not load payment history.');
            }

            final docs = feeSnapshot.data?.docs ?? [];
            docs.sort((a, b) {
              final da = _parseDate((a.data() as Map<String, dynamic>)['createdAt'] ?? (a.data() as Map<String, dynamic>)['updatedAt']);
              final db = _parseDate((b.data() as Map<String, dynamic>)['createdAt'] ?? (b.data() as Map<String, dynamic>)['updatedAt']);
              return db.compareTo(da);
            });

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
                ZestCard(
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    children: [
                      _buildFeeBreakdownLine('Total Billed', '₹${totalAmount.toStringAsFixed(0)}'),
                      const SizedBox(height: 10),
                      _buildFeeBreakdownLine('Amount Paid', '₹${totalPaid.toStringAsFixed(0)}'),
                      const SizedBox(height: 14),
                      const ZestDashedDivider(),
                      const SizedBox(height: 14),
                      Row(
                        children: [
                          Expanded(child: Text('Outstanding Balance', style: TextStyle(color: p.textPrimary, fontSize: 16, fontWeight: FontWeight.w600))),
                          Text('₹${totalBalance.toStringAsFixed(0)}', style: TextStyle(color: p.accent, fontSize: 30, fontWeight: FontWeight.w700, letterSpacing: -0.8)),
                        ],
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 16),

                // Detailed Breakdown Cards
                Row(
                  children: [
                    Expanded(child: _buildBalanceCard('Academic Balance', academicBalance, totalAcademicFee, totalAcademicPaid, Icons.school)),
                    const SizedBox(width: 16),
                    Expanded(child: _buildBalanceCard('Transport Balance', busBalance, totalBusFee, totalBusPaid, Icons.directions_bus)),
                  ],
                ),
                
                const SizedBox(height: 30),
                Text('Payment History', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: p.textPrimary)),
                const SizedBox(height: 16),
                
                if (docs.isEmpty) _buildEmptyState('No payment records found.'),
                
                ...(() {
                  double runningBalance = totalBalance;
                  final List<Widget> transactionCards = [];
                  for (var i = 0; i < docs.length; i++) {
                    final d = docs[i];
                    final data = d.data() as Map<String, dynamic>;
                    final acadPaid = _toDouble(data['academicPaid']);
                    final bPaid = _toDouble(data['busPaid']);
                    final totPaid = _toDouble(data['totalPaid']);
                    final date = _parseDate(data['createdAt'] ?? data['updatedAt']);
                    final billNo = data['billNumber']?.toString() ?? '';
                    
                    final double displayBalance = runningBalance;
                    // Add this payment back for the next older receipt
                    runningBalance += totPaid.toDouble();

                    transactionCards.add(
                      Container(
                        margin: const EdgeInsets.only(bottom: 20),
                        decoration: BoxDecoration(
                          color: p.surface,
                          borderRadius: BorderRadius.circular(20),
                                                  ),
                        child: Column(
                          children: [
                            ListTile(
                              contentPadding: const EdgeInsets.only(left: 20, right: 20, top: 12, bottom: 4),
                              leading: Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: p.successSoft,
                                  shape: BoxShape.circle,
                                ),
                                child: Icon(Icons.check_circle_rounded, color: p.success, size: 24),
                              ),
                              title: Text(billNo.isNotEmpty ? 'Receipt #$billNo' : 'Payment Receipt', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: p.textPrimary)),
                              subtitle: Padding(
                                padding: const EdgeInsets.only(top: 4.0),
                                child: Text(DateFormat('dd MMMM yyyy').format(date), style: TextStyle(color: p.textTertiary, fontSize: 13, fontWeight: FontWeight.w500)),
                              ),
                              trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text('+ ₹${totPaid.toStringAsFixed(0)}', style: TextStyle(color: p.success, fontWeight: FontWeight.w900, fontSize: 16)),
                                  Text('Bal: ₹${displayBalance.toStringAsFixed(0)}', style: TextStyle(color: p.warning, fontWeight: FontWeight.bold, fontSize: 12)),
                                ],
                              ),
                            ),
                            Divider(height: 24, color: p.border, thickness: 1),
                            Padding(
                              padding: const EdgeInsets.only(left: 24, right: 24, bottom: 20),
                              child: Column(
                                children: [
                                  if (acadPaid > 0)
                                    _buildFeeBreakdownRow('Academic Fee Paid', acadPaid.toDouble()),
                                  if (bPaid > 0)
                                    _buildFeeBreakdownRow('Transport Fee Paid', bPaid.toDouble()),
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

  /// Shows 85 instead of 85.0 while keeping real decimals like 42.5.
  String _fmtScore(dynamic v) {
    final d = _toDouble(v);
    return d == d.roundToDouble() ? d.toStringAsFixed(0) : d.toString();
  }

  Widget _buildBalanceCard(String title, double balance, double total, double paid, IconData icon) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: p.surface,
        borderRadius: BorderRadius.circular(16),
              ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: p.accent, size: 24),
          const SizedBox(height: 12),
          Text(title, style: TextStyle(color: p.textSecondary, fontSize: 12, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text('₹${balance.toStringAsFixed(0)}', style: TextStyle(color: balance > 0 ? p.danger : p.success, fontSize: 22, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Text('Total: ₹${total.toStringAsFixed(0)}', style: TextStyle(color: p.textTertiary, fontSize: 10)),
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
        Text('₹${amount.toStringAsFixed(0)}', style: TextStyle(color: p.textPrimary, fontWeight: FontWeight.w600, fontSize: 14)),
      ],
    );
  }

  Widget _buildEmptyState(String message) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.inbox, size: 64, color: p.textTertiary),
          const SizedBox(height: 16),
          Text(message, style: TextStyle(color: p.textSecondary, fontSize: 16)),
        ],
      ),
    );
  }
}
