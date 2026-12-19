// Push notification to the parent when a fee bill is saved.
//
// Sound: fee messages use their own Android channel ("fee_updates") with the
// phone's normal notification sound. They never use the bus-stop channel
// ("parent_bus_alert_v4") or its custom sound, and their text never contains
// the words the app treats as a bus arrival (see BUS_ALERT_WORDS).
//
// Sent once per bill: a marker in `feeBillNotices/{billId}` stops a repeat if
// the trigger runs twice for the same bill.
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { logger } from "firebase-functions";
import { buildFeePaidNotification, FEE_NOTIFICATION_CHANNEL_ID } from "./feeLogic.js";
import { serviceIsOn } from "./license.js";
const STUDENTS = "students";
const PARENTS = "parents";
const NOTICES = "feeBillNotices";
const INVALID_TOKEN_CODES = new Set([
    "messaging/registration-token-not-registered",
    "messaging/invalid-registration-token",
]);
async function findStudentByRegNo(regNo) {
    const db = getFirestore();
    for (const field of ["registrationNumber", "admissionNumber"]) {
        const snap = await db.collection(STUDENTS).where(field, "==", regNo).limit(1).get();
        if (!snap.empty)
            return snap.docs[0];
    }
    return undefined;
}
/** The parent's devices: token → the parent document it is stored on. */
async function getParentTokens(parentId) {
    const db = getFirestore();
    const tokens = new Map();
    const collect = (doc) => {
        const list = doc.get("fcmTokens");
        for (const t of Array.isArray(list) ? list : [])
            if (typeof t === "string" && t.trim())
                tokens.set(t.trim(), doc.ref);
        const single = doc.get("fcmToken");
        if (typeof single === "string" && single.trim())
            tokens.set(single.trim(), doc.ref);
    };
    const direct = await db.collection(PARENTS).doc(parentId).get();
    if (direct.exists)
        collect(direct);
    if (tokens.size > 0)
        return tokens;
    // Same fallback lookup as the other parent notifications.
    for (const field of ["id", "parentId", "parentIdNumber", "userId"]) {
        const snap = await db.collection(PARENTS).where(field, "==", parentId).limit(5).get();
        snap.docs.forEach(collect);
        if (tokens.size > 0)
            break;
    }
    return tokens;
}
export const notifyParentOnFeePayment = onDocumentCreated({ document: "feeBills/{billId}", region: "asia-southeast1", maxInstances: 5 }, async (event) => {
    if (!(await serviceIsOn()))
        return; // paused school: no pushes (license.ts)
    const bill = event.data?.data();
    const billId = event.params.billId;
    if (!bill)
        return;
    const db = getFirestore();
    const noticeRef = db.collection(NOTICES).doc(billId);
    try {
        // Claim this bill; a second run for the same bill stops here.
        await noticeRef.create({ status: "sending", createdAt: FieldValue.serverTimestamp() });
    }
    catch {
        logger.info("notifyParentOnFeePayment: already handled", { billId });
        return;
    }
    try {
        const regNo = String(bill.regNo ?? "").trim();
        const student = regNo ? await findStudentByRegNo(regNo) : undefined;
        const parentId = student ? String(student.get("parentId") || student.get("parentID") || "").trim() : "";
        if (!parentId) {
            await noticeRef.update({ status: "skipped", reason: student ? "no parent linked" : "student not found" });
            logger.info("notifyParentOnFeePayment: no parent to notify", { billId, regNo });
            return;
        }
        const tokens = await getParentTokens(parentId);
        if (tokens.size === 0) {
            await noticeRef.update({ status: "skipped", reason: "parent has no app devices", parentId });
            logger.info("notifyParentOnFeePayment: parent has no FCM tokens", { billId, parentId });
            return;
        }
        const studentName = String(student?.get("studentFullName") || student?.get("name") || "").trim();
        const message = buildFeePaidNotification(bill, studentName || "your child");
        const tokenList = [...tokens.keys()];
        const result = await getMessaging().sendEachForMulticast({
            tokens: tokenList,
            notification: { title: message.title, body: message.body },
            data: { ...message.data, billId, title: message.title, body: message.body },
            android: {
                priority: "high",
                notification: {
                    channelId: FEE_NOTIFICATION_CHANNEL_ID,
                    defaultSound: true, // the phone's normal sound, not the bus-stop sound
                    tag: `fee_${billId}`,
                },
            },
            apns: { payload: { aps: { sound: "default" } } },
        });
        // Remove tokens of uninstalled apps from that parent only.
        const stale = new Map();
        result.responses.forEach((r, i) => {
            if (!r.success && r.error && INVALID_TOKEN_CODES.has(r.error.code)) {
                const ref = tokens.get(tokenList[i]);
                stale.set(ref, [...(stale.get(ref) ?? []), tokenList[i]]);
            }
        });
        for (const [ref, list] of stale) {
            await ref.update({ fcmTokens: FieldValue.arrayRemove(...list) }).catch((e) => logger.warn("notifyParentOnFeePayment: couldn't remove stale tokens", { error: String(e) }));
        }
        await noticeRef.update({
            status: result.successCount > 0 ? "sent" : "failed",
            parentId,
            sent: result.successCount,
            failed: result.failureCount,
        });
        logger.info("notifyParentOnFeePayment: done", { billId, parentId, sent: result.successCount, failed: result.failureCount });
    }
    catch (error) {
        await noticeRef.update({ status: "failed", reason: String(error).slice(0, 300) }).catch(() => undefined);
        logger.error("notifyParentOnFeePayment: error", { billId, error: String(error) });
    }
});
