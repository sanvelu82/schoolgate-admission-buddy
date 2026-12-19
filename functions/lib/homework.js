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
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { buildHomeworkNotification, HOMEWORK_COLLECTION, HOMEWORK_NOTIFICATION_CHANNEL_ID, homeworkCutoffDay, istIsoString, parsePostHomework, } from "./homeworkLogic.js";
import { pushToTokens, sectionParentTokens } from "./parentPush.js";
import { ANNOUNCEMENT_COLLECTION, ANNOUNCEMENT_KEEP_DAYS } from "./announcementLogic.js";
import { FEEDBACK_COLLECTION, feedbackCutoff } from "./feedbackLogic.js";
import { assertServiceOn } from "./license.js";
import { purgePickupCodes } from "./pickupCodes.js";
const REGION = "asia-southeast1";
async function pushToSection(className, section, subjects, dayKey) {
    const tokens = await sectionParentTokens(className, section);
    if (tokens.size === 0)
        return { sent: 0, failed: 0, devices: 0 };
    const message = buildHomeworkNotification(className, section, subjects);
    return pushToTokens(tokens, {
        ...message,
        channelId: HOMEWORK_NOTIFICATION_CHANNEL_ID,
        // A second post for the same class-section on the same day replaces the earlier notification.
        tag: `hw_${className}_${section}_${dayKey}`,
    });
}
export const postHomework = onCall({ region: REGION, maxInstances: 5 }, async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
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
/**
 * Every night: delete homework dated before the 7-day window (teacher and admin
 * posts alike) and announcements older than ANNOUNCEMENT_KEEP_DAYS. One job for
 * both keeps the project within Cloud Scheduler's 3 free jobs.
 */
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
    // Announcements: older than ANNOUNCEMENT_KEEP_DAYS by createdAt.
    const annCutoff = Timestamp.fromMillis(Date.now() - ANNOUNCEMENT_KEEP_DAYS * 86_400_000);
    let announcementsDeleted = 0;
    for (;;) {
        const snap = await db.collection(ANNOUNCEMENT_COLLECTION).where("createdAt", "<", annCutoff).limit(400).get();
        if (snap.empty)
            break;
        const batch = db.batch();
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        announcementsDeleted += snap.size;
        if (snap.size < 400)
            break;
    }
    // Admin bus alerts (wrong-bus boarding): the app only shows 7 days; keep 14.
    const alertCutoff = Timestamp.fromMillis(Date.now() - 14 * 86_400_000);
    let adminAlertsDeleted = 0;
    for (;;) {
        const snap = await db.collection("adminAlerts").where("timestamp", "<", alertCutoff).limit(400).get();
        if (snap.empty)
            break;
        const batch = db.batch();
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        adminAlertsDeleted += snap.size;
        if (snap.size < 400)
            break;
    }
    // Parent messages ("Share with School"): kept FEEDBACK_KEEP_DAYS.
    const feedbackBefore = Timestamp.fromDate(feedbackCutoff(new Date()));
    let feedbackDeleted = 0;
    for (;;) {
        const snap = await db.collection(FEEDBACK_COLLECTION).where("createdAt", "<", feedbackBefore).limit(400).get();
        if (snap.empty)
            break;
        const batch = db.batch();
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        feedbackDeleted += snap.size;
        if (snap.size < 400)
            break;
    }
    const pickupCodesDeleted = await purgePickupCodes();
    logger.info("purgeOldHomework: done", { cutoff, deleted, announcementsDeleted, adminAlertsDeleted, feedbackDeleted, pickupCodesDeleted });
});
