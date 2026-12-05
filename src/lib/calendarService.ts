import {
  collection, deleteField, doc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Unsubscribe,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { cloudFunctions, db } from "./firebase";
import {
  CALENDAR_COLLECTION, normalizeEvent, sortEvents, type CalendarEvent, type CalendarNoticeKind,
} from "../../functions/src/calendarLogic";

export * from "../../functions/src/calendarLogic";

const yearRef = (year: string) => doc(db, CALENDAR_COLLECTION, year);

/**
 * Live events of one academic year, sorted. The whole year is one document,
 * so this costs one read when opened and one per change.
 */
export function watchCalendar(
  year: string,
  next: (events: CalendarEvent[]) => void,
  onError: (e: unknown) => void,
): Unsubscribe {
  return onSnapshot(yearRef(year), (snap) => {
    const map = (snap.get("events") ?? {}) as Record<string, Record<string, unknown>>;
    const events: CalendarEvent[] = [];
    for (const [id, raw] of Object.entries(map)) {
      try {
        events.push(normalizeEvent({ ...raw, id }, year));
      } catch (e) {
        console.warn("[Calendar] skipped invalid event", id, e);
      }
    }
    next(sortEvents(events));
  }, onError);
}

/** A new id made on the device (no write). */
export const newEventId = () => doc(collection(db, CALENDAR_COLLECTION)).id;

/** Saves (adds or replaces) one event; only its own entry in the year document changes. */
export async function saveEvent(year: string, event: CalendarEvent) {
  const { id, ...data } = event;
  try {
    await updateDoc(yearRef(year), { [`events.${id}`]: data, updatedAt: serverTimestamp() });
  } catch (e) {
    if ((e as { code?: string }).code !== "not-found") throw e;
    // First event of the year: create the document.
    await setDoc(yearRef(year), { year, events: { [id]: data }, updatedAt: serverTimestamp() }, { merge: true });
  }
}

export async function deleteEvent(year: string, id: string) {
  await updateDoc(yearRef(year), { [`events.${id}`]: deleteField(), updatedAt: serverTimestamp() });
}

export async function notifyEvent(year: string, eventId: string, kind: Exclude<CalendarNoticeKind, "reminder">) {
  const call = httpsCallable<{ year: string; eventId: string; kind: string }, { notifiedDevices: number; devices: number }>(
    cloudFunctions, "notifyCalendarEvent",
  );
  return (await call({ year, eventId, kind })).data;
}
