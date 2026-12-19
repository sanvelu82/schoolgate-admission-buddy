// Academic calendar pushes.
//
// The website writes events straight into academicCalendar/{year} (no function
// runs for a plain save). Parents are only messaged when the admin asks:
//  - notifyCalendarEvent: "Notify parents" on save → one push to the event's
//    audience (all parents, or parents of the chosen classes);
//  - calendarReminders: every evening, events starting tomorrow that have
//    "Remind the day before" on → one push each. Costs one document read a day.

import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import {
  academicYearFor,
  addDays,
  buildCalendarNotification,
  CALENDAR_COLLECTION,
  CALENDAR_NOTIFICATION_CHANNEL_ID,
  isYearKey,
  istToday,
  normalizeEvent,
  type CalendarEvent,
  type CalendarNoticeKind,
} from "./calendarLogic.js";
import { allParentTokens, classesParentTokens, pushToTokens } from "./parentPush.js";
import { assertServiceOn, serviceIsOn } from "./license.js";
import { requireOffice } from "./officeAuth.js";

const REGION = "asia-southeast1";

async function sendEventPush(event: CalendarEvent, kind: CalendarNoticeKind) {
  const tokens = event.classes.length ? await classesParentTokens(event.classes) : await allParentTokens();
  if (tokens.size === 0) return { sent: 0, failed: 0, devices: 0 };
  return pushToTokens(tokens, {
    ...buildCalendarNotification(event, kind),
    channelId: CALENDAR_NOTIFICATION_CHANNEL_ID,
    // Re-sending the same event replaces its earlier notification.
    tag: `cal_${event.id}`,
  });
}

/** Push one saved event to its audience. Reads the event from the calendar, never from the caller. */
export const notifyCalendarEvent = onCall({ region: REGION, maxInstances: 3 }, async (request) => {
  await assertServiceOn(); // paused school: refuse (license.ts)
  requireOffice(request);
  const data = (request.data ?? {}) as Record<string, unknown>;
  const year = String(data.year ?? "");
  const eventId = String(data.eventId ?? "");
  const kind: CalendarNoticeKind = data.kind === "updated" ? "updated" : "new";
  if (!isYearKey(year) || !/^[A-Za-z0-9_-]{1,40}$/.test(eventId)) {
    throw new HttpsError("invalid-argument", "Unknown event.");
  }

  const ref = getFirestore().collection(CALENDAR_COLLECTION).doc(year);
  const raw = (await ref.get()).get(`events.${eventId}`);
  if (!raw) throw new HttpsError("not-found", "This event no longer exists.");

  let event: CalendarEvent;
  try {
    event = normalizeEvent({ ...raw, id: eventId }, year);
  } catch (e) {
    throw new HttpsError("failed-precondition", (e as Error).message);
  }

  const result = await sendEventPush(event, kind);
  await ref.update({
    [`events.${eventId}.notifiedAt`]: Date.now(),
    [`events.${eventId}.notifiedDevices`]: result.sent,
  }).catch((e) => logger.warn("notifyCalendarEvent: couldn't record send", { error: String(e) }));

  logger.info("notifyCalendarEvent: done", { year, eventId, kind, ...result });
  return { notifiedDevices: result.sent, devices: result.devices };
});

/** Every evening at 6 PM India time: remind parents of events that start tomorrow. */
export const calendarReminders = onSchedule(
  { schedule: "0 18 * * *", timeZone: "Asia/Kolkata", region: REGION },
  async () => {
    if (!(await serviceIsOn())) return; // paused school: no pushes (license.ts)
    const tomorrow = addDays(istToday(), 1);
    const year = academicYearFor(tomorrow);
    const snap = await getFirestore().collection(CALENDAR_COLLECTION).doc(year).get();
    const events = (snap.get("events") ?? {}) as Record<string, Record<string, unknown>>;

    const due: CalendarEvent[] = [];
    for (const [id, raw] of Object.entries(events)) {
      if (raw?.start !== tomorrow || !raw?.remind) continue;
      try {
        due.push(normalizeEvent({ ...raw, id }, year));
      } catch (e) {
        logger.warn("calendarReminders: skipped invalid event", { id, error: String(e) });
      }
    }

    for (const event of due) {
      try {
        const result = await sendEventPush(event, "reminder");
        logger.info("calendarReminders: sent", { id: event.id, title: event.title, ...result });
      } catch (e) {
        logger.error("calendarReminders: push failed", { id: event.id, error: String(e) });
      }
    }
    logger.info("calendarReminders: done", { tomorrow, year, due: due.length });
  },
);
