import {
  collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where,
  type DocumentData, type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import {
  FEEDBACK_COLLECTION, isFeedbackStatus, isFeedbackTopic, type FeedbackStatus, type FeedbackTopic,
} from "../../functions/src/feedbackLogic";

export * from "../../functions/src/feedbackLogic";

export interface ParentFeedback {
  id: string;
  parentId: string;
  parentName: string;
  parentPhone: string;
  studentId: string;
  studentName: string;
  className: string;
  section: string;
  busNumber: string;
  topic: FeedbackTopic;
  message: string;
  status: FeedbackStatus;
  createdAt: Date | null;
  handledBy?: string;
}

function toFeedback(id: string, x: DocumentData): ParentFeedback {
  return {
    id,
    parentId: String(x.parentId ?? ""),
    parentName: String(x.parentName ?? "Parent"),
    parentPhone: String(x.parentPhone ?? ""),
    studentId: String(x.studentId ?? ""),
    studentName: String(x.studentName ?? ""),
    className: String(x.className ?? ""),
    section: String(x.section ?? ""),
    busNumber: String(x.busNumber ?? ""),
    topic: isFeedbackTopic(x.topic) ? x.topic : "other",
    message: String(x.message ?? ""),
    status: isFeedbackStatus(x.status) ? x.status : "new",
    createdAt: x.createdAt?.toDate?.() ?? null,
    handledBy: x.handledBy ? String(x.handledBy) : undefined,
  };
}

/** Most recent parent messages (they are deleted after 30 days anyway). */
export function watchFeedback(next: (items: ParentFeedback[]) => void, onError: (e: unknown) => void): Unsubscribe {
  const q = query(collection(db, FEEDBACK_COLLECTION), orderBy("createdAt", "desc"), limit(300));
  return onSnapshot(q, (snap) => next(snap.docs.map((d) => toFeedback(d.id, d.data()))), onError);
}

/** Messages the office has not opened yet, for the header bell. Equality only: no index. */
export function watchNewFeedback(next: (items: ParentFeedback[]) => void, onError?: (e: unknown) => void): Unsubscribe {
  const q = query(collection(db, FEEDBACK_COLLECTION), where("status", "==", "new"));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => toFeedback(d.id, d.data()));
      items.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
      next(items);
    },
    (e) => onError?.(e),
  );
}

export function setFeedbackStatus(id: string, status: FeedbackStatus, handledBy?: string) {
  return updateDoc(doc(db, FEEDBACK_COLLECTION, id), {
    status,
    statusAt: serverTimestamp(),
    ...(handledBy ? { handledBy } : {}),
  });
}

export function deleteFeedback(id: string) {
  return deleteDoc(doc(db, FEEDBACK_COLLECTION, id));
}
