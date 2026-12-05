// Daily student attendance, from the drivers' bus scans.
//
// Cost: one Firestore read per day viewed. A Cloud Function (see
// functions/src/dailyAttendance.ts) keeps one document per day holding the
// day's roster and who was scanned, so this page never reads the students or
// scans collections, except for a day scanned before that function was
// deployed: then the raw scans (kept 24 hours) are read once and summarised
// here.
import {
  collection, doc, getDoc, getDocs, onSnapshot, query, Timestamp, where, type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import { CLASS_OPTIONS } from "./admissionTypes";
import { sharedStudentsQuery } from "./firestoreService";

const IST = "Asia/Kolkata";

export type Gender = "M" | "F" | "";

export interface AttendanceStudent {
  id: string;
  name: string;
  className: string;
  section: string;
  gender: Gender;
  onBus: boolean;
  /** "HH:mm" of the morning / evening scan, when scanned. */
  morning?: string;
  evening?: string;
  busId?: string;
}

export interface DayAttendance {
  date: string;
  students: AttendanceStudent[];
  /** Built from the raw scans instead of the daily summary document. */
  fromRawScans: boolean;
}

export interface Counts {
  boys: number;
  girls: number;
  other: number;
  total: number;
}

export interface GroupSummary {
  key: string;
  className: string;
  /** Empty for a whole-class row. */
  section: string;
  enrolled: number;
  /** Students who use the bus, i.e. the ones a scan can mark. */
  tracked: number;
  present: Counts;
  absent: Counts;
  notTracked: number;
  students: AttendanceStudent[];
}

// ─── Dates (India time) ────────────────────────────────────────────────────

export function istToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: IST });
}

