import { collection, deleteDoc, doc, onSnapshot, query, where, type Unsubscribe } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { cloudFunctions, db } from "./firebase";
import { sharedStudentsQuery } from "./firestoreService";
import {
  HOMEWORK_COLLECTION,
  homeworkCutoffDay,
  type PostHomeworkInput,
} from "../../functions/src/homeworkLogic";

export { HOMEWORK_KEEP_DAYS, HOMEWORK_LIMITS } from "../../functions/src/homeworkLogic";

export const HOMEWORK_SUBJECTS = [
  "Tamil", "English", "Mathematics", "Science/EVS", "Social Science", "Computer Science", "Hindi",
];

export interface HomeworkDoc {
  id: string;
  className: string;
  section: string;
  subject: string;
  description: string;
  date: string; // India-time ISO string
  postedBy?: string;
  source?: string;
  batchId?: string;
}

export interface PostHomeworkResult {
  batchId: string;
  saved: number;
  notifiedDevices: number;
  sections: { section: string; sent: number; failed: number; devices: number; error?: boolean }[];
}

export async function postHomework(input: PostHomeworkInput): Promise<PostHomeworkResult> {
  const call = httpsCallable<PostHomeworkInput, PostHomeworkResult>(cloudFunctions, "postHomework");
  return (await call(input)).data;
}

/**
 * Live homework of one class within the 7-day window, newest first.
 * Equality on className only (no composite index needed); the nightly purge
 * keeps that set to about a week, and anything older is filtered out here.
 */
export function watchClassHomework(
  className: string,
  next: (items: HomeworkDoc[]) => void,
  onError: (e: unknown) => void,
): Unsubscribe {
  const q = query(collection(db, HOMEWORK_COLLECTION), where("className", "==", className));
  return onSnapshot(q, (snap) => {
    const cutoff = homeworkCutoffDay(new Date());
    const items = snap.docs
      .map((d) => {
        const x = d.data();
        return {
          id: d.id,
          className: String(x.className ?? ""),
          section: String(x.section ?? ""),
          subject: String(x.subject ?? ""),
          description: String(x.description ?? ""),
          date: typeof x.date === "string" ? x.date : "",
          postedBy: x.postedBy ? String(x.postedBy) : undefined,
          source: x.source ? String(x.source) : undefined,
          batchId: x.batchId ? String(x.batchId) : undefined,
        };
      })
      .filter((h) => h.date >= cutoff)
      .sort((a, b) => b.date.localeCompare(a.date));
    next(items);
  }, onError);
}

export async function deleteHomework(ids: string[]) {
  await Promise.all(ids.map((id) => deleteDoc(doc(db, HOMEWORK_COLLECTION, id))));
}

/** Sections that have students, per class, with student counts (shares the cached students listener). */
export function watchClassSections(next: (byClass: Map<string, Map<string, number>>) => void): Unsubscribe {
  return sharedStudentsQuery.listen((snap) => {
    const byClass = new Map<string, Map<string, number>>();
    snap.docs.forEach((d) => {
      const cls = String(d.get("classApplyingFor") ?? "").trim();
      const sec = String(d.get("section") ?? "").trim();
      if (!cls || !sec) return;
      const m = byClass.get(cls) ?? new Map<string, number>();
      m.set(sec, (m.get(sec) ?? 0) + 1);
      byClass.set(cls, m);
    });
    next(byClass);
  });
}
