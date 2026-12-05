import 'package:intl/intl.dart';

final NumberFormat _inr = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);

/// "₹22,000", "₹1,25,000" (Indian grouping, no paise).
String formatRupees(num amount) => _inr.format(amount.round());

/// "85%" from a 0–1 fraction, clamped.
String formatPercent(double fraction) => '${(fraction.clamp(0, 1) * 100).round()}%';
