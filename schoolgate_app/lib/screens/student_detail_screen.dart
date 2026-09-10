import 'package:flutter/material.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:intl/intl.dart';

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
  late TabController _tabController;

  DateTime _parseDate(dynamic dateVal) {
    if (dateVal is Timestamp) return dateVal.toDate();
    if (dateVal is String) return DateTime.tryParse(dateVal) ?? DateTime.now();
    return DateTime.now();
  }

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFFF5F5F5),
      body: NestedScrollView(
        headerSliverBuilder: (context, innerBoxIsScrolled) {
          return [
            SliverAppBar(
              expandedHeight: 260,
              pinned: true,
              backgroundColor: const Color(0xFFE91E63),
              flexibleSpace: FlexibleSpaceBar(
                background: Container(
                  decoration: const BoxDecoration(
                    gradient: LinearGradient(
                      colors: [Color(0xFFE91E63), Color(0xFF9C27B0)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                  ),
                  child: SafeArea(
                    child: Padding(
                      padding: const EdgeInsets.only(bottom: 50.0), // Padding for TabBar
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          const SizedBox(height: 20),
                        Hero(
                          tag: 'avatar_${widget.studentId}',
                          child: Container(
                            width: 80,
                            height: 80,
                            decoration: const BoxDecoration(
                              color: Colors.white,
                              shape: BoxShape.circle,
                            ),
                            alignment: Alignment.center,
                            child: Text(
                              widget.studentName.isNotEmpty ? widget.studentName[0].toUpperCase() : 'S',
                              style: const TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: Colors.pink),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          widget.studentName,
                          style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: Colors.white),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Class ${widget.className} - ${widget.section} • Reg No: ${widget.rollNumber}',
                          style: const TextStyle(fontSize: 14, color: Colors.white70),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            bottom: TabBar(
                controller: _tabController,
                indicatorColor: Colors.white,
                indicatorWeight: 3,
                labelColor: Colors.white,
                unselectedLabelColor: Colors.white70,
                labelStyle: const TextStyle(fontWeight: FontWeight.bold),
                tabs: const [
                  Tab(text: 'Exams'),
                  Tab(text: 'Homework'),
                  Tab(text: 'Fees'),
                ],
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
      stream: FirebaseFirestore.instance
          .collection('marks')
          .where('studentId', isEqualTo: widget.studentId)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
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
            'score': (data['score'] ?? 0.0) as num,
            'maxScore': (data['maxScore'] ?? 100.0) as num,
            'title': data['title'] ?? 'Weekly Exam',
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
            const Text('Performance Trend (All Exams)', 
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 20),
            
            // GRAPH CONTAINER
            Container(
              height: 280,
              padding: const EdgeInsets.only(top: 24, bottom: 12), // Remove horizontal padding for edge-to-edge scroll
              decoration: BoxDecoration(
                color: const Color(0xFF121212), // Deep dark background like the stock app
                borderRadius: BorderRadius.circular(16),
                boxShadow: [
                  BoxShadow(color: Colors.black.withOpacity(0.4), blurRadius: 15, offset: const Offset(0, 8))
                ],
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(16),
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
                    getDrawingHorizontalLine: (value) => FlLine(color: Colors.white.withOpacity(0.05), strokeWidth: 1),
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
                            child: Text('$month W$weekNo', style: const TextStyle(fontSize: 10, color: Colors.white38, fontWeight: FontWeight.w500)),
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
                          return Text('${value.toInt()}', style: const TextStyle(fontSize: 10, color: Colors.white38, fontWeight: FontWeight.w500));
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
                      color: const Color(0xFF00FF7F), // Neon green line
                      barWidth: 2.5,
                      isStrokeCapRound: true,
                      dotData: FlDotData(
                        show: false, // Hide dots to make it look like a pure trend line
                      ),
                      belowBarData: BarAreaData(
                        show: true,
                        gradient: LinearGradient(
                          colors: [
                            const Color(0xFF00FF7F).withOpacity(0.3),
                            const Color(0xFF00FF7F).withOpacity(0.0),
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
                          FlLine(color: Colors.white38, strokeWidth: 1, dashArray: [4, 4]),
                          FlDotData(
                            show: true,
                            getDotPainter: (spot, percent, barData, index) {
                              return FlDotCirclePainter(
                                radius: 5,
                                color: const Color(0xFF00FF7F),
                                strokeWidth: 2,
                                strokeColor: Colors.white,
                              );
                            },
                          ),
                        );
                      }).toList();
                    },
                    touchTooltipData: LineTouchTooltipData(
                      fitInsideHorizontally: true,
                      fitInsideVertically: true,
                      getTooltipColor: (touchedSpot) => const Color(0xFF1E1E2C),
                      tooltipBorderRadius: BorderRadius.circular(8),
                      getTooltipItems: (touchedSpots) {
                        return touchedSpots.map((LineBarSpot touchedSpot) {
                          return LineTooltipItem(
                            '${touchedSpot.y.round()}%\n${chartMarks[touchedSpot.x.toInt()]['title']}',
                            const TextStyle(color: Colors.white, fontWeight: FontWeight.bold, fontSize: 12),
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
            const Text('Recent Marks', style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 10),
            
            ...marks.map((mark) {
              final percentage = (mark['score'] / mark['maxScore']) * 100;
              return Card(
                margin: const EdgeInsets.only(bottom: 12),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                elevation: 0,
                child: ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
                  title: Text(mark['title'], style: const TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: Text(DateFormat('dd MMM yyyy').format(mark['date'])),
                  trailing: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(
                      color: (percentage >= 80 ? Colors.green : (percentage >= 50 ? Colors.orange : Colors.red)).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      '${mark['score']} / ${mark['maxScore']}',
                      style: TextStyle(
                        fontWeight: FontWeight.bold,
                        color: percentage >= 80 ? Colors.green : (percentage >= 50 ? Colors.orange : Colors.red),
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
      stream: FirebaseFirestore.instance
          .collection('homeworks')
          .where('className', isEqualTo: widget.className)
          .snapshots(),
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final docs = snapshot.data?.docs ?? [];
        if (docs.isEmpty) {
          return _buildEmptyState('No homework assigned yet.');
        }

        // Group by Date
        final groupedHomework = <DateTime, List<Map<String, dynamic>>>{};
        
        for (final d in docs) {
          final data = d.data() as Map<String, dynamic>;
          final parsedDate = _parseDate(data['date'] ?? data['createdAt']);
          final normalizedDate = DateTime(parsedDate.year, parsedDate.month, parsedDate.day);
          
          groupedHomework.putIfAbsent(normalizedDate, () => []).add({
            'subject': data['subject'] ?? 'Unknown',
            'description': data['description'] ?? '',
            'originalDate': parsedDate,
          });
        }
        
        final sortedDates = groupedHomework.keys.toList()
          ..sort((a, b) => b.compareTo(a));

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
              margin: const EdgeInsets.only(bottom: 24),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(16),
                boxShadow: [BoxShadow(color: Colors.grey.withOpacity(0.08), blurRadius: 12, offset: const Offset(0, 4))],
                border: Border.all(color: Colors.grey.shade100),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  // Date Header
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF8F0FA),
                      borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
                      border: const Border(bottom: BorderSide(color: Color(0xFFE5D5EB))),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.calendar_today, size: 16, color: Color(0xFF9C27B0)),
                        const SizedBox(width: 8),
                        Text(
                          dateHeader, 
                          style: const TextStyle(fontWeight: FontWeight.bold, color: Color(0xFF9C27B0), fontSize: 14)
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
                        border: isLast ? null : Border(bottom: BorderSide(color: Colors.grey.shade100)),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(hw['subject'], style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: Colors.black87)),
                          const SizedBox(height: 8),
                          Text(hw['description'], style: const TextStyle(fontSize: 14, color: Colors.black54, height: 1.5)),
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
      stream: FirebaseFirestore.instance.collection('students').doc(widget.studentId).snapshots(),
      builder: (context, studentSnapshot) {
        if (studentSnapshot.connectionState == ConnectionState.waiting) {
          return const Center(child: CircularProgressIndicator());
        }

        final studentData = (studentSnapshot.data?.data() as Map<String, dynamic>?) ?? {};
        
        // CRITICAL FIX: We must use finalFee/totalFee to account for Scholarships and RTE discounts.
        // We cannot just use 'academicFee' because it is the base fee before discounts!
        final double totalFinalFee = ((studentData['finalFee'] ?? studentData['totalFee'] ?? 0.0) as num).toDouble();
        final double totalBusFee = ((studentData['vanFee'] ?? 0.0) as num).toDouble();
        
        // The academic fee is simply the final discounted total minus the fixed bus fee.
        double totalAcademicFee = totalFinalFee - totalBusFee;
        if (totalAcademicFee < 0) totalAcademicFee = 0;

        return StreamBuilder<QuerySnapshot>(
          stream: FirebaseFirestore.instance
              .collection('feeBills')
              .where('regNo', isEqualTo: widget.rollNumber)
              .snapshots(),
          builder: (context, feeSnapshot) {
            if (feeSnapshot.connectionState == ConnectionState.waiting) {
              return const Center(child: CircularProgressIndicator());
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
              totalAcademicPaid += ((data['academicPaid'] ?? 0.0) as num).toDouble();
              totalBusPaid += ((data['busPaid'] ?? 0.0) as num).toDouble();
            }

            final double academicBalance = totalAcademicFee - totalAcademicPaid;
            final double busBalance = totalBusFee - totalBusPaid;
            final double totalBalance = academicBalance + busBalance;
            
            final double totalAmount = totalAcademicFee + totalBusFee;
            final double totalPaid = totalAcademicPaid + totalBusPaid;

            return ListView(
              padding: const EdgeInsets.all(20),
              children: [
                // Premium Summary Card
                Container(
                  padding: const EdgeInsets.all(24),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [Color(0xFF1E1E2C), Color(0xFF121212)],
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                    ),
                    borderRadius: BorderRadius.circular(24),
                    boxShadow: [
                      BoxShadow(color: Colors.black.withOpacity(0.3), blurRadius: 20, offset: const Offset(0, 10))
                    ],
                  ),
                  child: Column(
                    children: [
                      const Text('TOTAL OUTSTANDING BALANCE', style: TextStyle(color: Colors.white60, fontSize: 12, letterSpacing: 1.5, fontWeight: FontWeight.w600)),
                      const SizedBox(height: 12),
                      Text('₹${totalBalance.toStringAsFixed(0)}', style: const TextStyle(color: Color(0xFFFFD700), fontSize: 44, fontWeight: FontWeight.bold, letterSpacing: 1.2)),
                      const SizedBox(height: 30),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceAround,
                        children: [
                          _buildFeeMetric('Total Billed', '₹${totalAmount.toStringAsFixed(0)}'),
                          Container(height: 40, width: 1, color: Colors.white24),
                          _buildFeeMetric('Amount Paid', '₹${totalPaid.toStringAsFixed(0)}'),
                        ],
                      ),
                    ],
                  ),
                ),
                
                const SizedBox(height: 24),
                
                // Detailed Breakdown Cards
                Row(
                  children: [
                    Expanded(child: _buildBalanceCard('Academic Balance', academicBalance, totalAcademicFee, totalAcademicPaid, Icons.school)),
                    const SizedBox(width: 16),
                    Expanded(child: _buildBalanceCard('Transport Balance', busBalance, totalBusFee, totalBusPaid, Icons.directions_bus)),
                  ],
                ),
                
                const SizedBox(height: 30),
                const Text('Payment History', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold, color: Colors.black87)),
                const SizedBox(height: 16),
                
                if (docs.isEmpty) _buildEmptyState('No payment records found.'),
                
                ...(() {
                  double runningBalance = totalBalance;
                  final List<Widget> transactionCards = [];
                  for (var i = 0; i < docs.length; i++) {
                    final d = docs[i];
                    final data = d.data() as Map<String, dynamic>;
                    final acadPaid = (data['academicPaid'] ?? 0.0) as num;
                    final bPaid = (data['busPaid'] ?? 0.0) as num;
                    final totPaid = (data['totalPaid'] ?? 0.0) as num;
                    final date = _parseDate(data['createdAt'] ?? data['updatedAt']);
                    final billNo = data['billNumber']?.toString() ?? '';
                    
                    final double displayBalance = runningBalance;
                    // Add this payment back for the next older receipt
                    runningBalance += totPaid.toDouble();

                    transactionCards.add(
                      Container(
                        margin: const EdgeInsets.only(bottom: 20),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(20),
                          boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 20, offset: const Offset(0, 10))],
                        ),
                        child: Column(
                          children: [
                            ListTile(
                              contentPadding: const EdgeInsets.only(left: 20, right: 20, top: 12, bottom: 4),
                              leading: Container(
                                padding: const EdgeInsets.all(12),
                                decoration: BoxDecoration(
                                  color: Colors.green.withOpacity(0.1),
                                  shape: BoxShape.circle,
                                ),
                                child: const Icon(Icons.check_circle_rounded, color: Colors.green, size: 24),
                              ),
                              title: Text(billNo.isNotEmpty ? 'Receipt #$billNo' : 'Payment Receipt', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16, color: Colors.black87)),
                              subtitle: Padding(
                                padding: const EdgeInsets.only(top: 4.0),
                                child: Text(DateFormat('dd MMMM yyyy').format(date), style: TextStyle(color: Colors.grey[500], fontSize: 13, fontWeight: FontWeight.w500)),
                              ),
                              trailing: Column(
                                mainAxisAlignment: MainAxisAlignment.center,
                                crossAxisAlignment: CrossAxisAlignment.end,
                                children: [
                                  Text('+ ₹${totPaid.toStringAsFixed(0)}', style: const TextStyle(color: Colors.green, fontWeight: FontWeight.w900, fontSize: 16)),
                                  Text('Bal: ₹${displayBalance.toStringAsFixed(0)}', style: TextStyle(color: Colors.orange.shade700, fontWeight: FontWeight.bold, fontSize: 12)),
                                ],
                              ),
                            ),
                            Divider(height: 24, color: Colors.grey[200], thickness: 1),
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

  Widget _buildBalanceCard(String title, double balance, double total, double paid, IconData icon) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        boxShadow: [BoxShadow(color: Colors.black.withOpacity(0.04), blurRadius: 15, offset: const Offset(0, 5))],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: Colors.indigo, size: 24),
          const SizedBox(height: 12),
          Text(title, style: TextStyle(color: Colors.grey[600], fontSize: 12, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text('₹${balance.toStringAsFixed(0)}', style: TextStyle(color: balance > 0 ? Colors.redAccent : Colors.green, fontSize: 22, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Text('Total: ₹${total.toStringAsFixed(0)}', style: TextStyle(color: Colors.grey[500], fontSize: 10)),
        ],
      ),
    );
  }

  Widget _buildFeeMetric(String label, String value) {
    return Column(
      children: [
        Text(label, style: const TextStyle(color: Colors.white60, fontSize: 12, letterSpacing: 0.5)),
        const SizedBox(height: 8),
        Text(value, style: const TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.bold)),
      ],
    );
  }

  Widget _buildFeeBreakdownRow(String label, num amount) {
    if (amount == 0) return const SizedBox.shrink();
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: TextStyle(color: Colors.grey[600], fontSize: 14)),
        Text('₹${amount.toStringAsFixed(0)}', style: const TextStyle(color: Colors.black87, fontWeight: FontWeight.w600, fontSize: 14)),
      ],
    );
  }

  Widget _buildEmptyState(String message) {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.inbox, size: 64, color: Colors.grey.shade300),
          const SizedBox(height: 16),
          Text(message, style: const TextStyle(color: Colors.grey, fontSize: 16)),
        ],
      ),
    );
  }
}
