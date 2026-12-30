// Daily student attendance, from drivers' bus scans and gate staff scans.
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
  /** "HH:mm" of the morning / evening scan (bus or gate), when scanned. */
  morning?: string;
  evening?: string;
  busId?: string;
  /** Gate-specific scan details (when scanned by gate/support staff). */
  gateMorning?: string;
  gateEvening?: string;
  pickedUpBy?: string;
  gateBusNumber?: string;
  gateStopName?: string;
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
  enrolledCounts: Counts;
  busCount: number;
  nonBusCount: number;
  /** Kept equal to `enrolled`: every student is tracked (bus or gate). */
  tracked: number;
  present: Counts;
  gatePresent: Counts;
  gateMorningCount: number;
  gateEveningCount: number;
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
type GateEntry = { m?: string; e?: string; by?: string; onBus?: number; b?: string; bn?: string; stop?: string };

function fromSummaryDoc(day: string, data: Record<string, unknown>): DayAttendance {
  const roster = (data.roster ?? {}) as Record<string, RosterEntry>;
  const present = (data.present ?? {}) as Record<string, PresentEntry>;
  const gate = (data.gate ?? {}) as Record<string, GateEntry>;
  const students: AttendanceStudent[] = Object.entries(roster).map(([id, r]) => {
    const p = present[id];
    const g = gate[id];
    const morning = p?.m ?? g?.m;
    const evening = p?.e ?? g?.e;
    const busId = p?.b ?? g?.b;
    return {
      id,
      name: r[0] ?? "",
      className: r[1] ?? "",
      section: r[2] ?? "",
      gender: (r[3] === "M" || r[3] === "F" ? r[3] : "") as Gender,
      onBus: r[4] === 1,
      ...(morning ? { morning } : {}),
      ...(evening ? { evening } : {}),
      ...(busId ? { busId } : {}),
      ...(g?.m ? { gateMorning: g.m } : {}),
      ...(g?.e ? { gateEvening: g.e } : {}),
      ...(g?.by ? { pickedUpBy: g.by } : {}),
      ...(g?.bn ? { gateBusNumber: g.bn } : {}),
      ...(g?.stop ? { gateStopName: g.stop } : {}),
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
    const transportNo = String(x.transportRequired ?? "").trim().toLowerCase() === "no";
    const onBus = !transportNo && !!(String(x.vanNumber ?? "").trim() || String(x.busNumber ?? "").trim() || String(x.stopId ?? "").trim());
    students.set(d.id, {
      id: d.id,
      name: String(x.studentFullName ?? x.name ?? ""),
      className: String(x.classApplyingFor ?? "").trim(),
      section: String(x.section ?? "").trim(),
      gender: genderCode(x.gender),
      onBus,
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
    const isEvening = String(s.get("tripType")).toLowerCase() === "evening";
    const isGate = String(s.get("source") ?? "").toLowerCase() === "gate";
    if (isEvening) st.evening = time;
    else st.morning = time;
    st.busId = String(s.get("busId") ?? "") || st.busId;
    if (isGate) {
      if (isEvening) {
        st.gateEvening = time;
        const by = String(s.get("pickedUpBy") ?? "").trim();
        if (by) st.pickedUpBy = by;
      } else {
        st.gateMorning = time;
      }
      const bn = String(s.get("busNumber") ?? "").trim();
      const stop = String(s.get("stopName") ?? "").trim();
      if (bn) st.gateBusNumber = bn;
      if (stop) st.gateStopName = stop;
    }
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

/** Today's present / total students count for the dashboard tile (one read). */
export async function fetchTodayHeadline(): Promise<{ present: number; total: number; tracked: number } | null> {
  const snap = await getDoc(doc(db, "dailyAttendance", istToday()));
  if (!snap.exists()) return null;
  const { total } = summarise(fromSummaryDoc(istToday(), snap.data()).students, false);
  return { present: total.present.total, total: total.enrolled, tracked: total.tracked };
}

// ─── Summaries ─────────────────────────────────────────────────────────────

export const isPresent = (s: AttendanceStudent) =>
  !!(s.morning || s.evening || s.gateMorning || s.gateEvening);

export const hasGateScan = (s: AttendanceStudent) =>
  !!(s.gateMorning || s.gateEvening);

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
 * Class-wise (or class-and-section) counts across all enrolled students
 * (both bus and non-bus). A student counts as present when scanned on either
 * trip (bus or gate), and absent otherwise.
 */
export function summarise(students: AttendanceStudent[], bySection: boolean): {
  groups: GroupSummary[];
  total: GroupSummary;
} {
  const make = (key: string, className: string, section: string): GroupSummary => ({
    key, className, section, enrolled: 0, enrolledCounts: emptyCounts(),
    busCount: 0, nonBusCount: 0, tracked: 0,
    present: emptyCounts(), gatePresent: emptyCounts(), gateMorningCount: 0, gateEveningCount: 0,
    absent: emptyCounts(), notTracked: 0, students: [],
  });
  const groups = new Map<string, GroupSummary>();
  const total = make("total", "All classes", "");

  for (const s of students) {
    const className = s.className || "—";
    const section = bySection ? s.section || "—" : "";
    const key = `${className}|${section}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = make(key, className, section)));
    const gatePresent = hasGateScan(s);
    for (const target of [g, total]) {
      target.enrolled++;
      target.tracked++;
      if (s.onBus) target.busCount++;
      else target.nonBusCount++;
      add(target.enrolledCounts, s.gender);
      if (gatePresent) {
        add(target.gatePresent, s.gender);
        if (s.gateMorning) target.gateMorningCount++;
        if (s.gateEvening) target.gateEveningCount++;
      }
      if (isPresent(s)) {
        add(target.present, s.gender);
      } else {
        add(target.absent, s.gender);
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
