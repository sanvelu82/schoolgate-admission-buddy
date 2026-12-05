/// Decides whether a bus location is current enough to be called live, and how
/// to describe it when it is not.
library;

import 'package:intl/intl.dart';

/// Drivers send a location every few seconds while tracking, even when stopped.
const Duration kLiveWindow = Duration(seconds: 120);

/// How far ahead the driver's phone clock may be. Without a limit, a badly set
/// clock could keep an old location marked live for hours.
const Duration kClockAheadAllowance = Duration(minutes: 5);

bool isLocationLive(DateTime? sentAt, DateTime now) {
  if (sentAt == null) return false;
  final age = now.difference(sentAt);
  return age <= kLiveWindow && age >= -kClockAheadAllowance;
}

/// For example "yesterday, 4:59 PM" or "12 Nov, 8:05 AM".
String describeUpdateTime(DateTime? sentAt, DateTime now) {
  if (sentAt == null) return 'time unknown';
  final time = DateFormat('h:mm a').format(sentAt);
  final days = DateTime.utc(now.year, now.month, now.day)
      .difference(DateTime.utc(sentAt.year, sentAt.month, sentAt.day))
      .inDays;
  if (days <= 0) return 'today, $time';
  if (days == 1) return 'yesterday, $time';
  final date = DateFormat(sentAt.year == now.year ? 'd MMM' : 'd MMM yyyy').format(sentAt);
  return '$date, $time';
}

/// One line for compact places such as the parent home card.
String locationStatusText(DateTime? sentAt, DateTime now) => isLocationLive(sentAt, now)
    ? 'Live bus location'
    : 'Last updated ${describeUpdateTime(sentAt, now)}';