export function shiftDay(day: string, by: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

function istDayBounds(day: string): [Date, Date] {
  const start = new Date(`${day}T00:00:00+05:30`);
  return [start, new Date(start.getTime() + 24 * 60 * 60 * 1000)];
}

function istTime(at: Date): string {
  return at.toLocaleTimeString("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hour12: false });
}

// ─── Reading ───────────────────────────────────────────────────────────────

type RosterEntry = [string, string, string, string, number];
type PresentEntry = { m?: string; e?: string; b?: string };

function fromSummaryDoc(day: string, data: Record<string, unknown>): DayAttendance {
  const roster = (data.roster ?? {}) as Record<string, RosterEntry>;
  const present = (data.present ?? {}) as Record<string, PresentEntry>;
  const students: AttendanceStudent[] = Object.entries(roster).map(([id, r]) => {
    const p = present[id];
    return {
      id,
      name: r[0] ?? "",
      className: r[1] ?? "",
      section: r[2] ?? "",
      gender: (r[3] === "M" || r[3] === "F" ? r[3] : "") as Gender,
      onBus: r[4] === 1,
      ...(p ? { morning: p.m, evening: p.e, busId: p.b } : {}),
    };
  });
  return { date: day, students, fromRawScans: false };
}

function genderCode(value: unknown): Gender {
  const g = String(value ?? "").trim().toLowerCase();
  if (g.startsWith("f")) return "F";
  if (g.startsWith("m")) return "M";
  return "";
}

/** Fallback for a day scanned before the summary function was deployed. */
async function fromRawScans(day: string): Promise<DayAttendance | null> {
  const [start, end] = istDayBounds(day);
  const scans = await getDocs(query(
    collection(db, "attendanceScans"),
    where("scannedAt", ">=", Timestamp.fromDate(start)),
    where("scannedAt", "<", Timestamp.fromDate(end)),
  ));
  if (scans.empty) return null;

  const studentsSnap = await sharedStudentsQuery.getOnce();
  const byKey = new Map<string, string>();
  const students = new Map<string, AttendanceStudent>();
  studentsSnap.docs.forEach((d) => {
    const x = d.data();
    students.set(d.id, {
      id: d.id,
      name: String(x.studentFullName ?? x.name ?? ""),
      className: String(x.classApplyingFor ?? "").trim(),
      section: String(x.section ?? "").trim(),
      gender: genderCode(x.gender),
      onBus: !!String(x.vanNumber ?? "").trim(),
    });
    for (const k of [x.admissionNumber, x.registrationNumber]) {
      if (k != null && String(k).trim()) byKey.set(String(k).trim(), d.id);
    }
  });

  scans.docs.forEach((s) => {
    const raw = String(s.get("studentId") ?? "").trim();
    const id = students.has(raw) ? raw : byKey.get(raw);
    const st = id ? students.get(id) : undefined;
    const at = (s.get("scannedAt") as Timestamp | undefined)?.toDate();
    if (!st || !at) return;
    const time = istTime(at);
    if (String(s.get("tripType")).toLowerCase() === "evening") st.evening = time;
    else st.morning = time;
    st.busId = String(s.get("busId") ?? "") || st.busId;
  });

  return { date: day, students: [...students.values()], fromRawScans: true };
}

const pastDays = new Map<string, DayAttendance | null>();

/**
 * Watches one day. Today is live (each new scan costs one read while the page
 * is open); a past day is read once and then kept for the session.
 */
export function watchDayAttendance(
  day: string,
  next: (data: DayAttendance | null) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  const ref = doc(db, "dailyAttendance", day);
  const recent = day >= shiftDay(istToday(), -1); // raw scans still exist
  let stopped = false;
  let rawTried = false;

  const handleMissing = async () => {
    if (!recent || rawTried) return next(null);
    rawTried = true;
    try {
      const raw = await fromRawScans(day);
      if (!stopped) next(raw);
    } catch (e) {
      if (!stopped) onError(e);
    }
  };

  if (day === istToday()) {
    return onSnapshot(ref, (snap) => {
      if (snap.exists()) next(fromSummaryDoc(day, snap.data()));
      else void handleMissing();
    }, onError);
  }

  if (pastDays.has(day)) {
    next(pastDays.get(day)!);
  } else {
    getDoc(ref)
      .then(async (snap) => {
        if (stopped) return;
        if (snap.exists()) {
          const data = fromSummaryDoc(day, snap.data());
          pastDays.set(day, data);
          next(data);
          return;
        }
        await handleMissing();
      })
      .catch((e) => { if (!stopped) onError(e); });
  }
  return () => { stopped = true; };
}

/** Today's present / tracked count for the dashboard tile (one read). */
export async function fetchTodayHeadline(): Promise<{ present: number; tracked: number } | null> {
  const snap = await getDoc(doc(db, "dailyAttendance", istToday()));
  if (!snap.exists()) return null;
  const { total } = summarise(fromSummaryDoc(istToday(), snap.data()).students, false);
  return { present: total.present.total, tracked: total.tracked };
}

// ─── Summaries ─────────────────────────────────────────────────────────────

export const isPresent = (s: AttendanceStudent) => !!(s.morning || s.evening);

function emptyCounts(): Counts {
  return { boys: 0, girls: 0, other: 0, total: 0 };
}

function add(c: Counts, g: Gender) {
  c.total++;
  if (g === "M") c.boys++;
  else if (g === "F") c.girls++;
  else c.other++;
}

function classRank(c: string) {
  const i = CLASS_OPTIONS.indexOf(c);
  return i === -1 ? CLASS_OPTIONS.length : i;
}

/**
 * Class-wise (or class-and-section) counts. A student counts as present when
 * scanned on either trip; absent when they use the bus and were not scanned.
 * Students without bus transport are never scanned, so they are counted apart
 * ("not tracked") rather than as absent. A scanned student counts as present
 * even when the bus is not on their record (a permitted guest).
 */
export function summarise(students: AttendanceStudent[], bySection: boolean): {
  groups: GroupSummary[];
  total: GroupSummary;
} {
  const make = (key: string, className: string, section: string): GroupSummary => ({
    key, className, section, enrolled: 0, tracked: 0,
    present: emptyCounts(), absent: emptyCounts(), notTracked: 0, students: [],
  });
  const groups = new Map<string, GroupSummary>();
  const total = make("total", "All classes", "");

  for (const s of students) {
    const className = s.className || "—";
    const section = bySection ? s.section || "—" : "";
    const key = `${className}|${section}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = make(key, className, section)));
    for (const target of [g, total]) {
      target.enrolled++;
      if (isPresent(s)) {
        target.tracked++;
        add(target.present, s.gender);
      } else if (s.onBus) {
        target.tracked++;
        add(target.absent, s.gender);
      } else {
        target.notTracked++;
      }
    }
    g.students.push(s);
  }

  const sorted = [...groups.values()].sort((a, b) =>
    classRank(a.className) - classRank(b.className) ||
    a.className.localeCompare(b.className) ||
    a.section.localeCompare(b.section));
  for (const g of sorted) g.students.sort((a, b) => a.name.localeCompare(b.name));
  return { groups: sorted, total };
}

export function percent(present: number, tracked: number): number | null {
  return tracked ? Math.round((present / tracked) * 100) : null;
}
