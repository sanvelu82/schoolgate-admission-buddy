// sendAnnouncement: the website's Announcements tab calls this to message
// parents (whole school, classes/sections, students, bus, stop or route) or
// staff (teachers, principal…).
//
// Cost: one callable run per announcement. Recipients come from equality /
// `in` queries on just the students involved (or one read of `parents` for the
// whole school, or `staff` for staff), then one batched read of those parents.
// The resolved ids are stored on the announcement so each app reads its inbox
// with simple equality queries. Old announcements are removed by the nightly
// purge (see homework.ts → purgeOldHomework).

import { FieldPath, getFirestore, Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import {
  ANNOUNCEMENT_COLLECTION,
  ANNOUNCEMENT_NOTIFICATION_CHANNEL_ID,
  audienceLabel,
  buildAnnouncementNotification,
  parseAnnouncement,
  type Audience,
} from "./announcementLogic.js";
import { istIsoString } from "./homeworkLogic.js";
import { allParentTokens, parentIdsOf, pushToTokens, staffTokens, tokensForParentIds, type TokenMap } from "./parentPush.js";
import { assertServiceOn } from "./license.js";
import { requireOffice } from "./officeAuth.js";

const REGION = "asia-southeast1";
const STUDENTS = "students";
const IN_LIMIT = 30;

const chunks = <T,>(arr: T[], n = IN_LIMIT) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

async function studentsWhereIn(field: string | FieldPath, values: string[]): Promise<DocumentSnapshot[]> {
  const db = getFirestore();
  const out: DocumentSnapshot[] = [];
  for (const part of chunks(values)) {
    const snap = await db.collection(STUDENTS).where(field, "in", part).get();
    out.push(...snap.docs);
  }
  return out;
}

/** The students an audience covers (parent audiences only). */
async function audienceStudents(a: Exclude<Audience, { kind: "school" } | { kind: "staff" }>): Promise<DocumentSnapshot[]> {
  const db = getFirestore();
  switch (a.kind) {
    case "classes": {
      const docs = await studentsWhereIn("classApplyingFor", a.classes);
      if (!a.sections?.length) return docs;
      const wanted = new Set(a.sections.map((s) => s.trim().toLowerCase()));
      return docs.filter((d) => wanted.has(String(d.get("section") ?? "").trim().toLowerCase()));
    }
    case "students": {
      const out: DocumentSnapshot[] = [];
      for (const part of chunks(a.studentIds, 100)) {
        const snaps = await db.getAll(...part.map((id) => db.collection(STUDENTS).doc(id)));
        out.push(...snaps.filter((s) => s.exists));
      }
      return out;
    }
    case "bus":
      return studentsWhereIn("vanNumber", a.buses);
    case "stop":
      return studentsWhereIn("stopId", a.stopIds);
    case "route": {
      const routes = await db.getAll(...a.routeIds.map((id) => db.collection("routes").doc(id)));
      const stopIds = new Set<string>();
      routes.forEach((r) => (r.get("stopIds") ?? []).forEach((id: unknown) => id && stopIds.add(String(id))));
      return stopIds.size ? studentsWhereIn("stopId", [...stopIds]) : [];
    }
  }
}

export const sendAnnouncement = onCall({ region: REGION, maxInstances: 3, timeoutSeconds: 120 }, async (request) => {
  await assertServiceOn(); // paused school: refuse (license.ts)
  requireOffice(request);
  let input;
  try {
    input = parseAnnouncement(request.data);
  } catch (e) {
    throw new HttpsError("invalid-argument", (e as Error).message);
  }

  const { audience } = input;
  let tokens: TokenMap = new Map();
  let parentIds: string[] = [];
  let staffIds: string[] = [];
  let studentCount = 0;

  if (audience.kind === "school") {
    tokens = await allParentTokens();
  } else if (audience.kind === "staff") {
    const res = await staffTokens(audience.roles);
    tokens = res.tokens;
    staffIds = res.ids;
  } else {
    const students = await audienceStudents(audience);
    studentCount = students.length;
    const ids = parentIdsOf(students);
    parentIds = [...ids];
    tokens = await tokensForParentIds(ids);
  }

  if (audience.kind !== "school" && audience.kind !== "staff" && parentIds.length === 0) {
    throw new HttpsError("failed-precondition", "No students with a linked parent match this audience.");
  }
  if (audience.kind === "staff" && staffIds.length === 0) {
    throw new HttpsError("failed-precondition", "No staff match this audience.");
  }

  const db = getFirestore();
  const ref = db.collection(ANNOUNCEMENT_COLLECTION).doc();
  const now = new Date();
  await ref.set({
    title: input.title,
    message: input.message,
    category: input.category,
    audience,
    audienceLabel: audienceLabel(audience),
    toAllParents: audience.kind === "school",
    parentIds,
    staffIds,
    studentCount,
    sentBy: input.sentBy,
    createdAt: Timestamp.fromDate(now),
    date: istIsoString(now),
    status: "sending",
  });

  let sent = 0;
  try {
    if (tokens.size) {
      const result = await pushToTokens(tokens, {
        ...buildAnnouncementNotification(input, ref.id),
        channelId: ANNOUNCEMENT_NOTIFICATION_CHANNEL_ID,
        tag: `ann_${ref.id}`,
      });
      sent = result.sent;
    }
    await ref.update({ status: "sent", notifiedDevices: sent });
  } catch (e) {
    logger.error("sendAnnouncement: push failed", { id: ref.id, error: String(e) });
    await ref.update({ status: "push_failed", notifiedDevices: sent }).catch(() => undefined);
  }

  logger.info("sendAnnouncement: done", {
    id: ref.id, kind: audience.kind, parents: parentIds.length, staff: staffIds.length, devices: tokens.size, sent,
  });
  return {
    id: ref.id,
    notifiedDevices: sent,
    devices: tokens.size,
    parents: audience.kind === "school" ? null : parentIds.length,
    staff: staffIds.length,
    students: studentCount,
  };
});
