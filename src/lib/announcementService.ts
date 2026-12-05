import {
  collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, type DocumentData, type Unsubscribe,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { cloudFunctions, db } from "./firebase";
import {
  ANNOUNCEMENT_COLLECTION, busKey, type Audience, type AnnouncementCategory, type StaffRoleKey,
} from "../../functions/src/announcementLogic";

export * from "../../functions/src/announcementLogic";

export interface SentAnnouncement {
  id: string;
  title: string;
  message: string;
  category: AnnouncementCategory;
  audience: Audience;
  audienceLabel: string;
  studentCount: number;
  parentCount: number;
  staffCount: number;
  notifiedDevices?: number;
  status?: string;
  sentBy?: string;
  createdAt: Date | null;
}

export interface SendResult {
  id: string;
  notifiedDevices: number;
  devices: number;
  parents: number | null;
  staff: number;
  students: number;
}

export async function sendAnnouncement(input: { title: string; message: string; category: AnnouncementCategory; audience: Audience; sentBy: string }) {
  const call = httpsCallable<typeof input, SendResult>(cloudFunctions, "sendAnnouncement");
  return (await call(input)).data;
}

/** The 50 most recent announcements (kept 30 days), newest first. */
export function watchSentAnnouncements(next: (items: SentAnnouncement[]) => void, onError: (e: unknown) => void): Unsubscribe {
  const q = query(collection(db, ANNOUNCEMENT_COLLECTION), orderBy("createdAt", "desc"), limit(50));
  return onSnapshot(q, (snap) => {
    next(snap.docs.map((d) => {
      const x = d.data() as DocumentData;
      return {
        id: d.id,
        title: String(x.title ?? ""),
        message: String(x.message ?? ""),
        category: (x.category ?? "general") as AnnouncementCategory,
        audience: x.audience as Audience,
        audienceLabel: String(x.audienceLabel ?? ""),
        studentCount: Number(x.studentCount ?? 0),
        parentCount: Array.isArray(x.parentIds) ? x.parentIds.length : 0,
        staffCount: Array.isArray(x.staffIds) ? x.staffIds.length : 0,
        notifiedDevices: typeof x.notifiedDevices === "number" ? x.notifiedDevices : undefined,
        status: x.status ? String(x.status) : undefined,
        sentBy: x.sentBy ? String(x.sentBy) : undefined,
        createdAt: x.createdAt?.toDate?.() ?? null,
      };
    }));
  }, onError);
}

/** Removes it from every app's inbox (a notification already delivered stays on the phone). */
export async function deleteAnnouncement(id: string) {
  await deleteDoc(doc(db, ANNOUNCEMENT_COLLECTION, id));
}

// ── Reach preview (computed in the browser from lists the page already has) ──

export interface StudentLite { id: string; name: string; regNo: string; className: string; section: string; stopId: string; bus: string; parentId: string }
export interface RouteLite { id: string; name: string; busNumber: string; stopIds: string[] }
export interface StaffLite { id: string; role: string }

/** Students an audience covers, using the same rules as the server. */
export function studentsInAudience(a: Audience, students: StudentLite[], routes: RouteLite[]): StudentLite[] {
  switch (a.kind) {
    case "school": return students;
    case "classes": {
      const classes = new Set(a.classes);
      const sections = a.sections?.length ? new Set(a.sections.map((s) => s.toLowerCase())) : null;
      return students.filter((s) => classes.has(s.className) && (!sections || sections.has(s.section.toLowerCase())));
    }
    case "students": {
      const ids = new Set(a.studentIds);
      return students.filter((s) => ids.has(s.id));
    }
    case "bus": {
      const buses = new Set(a.buses.map(busKey));
      return students.filter((s) => s.bus && buses.has(busKey(s.bus)));
    }
    case "stop": {
      const stops = new Set(a.stopIds);
      return students.filter((s) => stops.has(s.stopId));
    }
    case "route": {
      const stops = new Set(routes.filter((r) => a.routeIds.includes(r.id)).flatMap((r) => r.stopIds));
      return students.filter((s) => stops.has(s.stopId));
    }
    case "staff": return [];
  }
}

export function staffInAudience(roles: StaffRoleKey[], staff: StaffLite[]): StaffLite[] {
  return staff.filter((s) => (roles as string[]).includes(s.role));
}
