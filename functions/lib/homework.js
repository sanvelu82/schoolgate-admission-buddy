// Homework from the admin website: save it and push it to the parents of that
// class-section, and delete homework older than HOMEWORK_KEEP_DAYS every night.
//
// Cost notes:
//  - One callable run per post. Recipients come from an equality query on the
//    students of that class-section plus one batched read of their parents, so
//    a post costs roughly (students + parents of those sections) reads; no
//    collection scans, no per-student triggers.
//  - One push per section listing all subjects (not one per subject).
//  - The purge reads only the documents it deletes.
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { buildHomeworkNotification, HOMEWORK_COLLECTION, HOMEWORK_NOTIFICATION_CHANNEL_ID, homeworkCutoffDay, istIsoString, parsePostHomework, } from "./homeworkLogic.js";
const REGION = "asia-southeast1";
const STUDENTS = "students";
const PARENTS = "parents";
const MULTICAST_LIMIT = 500;
const INVALID_TOKEN_CODES = new Set([
    "messaging/registration-token-not-registered",
    "messaging/invalid-registration-token",
]);
const str = (v) => (v == null ? "" : String(v).trim());
function tokensOf(doc, into) {
    const list = doc.get("fcmTokens");
    for (const t of Array.isArray(list) ? list : [])
        if (typeof t === "string" && t.trim())
            into.set(t.trim(), doc.ref);
    const single = doc.get("fcmToken");
    if (typeof single === "string" && single.trim())
        into.set(single.trim(), doc.ref);
}
/** App devices of the parents of one class-section: token → parent document. */
async function sectionParentTokens(className, section) {
    const db = getFirestore();
    const students = await db.collection(STUDENTS)
        .where("classApplyingFor", "==", className)
        .where("section", "==", section)
        .get();
    const parentIds = new Set();
    students.docs.forEach((s) => {
        const id = str(s.get("parentId") || s.get("parentID"));
        if (id)
            parentIds.add(id);
    });
    const tokens = new Map();
    if (parentIds.size === 0)
        return tokens;
    const ids = [...parentIds];
    const parents = await db.getAll(...ids.map((id) => db.collection(PARENTS).doc(id)));
    const missing = [];
    parents.forEach((p, i) => (p.exists ? tokensOf(p, tokens) : missing.push(ids[i])));
    // Parent docs not keyed by their id (older records): same fallback as the fee push.
    for (const id of missing) {
        const snap = await db.collection(PARENTS).where("parentId", "==", id).limit(2).get();
        snap.docs.forEach((d) => tokensOf(d, tokens));
    }
    return tokens;
}
async function pushToSection(className, section, subjects, dayKey) {
    const tokens = await sectionParentTokens(className, section);
    if (tokens.size === 0)
        return { sent: 0, failed: 0, devices: 0 };
    const message = buildHomeworkNotification(className, section, subjects);
    const tokenList = [...tokens.keys()];
    const stale = new Map();
    let sent = 0;
    let failed = 0;
    for (let i = 0; i < tokenList.length; i += MULTICAST_LIMIT) {
        const chunk = tokenList.slice(i, i + MULTICAST_LIMIT);
        const result = await getMessaging().sendEachForMulticast({
            tokens: chunk,
            notification: { title: message.title, body: message.body },
            data: { ...message.data, title: message.title, body: message.body },
            android: {
                priority: "high",
                notification: {
                    channelId: HOMEWORK_NOTIFICATION_CHANNEL_ID,
                    defaultSound: true,
                    // A second post for the same class-section on the same day replaces
                    // the earlier notification instead of stacking another one.
                    tag: `hw_${className}_${section}_${dayKey}`,
                },
            },
            apns: { payload: { aps: { sound: "default" } } },
        });
        sent += result.successCount;
        failed += result.failureCount;
        result.responses.forEach((r, j) => {
            if (!r.success && r.error && INVALID_TOKEN_CODES.has(r.error.code)) {
                const ref = tokens.get(chunk[j]);
                stale.set(ref, [...(stale.get(ref) ?? []), chunk[j]]);
            }
        });
    }
    for (const [ref, list] of stale) {
        await ref.update({ fcmTokens: FieldValue.arrayRemove(...list) }).catch((e) => logger.warn("postHomework: couldn't remove stale tokens", { error: String(e) }));
    }
    return { sent, failed, devices: tokenList.length };
}
export const postHomework = onCall({ region: REGION, maxInstances: 5 }, async (request) => {
    let input;
    try {
        input = parsePostHomework(request.data);
    }
    catch (e) {
        throw new HttpsError("invalid-argument", e.message);
    }
    const db = getFirestore();
    const now = new Date();
    const date = istIsoString(now);
    const dayKey = date.slice(0, 10);
    const batchId = db.collection(HOMEWORK_COLLECTION).doc().id;
    // Same document shape the teacher app writes and the parent app reads.
    const batch = db.batch();
    for (const section of input.sections) {
        for (const item of input.items) {
            batch.set(db.collection(HOMEWORK_COLLECTION).doc(), {
                className: input.className,
                section,
                subject: item.subject,
                description: item.description,
                date,
                createdAt: Timestamp.fromDate(now),
                type: "homework",
                source: "admin",
                postedBy: input.postedBy,
                batchId,
            });
        }
    }
    await batch.commit();
    const subjects = input.items.map((i) => i.subject);
    const results = await Promise.all(input.sections.map(async (section) => {
        try {
            return { section, ...(await pushToSection(input.className, section, subjects, dayKey)) };
        }
        catch (e) {
            logger.error("postHomework: push failed", { className: input.className, section, error: String(e) });
            return { section, sent: 0, failed: 0, devices: 0, error: true };
        }
    }));
    const sent = results.reduce((n, r) => n + r.sent, 0);
    logger.info("postHomework: done", { className: input.className, batchId, results });
    return {
        batchId,
        saved: input.sections.length * input.items.length,
        notifiedDevices: sent,
        sections: results,
    };
});
/** Every night: delete homework dated before the 7-day window (teacher and admin posts alike). */
export const purgeOldHomework = onSchedule({ schedule: "0 1 * * *", timeZone: "Asia/Kolkata", region: REGION }, async () => {
    const db = getFirestore();
    const cutoff = homeworkCutoffDay(new Date());
    let deleted = 0;
    // `date` is an ISO string; "2026-11-28T…" < "2026-11-29" picks exactly the older days.
    for (;;) {
        const snap = await db.collection(HOMEWORK_COLLECTION).where("date", "<", cutoff).limit(400).get();
        if (snap.empty)
            break;
        const batch = db.batch();
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        deleted += snap.size;
        if (snap.size < 400)
            break;
    }
    logger.info("purgeOldHomework: done", { cutoff, deleted });
});
