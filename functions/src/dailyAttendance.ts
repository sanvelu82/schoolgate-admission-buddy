// Daily attendance summary, built from the drivers' bus scans.
//
// Raw scans (attendanceScans) expire after 24 hours, so every scan also adds
// its student to one small document per day:
//
//   dailyAttendance/{YYYY-MM-DD}  (date in India time)
//     roster:  { [studentDocId]: [name, class, section, gender, onBus] }
//     present: { [studentDocId]: { m?: "08:12", e?: "16:05", b?: busId } }
//
// The admin page reads that one document per day, however many students or
// scans there are. The roster is a copy of the student list taken at the
// day's first scan (one read of the students collection per school day), so
// a past day still shows the classes and totals of that day. Days without
// any scan (holidays) get no document at all.
import { getFirestore, FieldValue, Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import { logger } from "firebase-functions";

export const DAILY_ATTENDANCE_COLLECTION = "dailyAttendance";
const STUDENTS_COLLECTION = "students";
const IST = "Asia/Kolkata";

/** [name, class, section, gender "M" | "F" | "", onBus 1 | 0] */
type RosterEntry = [string, string, string, string, number];

function str(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function genderCode(value: unknown): string {
  const g = str(value).toLowerCase();
  if (g.startsWith("f") || g === "girl") return "F";
  if (g.startsWith("m") || g === "boy") return "M";
  return "";
}

function rosterEntry(doc: DocumentSnapshot): RosterEntry {
  return [
    str(doc.get("studentFullName") ?? doc.get("name")),
    str(doc.get("classApplyingFor")),
    str(doc.get("section")),
    genderCode(doc.get("gender")),
    str(doc.get("vanNumber")) ? 1 : 0,
  ];
}

/** "YYYY-MM-DD" and "HH:mm" of a moment, in India time. */
export function istDayAndTime(at: Date): { day: string; time: string } {
  const day = at.toLocaleDateString("en-CA", { timeZone: IST });
  const time = at.toLocaleTimeString("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", hour12: false });
  return { day, time };
}

/**
 * When the student was really scanned. A scan saved offline reaches Firestore
 * later, so its own clock time (clientScannedAt) wins when it is believable.
 */
export function scanMoment(scan: Record<string, unknown>, now = new Date()): Date {
  const client = scan.clientScannedAt;
  if (client instanceof Timestamp) {
    const at = client.toDate();
    const ageMs = now.getTime() - at.getTime();
    if (ageMs > -5 * 60 * 1000 && ageMs < 3 * 24 * 60 * 60 * 1000) return at;
  }
  const server = scan.scannedAt;
  if (server instanceof Timestamp) return server.toDate();
  return now;
}

async function buildRoster(): Promise<Record<string, RosterEntry>> {
  const snap = await getFirestore().collection(STUDENTS_COLLECTION).get();
  const roster: Record<string, RosterEntry> = {};
  snap.docs.forEach((d) => { roster[d.id] = rosterEntry(d); });
  return roster;
}

/**
 * Marks the scanned student present for the scan's day. Safe to run twice for
 * the same scan (the trigger may fire more than once): it only sets fields.
 */
export async function recordDailyAttendance(
  studentDoc: DocumentSnapshot,
  scan: Record<string, unknown>,
): Promise<void> {
  const firestore = getFirestore();
  const { day, time } = istDayAndTime(scanMoment(scan));
  const ref = firestore.collection(DAILY_ATTENDANCE_COLLECTION).doc(day);
  const trip = str(scan.tripType).toLowerCase() === "evening" ? "e" : "m";
  const busId = str(scan.busId);

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const existing = await ref.get();
      const needsRoster = !existing.exists || !existing.get("rosterAt");

      const payload: Record<string, unknown> = {
        date: day,
        updatedAt: FieldValue.serverTimestamp(),
        // Keep this student's roster line current (also covers a student
        // admitted after the day's roster was taken).
        roster: { [studentDoc.id]: rosterEntry(studentDoc) },
        present: { [studentDoc.id]: { [trip]: time, ...(busId ? { b: busId } : {}) } },
      };
      if (needsRoster) {
        const roster = await buildRoster();
        roster[studentDoc.id] = rosterEntry(studentDoc);
        payload.roster = roster;
        payload.rosterAt = FieldValue.serverTimestamp();
      }

      // merge: true deep-merges maps, so concurrent scans of different
      // students never overwrite each other.
      await ref.set(payload, { merge: true });
      return;
    } catch (error) {
      if (attempt === 3) {
        logger.error("recordDailyAttendance: failed", { day, studentId: studentDoc.id, error: String(error) });
        return;
      }
      await new Promise((r) => setTimeout(r, 300 * attempt));
    }
  }
}
