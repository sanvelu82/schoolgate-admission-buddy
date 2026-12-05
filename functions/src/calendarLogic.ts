// Academic calendar: pure helpers shared by the Cloud Functions and the website
// (no Firebase imports). The parent app mirrors academicYearFor() and the
// event types in lib/models/calendar_event.dart.
//
// Storage: ONE document per academic year, academicCalendar/{"2026-27"}, with
// every event in an `events` map keyed by event id. Loading the whole year is
// one read for the admin page and for each parent, and editing an event
// rewrites only its own map entry.
//
// The academic year runs June → April. May (summer break) already belongs to
// the coming year, so the calendar being planned is the one people see.

export const CALENDAR_COLLECTION = "academicCalendar";
export const CALENDAR_NOTIFICATION_CHANNEL_ID = "calendar_updates";

export const EVENT_TYPES = ["holiday", "exam", "ptm", "event", "other"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_TYPE_INFO: Record<EventType, { label: string; emoji: string }> = {
  holiday: { label: "Holiday", emoji: "🏖️" },
  exam: { label: "Exam", emoji: "📝" },
  ptm: { label: "PTM", emoji: "🤝" },
  event: { label: "Event", emoji: "🎉" },
  other: { label: "Other", emoji: "📌" },
};

export interface CalendarEvent {
  id: string;
  title: string;
  type: EventType;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD, >= start (same day for one-day events)
  time?: string; // "HH:MM", optional
  classes: string[]; // empty = all classes
  description?: string;
  remind: boolean; // push to parents the evening before `start`
  createdAt: number;
  updatedAt: number;
  createdBy?: string;
  notifiedAt?: number;
  notifiedDevices?: number;
}

export const CALENDAR_LIMITS = { maxTitle: 80, maxDescription: 500 } as const;

const pad = (n: number) => String(n).padStart(2, "0");
const IST_OFFSET_MS = 330 * 60 * 1000;

/** Today's date in India as YYYY-MM-DD. */
export function istToday(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "2026-27" for any date from May 2026 to April 2027. */
export function academicYearFor(day: string): string {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  const start = m >= 5 ? y : y - 1;
  return `${start}-${pad((start + 1) % 100)}`;
}

export function isYearKey(key: string): boolean {
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  return !!m && (Number(m[1]) + 1) % 100 === Number(m[2]);
}

export function shiftYear(key: string, by: number): string {
  const start = Number(key.slice(0, 4)) + by;
  return `${start}-${pad((start + 1) % 100)}`;
}

/** The 11 months of a year, June → April, as "YYYY-MM". */
export function yearMonths(key: string): string[] {
  const start = Number(key.slice(0, 4));
  return Array.from({ length: 11 }, (_, i) => {
    const m = 6 + i;
    return m <= 12 ? `${start}-${pad(m)}` : `${start + 1}-${pad(m - 12)}`;
  });
}

/** First and last day the calendar covers: 1 June → 30 April. */
export function yearRange(key: string): [string, string] {
  const start = Number(key.slice(0, 4));
  return [`${start}-06-01`, `${start + 1}-04-30`];
}

export function eventDays(e: Pick<CalendarEvent, "start" | "end">): number {
  return Math.round((Date.parse(`${e.end}T00:00:00Z`) - Date.parse(`${e.start}T00:00:00Z`)) / 86_400_000) + 1;
}

export function occursOn(e: Pick<CalendarEvent, "start" | "end">, day: string): boolean {
  return e.start <= day && day <= e.end;
}

/** Whether a student of `className` should see the event. */
export function isForClass(e: Pick<CalendarEvent, "classes">, className: string): boolean {
  return e.classes.length === 0 || e.classes.includes(className);
}

export function sortEvents<T extends Pick<CalendarEvent, "start" | "end" | "time" | "title">>(list: T[]): T[] {
  return [...list].sort((a, b) =>
    a.start.localeCompare(b.start) || (a.time ?? "").localeCompare(b.time ?? "") || a.title.localeCompare(b.title));
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const clean = (v: unknown) => (v == null ? "" : String(v).trim());

/**
 * Validates an event from the form (or from the stored map) and returns a clean
 * copy, or throws an Error with a message the admin can act on.
 */
export function normalizeEvent(raw: Partial<CalendarEvent> & Record<string, unknown>, yearKey: string): CalendarEvent {
  const title = clean(raw.title);
  if (!title) throw new Error("Give the event a title.");
  if (title.length > CALENDAR_LIMITS.maxTitle) throw new Error("Title is too long.");
  const type = (EVENT_TYPES as readonly string[]).includes(clean(raw.type)) ? (clean(raw.type) as EventType) : "other";
  const start = clean(raw.start);
  const end = clean(raw.end) || start;
  if (!DAY_RE.test(start) || !DAY_RE.test(end)) throw new Error("Choose the date.");
  if (end < start) throw new Error("End date is before the start date.");
  const [first, last] = yearRange(yearKey);
  if (start < first || end > last) throw new Error(`Dates must be between June and April of ${yearKey}.`);
  const time = clean(raw.time);
  if (time && !TIME_RE.test(time)) throw new Error("Time is not valid.");
  const description = clean(raw.description);
  if (description.length > CALENDAR_LIMITS.maxDescription) throw new Error("Description is too long.");
  const classes = [...new Set((Array.isArray(raw.classes) ? raw.classes : []).map(clean).filter(Boolean))];

  const now = Date.now();
  const event: CalendarEvent = {
    id: clean(raw.id),
    title,
    type,
    start,
    end,
    classes,
    remind: !!raw.remind,
    createdAt: typeof raw.createdAt === "number" ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : now,
  };
  if (time) event.time = time;
  if (description) event.description = description;
  if (raw.createdBy) event.createdBy = clean(raw.createdBy).slice(0, 80);
  if (typeof raw.notifiedAt === "number") event.notifiedAt = raw.notifiedAt;
  if (typeof raw.notifiedDevices === "number") event.notifiedDevices = raw.notifiedDevices;
  return event;
}

// ── Text ───────────────────────────────────────────────────────────────────

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Sat, 13 Dec" */
export function shortDate(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** "10:00" → "10:00 AM" */
export function time12(hhmm?: string): string {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}

export function dateRangeLabel(e: Pick<CalendarEvent, "start" | "end">): string {
  if (e.start === e.end) return shortDate(e.start);
  return `${shortDate(e.start)} – ${shortDate(e.end)} (${eventDays(e)} days)`;
}

export function audienceLabel(classes: string[]): string {
  return classes.length === 0 ? "All classes" : `Class ${classes.join(", ")}`;
}

export type CalendarNoticeKind = "new" | "updated" | "reminder";

/**
 * Push text for an event. The app routes it by data.type "calendar", so the
 * words in an admin's title can never trigger the bus-stop sound.
 */
export function buildCalendarNotification(e: CalendarEvent, kind: CalendarNoticeKind) {
  const info = EVENT_TYPE_INFO[e.type];
  const isHoliday = e.type === "holiday";
  let title: string;
  if (kind === "reminder") title = isHoliday ? `${info.emoji} Tomorrow is a holiday: ${e.title}` : `${info.emoji} Tomorrow: ${e.title}`;
  else if (kind === "updated") title = `${info.emoji} Updated: ${e.title}`;
  else title = isHoliday ? `${info.emoji} Holiday: ${e.title}` : `${info.emoji} ${e.title}`;

  const when = [dateRangeLabel(e), time12(e.time)].filter(Boolean).join(" · ");
  const lines = [
    e.classes.length ? `${when} · ${audienceLabel(e.classes)}` : when,
    e.description || (isHoliday ? "School will be closed." : ""),
  ].filter(Boolean);

  return {
    title,
    body: lines.join("\n"),
    data: { type: "calendar", eventId: e.id, eventType: e.type, start: e.start, kind },
  };
}
