import * as crypto from 'crypto';
import { initializeApp } from "firebase-admin/app";
import { getDatabase } from "firebase-admin/database";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onValueWritten } from "firebase-functions/v2/database";
import { onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
// Fee bill edit/delete with emailed OTP (see feeBills.ts).
export { requestFeeBillOtp, confirmFeeBillChange } from "./feeBills.js";
export { notifyParentOnFeePayment } from "./feeNotifications.js";
// Fee receipts with a server-made code: office print, QR verify page, app PDF (see feeReceipts.ts).
export { getFeeReceipt, verifyFeeReceipt, getFeeReceiptPdf } from "./feeReceipts.js";
export { postHomework, purgeOldHomework } from "./homework.js";
export { notifyCalendarEvent, calendarReminders } from "./calendar.js";
export { sendAnnouncement } from "./announcements.js";
// Server-side sign-in (app PIN + website office login) and office PIN reset.
export { appLogin, setAppPin, adminFindAppUser, adminResetPin } from "./appAuth.js";
export { adminLogin, verifyAdminPin } from "./adminAuth.js";
export { parentPickupCode, officePickupCode } from "./pickupCodes.js";
import { isSamePositionAsMainCopy, mainCopyKeyFor } from "./busLocationDedupe.js";
import { recordDailyAttendance } from "./dailyAttendance.js";
import { currentSchoolProfile, loadSchoolProfile } from "./schoolProfile.js";
import { formatId, isSchoolStopFor, parentIdPrefix, parseIdSerial } from "./schoolProfileLogic.js";
import { assertServiceOn, serviceIsOn } from "./license.js";
import { requireOffice } from "./officeAuth.js";
import { buildWrongBusPush } from "./wrongBusLogic.js";
import { tokensForParentIds } from "./parentPush.js";
import { joinNames } from "./pickupCodeLogic.js";
initializeApp();
const firestore = getFirestore();
const realtimeDb = getDatabase();
const messaging = getMessaging();
const BUS_COLLECTION = "buses";
const ROUTES_COLLECTION = "routes";
const STOPS_COLLECTION = "busStops";
const PARENTS_COLLECTION = "parents";
const STUDENTS_COLLECTION = "students";
const COUNTERS_COLLECTION = "counters";
const ADMISSION_COUNTER_DOC = "admissionNumber";
const PARENT_COUNTER_DOC = "parentIdNumber";
const RUNTIME_ROOT = "stopArrivalRuntime";
const STOP_ARRIVAL_RADIUS_KM = 0.25; // 250 meters — safe buffer for driving speed to prevent missed stop arrivals without bleeding into adjacent stops
// School location, campus radius (SVV: 400 m, includes Jenni Kottai 315 m away) and
// the school's own stop id come from the School Profile (app_settings/school).
const MIN_PROCESS_INTERVAL_MS = 5000;
const NOTIFICATION_COOLDOWN_MS = 1200000; // 20 minutes per stop — prevents re-alerting while bus lingers at the same stop
const MAX_NOTIFICATIONS_PER_TRIP = 50;
// ── Rate-limiting rules per your requirements ──────────────────────────────────
// Rule 1: A parent device may receive at most 2 notifications per 4-hour window.
const MAX_NOTIFS_PER_PARENT_4H = 2;
const FOUR_HOUR_WINDOW_MS = 4 * 60 * 60 * 1000; // 4 hours in ms
// Rule 2: Each successive bus-arrival notification must be at least 3 minutes
// after the previous one (global bus-level gate, not per-stop).
const GLOBAL_MIN_GAP_BETWEEN_NOTIFS_MS = 3 * 60 * 1000; // 3 minutes in ms
/** <school prefix>P, e.g. SVVP. From the School Profile; handlers load it first. */
const parentPrefix = () => parentIdPrefix(currentSchoolProfile().idPrefix);
const PARENT_ID_DIGITS = 4;
const collectionCache = new Map();
// BUG FIX 4: Reduced from 5 minutes to 90 seconds so parent/stop assignment changes
// take effect quickly and don't cause stale wrong recipients.
const CACHE_TTL_MS = 90 * 1000;
async function getCachedCollection(collectionName) {
    const now = Date.now();
    const cached = collectionCache.get(collectionName);
    if (cached && cached.expiresAt > now) {
        return cached.snap;
    }
    const snap = await firestore.collection(collectionName).get();
    collectionCache.set(collectionName, { expiresAt: now + CACHE_TTL_MS, snap });
    return snap;
}
// "Public" in the names below is from before sign-in existed; only the signed-in office may call them.
export const getAdmissionMetaPublic = onCall({
    region: "asia-southeast1",
}, async (request) => {
    requireOffice(request);
    const payload = (request.data ?? {});
    const batch = String(payload.batch ?? "").trim();
    const completionYear = String(payload.completionYear ?? "").trim();
    const classApplyingFor = String(payload.classApplyingFor ?? "").trim();
    // (A full read of the students collection used to happen here; its result
    // was never used, so it was removed to save reads.)
    const admissionNumber = await peekNextAdmissionNumberServer();
    let registrationNumber = "";
    if (batch && completionYear) {
        const completion = twoDigitYear(completionYear);
        const prefix = `${batch}${completion}`;
        const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(`REG_${prefix}`);
        const counterDoc = await counterRef.get();
        let maxSerial = Number(counterDoc.get("lastIssued") ?? 0);
        if (maxSerial === 0) {
            const q = firestore.collection(STUDENTS_COLLECTION)
                .where("registrationNumber", ">=", prefix)
                .where("registrationNumber", "<", prefix + "\uf8ff")
                .orderBy("registrationNumber", "desc")
                .limit(1);
            const snap = await q.get();
            if (!snap.empty) {
                const regNo = String(snap.docs[0].get("registrationNumber") ?? "").trim();
                if (regNo.startsWith(prefix)) {
                    const serialStr = regNo.slice(prefix.length);
                    if (/^\d+$/.test(serialStr)) {
                        maxSerial = parseInt(serialStr, 10);
                    }
                }
            }
        }
        const availableGaps = counterDoc.get("availableGaps") ?? [];
        if (availableGaps.length > 0) {
            availableGaps.sort((a, b) => a - b);
            registrationNumber = `${prefix}${leftPadSerial(availableGaps[0])}`;
        }
        else {
            registrationNumber = `${prefix}${leftPadSerial(maxSerial + 1)}`;
        }
    }
    return {
        admissionNumber,
        registrationNumber,
    };
});
export const registerStudentPublic = onCall({
    region: "asia-southeast1",
}, async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    requireOffice(request);
    await loadSchoolProfile();
    const payload = (request.data ?? {});
    const student = (payload.student ?? {});
    // (An unused full read of the students collection was removed here.)
    // Always issue a fresh admission number to prevent duplicate assignments/race conditions.
    const admissionNumber = String(await issueNextAdmissionNumberServer());
    const batch = String(student.batch ?? "").trim();
    const completionYear = String(student.completionYear ?? "").trim();
    const classApplyingFor = String(student.classApplyingFor ?? "").trim();
    let registrationNumber = String(student.registrationNumber ?? "").trim();
    if (batch && completionYear) {
        const completion = twoDigitYear(completionYear);
        const prefix = `${batch}${completion}`;
        registrationNumber = await firestore.runTransaction(async (t) => {
            const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(`REG_${prefix}`);
            const counterDoc = await t.get(counterRef);
            let maxSerial = Number(counterDoc.get("lastIssued") ?? 0);
            if (maxSerial === 0) {
                const q = firestore.collection(STUDENTS_COLLECTION)
                    .where("registrationNumber", ">=", prefix)
                    .where("registrationNumber", "<", prefix + "\uf8ff")
                    .orderBy("registrationNumber", "desc")
                    .limit(1);
                const snap = await t.get(q);
                if (!snap.empty) {
                    const regNo = String(snap.docs[0].get("registrationNumber") ?? "").trim();
                    if (regNo.startsWith(prefix)) {
                        const serialStr = regNo.slice(prefix.length);
                        if (/^\d+$/.test(serialStr)) {
                            maxSerial = parseInt(serialStr, 10);
                        }
                    }
                }
            }
            const availableGaps = counterDoc.get("availableGaps") ?? [];
            if (availableGaps.length > 0) {
                availableGaps.sort((a, b) => a - b);
                const nextSerial = availableGaps.shift();
                t.set(counterRef, { availableGaps, updatedAt: new Date() }, { merge: true });
                return `${prefix}${leftPadSerial(nextSerial)}`;
            }
            const nextSerial = maxSerial + 1;
            t.set(counterRef, { lastIssued: nextSerial, updatedAt: new Date() }, { merge: true });
            return `${prefix}${leftPadSerial(nextSerial)}`;
        });
    }
    const fatherMobile = normalizePhoneNumber(String(student.fatherMobile ?? ""));
    const existingParent = fatherMobile ? await lookupParentFromParentsCollectionWithRef(fatherMobile) : null;
    let assignedParentIdNumber = String(student.parentIdNumber ?? "").trim();
    if (!assignedParentIdNumber) {
        assignedParentIdNumber = existingParent?.parentIdNumber ?? (await getNextParentIdNumberServer());
    }
    else {
        await ensureParentCounterAtLeastServer(assignedParentIdNumber);
    }
    const fatherPhoto = readString(student.fatherPhoto) ?? existingParent?.fatherPhotoUrl ?? null;
    const motherPhoto = readString(student.motherPhoto) ?? existingParent?.motherPhotoUrl ?? null;
    const finalPayload = {
        ...student,
        admissionNumber,
        registrationNumber,
        fatherMobile,
        fatherPhoto,
        motherPhoto,
        parentIdNumber: assignedParentIdNumber,
        parentId: fatherMobile || assignedParentIdNumber,
        createdAt: new Date(),
        status: "Active",
    };
    const docId = registrationNumber || admissionNumber;
    const docRef = firestore.collection(STUDENTS_COLLECTION).doc(docId);
    await docRef.set(finalPayload, { merge: true });
    if (fatherMobile) {
        await upsertParentForStudentRegistration({
            phone: fatherMobile,
            fatherPhotoUrl: fatherPhoto,
            motherPhotoUrl: motherPhoto,
            fatherEmail: readString(student.fatherEmail),
            motherEmail: readString(student.motherEmail),
            fatherName: readString(student.fatherName),
            parentIdNumber: assignedParentIdNumber,
            studentDocId: docRef.id,
        });
    }
    return {
        id: docRef.id,
        parentIdNumber: assignedParentIdNumber,
        admissionNumber,
        registrationNumber,
    };
});
export const getParentChildrenPublic = onCall({
    region: "asia-southeast1",
}, async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    requireOffice(request);
    const payload = (request.data ?? {});
    const fatherMobile = normalizePhoneNumber(String(payload.fatherMobile ?? ""));
    const motherMobile = normalizePhoneNumber(String(payload.motherMobile ?? ""));
    const phoneCandidates = new Set();
    if (fatherMobile) {
        for (const c of buildPhoneCandidates(fatherMobile))
            phoneCandidates.add(c);
    }
    if (motherMobile) {
        for (const c of buildPhoneCandidates(motherMobile))
            phoneCandidates.add(c);
    }
    const allCandidates = Array.from(phoneCandidates);
    if (allCandidates.length === 0) {
        return { rows: [] };
    }
    const snapshots = await Promise.all([
        ...allCandidates.map((candidate) => firestore.collection(STUDENTS_COLLECTION).where("fatherMobile", "==", candidate).get()),
        ...allCandidates.map((candidate) => firestore.collection(STUDENTS_COLLECTION).where("motherMobile", "==", candidate).get()),
        ...allCandidates.map((candidate) => firestore.collection(STUDENTS_COLLECTION).where("parentId", "==", candidate).get()),
    ]);
    const unique = new Map();
    for (const snap of snapshots) {
        for (const docSnap of snap.docs) {
            const row = docSnap.data();
            const key = String(row.registrationNumber ?? row.admissionNumber ?? docSnap.id);
            unique.set(key, {
                admissionNumber: String(row.admissionNumber ?? ""),
                registrationNumber: String(row.registrationNumber ?? ""),
                studentFullName: String(row.studentFullName ?? ""),
                studentPhoto: String(row.studentPhoto ?? ""),
                classApplyingFor: String(row.classApplyingFor ?? ""),
                completionYear: String(row.completionYear ?? ""),
            });
        }
    }
    return { rows: Array.from(unique.values()) };
});
export const getParentMetaPublic = onCall({
    region: "asia-southeast1",
}, async (request) => {
    requireOffice(request);
    await loadSchoolProfile();
    const parentIdNumber = await peekNextParentIdNumberServer();
    return { parentIdNumber };
});
export const lookupParentPhotosPublic = onCall({
    region: "asia-southeast1",
}, async (request) => {
    requireOffice(request);
    const phoneRaw = String(request.data?.phone ?? "");
    const phone = normalizePhoneNumber(phoneRaw);
    if (!phone || phone.length < 10) {
        return {
            found: false,
            fatherPhotoUrl: null,
            motherPhotoUrl: null,
            parentIdNumber: null,
            source: "none",
        };
    }
    const parentMatch = await lookupParentFromParentsCollection(phone);
    if (parentMatch) {
        return {
            found: !!(parentMatch.fatherPhotoUrl || parentMatch.motherPhotoUrl),
            fatherPhotoUrl: parentMatch.fatherPhotoUrl,
            motherPhotoUrl: parentMatch.motherPhotoUrl,
            parentIdNumber: parentMatch.parentIdNumber,
            source: "parents",
        };
    }
    const studentMatch = await lookupParentFromStudentsCollection(phone);
    if (studentMatch) {
        return {
            found: !!(studentMatch.fatherPhotoUrl || studentMatch.motherPhotoUrl),
            fatherPhotoUrl: studentMatch.fatherPhotoUrl,
            motherPhotoUrl: studentMatch.motherPhotoUrl,
            parentIdNumber: studentMatch.parentIdNumber,
            source: "students",
        };
    }
    return {
        found: false,
        fatherPhotoUrl: null,
        motherPhotoUrl: null,
        parentIdNumber: null,
        source: "none",
    };
});
export const onBusLocationUpdated = onValueWritten({
    ref: "/busLocations/{busKey}",
    region: "asia-southeast1",
}, async (event) => {
    if (!(await serviceIsOn()))
        return; // paused school: no pushes (license.ts)
    const afterVal = event.data.after.val();
    if (!afterVal || typeof afterVal !== "object") {
        return;
    }
    const busKey = (event.params.busKey ?? "").toString().trim();
    const latitude = toNumber(afterVal.latitude);
    const longitude = toNumber(afterVal.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        return;
    }
    // A copy of the position saved under one of the bus's other numbers: if the
    // copy under the bus ID holds the same position, that copy's own run handles
    // it, so stop here (saves the reads below and avoids processing it twice).
    const mainCopyKey = mainCopyKeyFor(busKey, afterVal);
    if (mainCopyKey) {
        try {
            // Sibling under the same parent, read from the same database instance as this event.
            const mainCopy = await event.data.after.ref.parent.child(mainCopyKey).get();
            if (isSamePositionAsMainCopy(afterVal, mainCopy.val())) {
                return;
            }
        }
        catch (error) {
            logger.warn("Could not read main bus location copy; processing this copy", {
                busKey,
                mainCopyKey,
                error: String(error),
            });
        }
    }
    const resolvedBus = await resolveBusId(busKey, afterVal);
    if (!resolvedBus) {
        logger.warn("No bus mapping found for bus location update", { busKey });
        return;
    }
    const resolvedBusId = resolvedBus.id;
    try {
        await processStopArrivals({
            busId: resolvedBusId,
            busDoc: resolvedBus.doc,
            busPosition: { lat: latitude, lng: longitude },
            sourceKey: busKey,
            payloadTimestamp: String(afterVal.timestamp ?? ""),
        });
    }
    catch (error) {
        logger.error("Stop arrival processing failed", {
            busId: resolvedBusId,
            error: String(error),
        });
    }
});
/**
 * Returns the documents in `collectionName` whose `fcmTokens` array or `fcmToken`
 * field holds one of `tokens`. Only those documents can be changed by the purge
 * below, so this asks Firestore for exactly them (a few reads) instead of
 * downloading the whole collection. If the targeted queries fail for any reason,
 * it falls back to reading the whole collection, as before.
 */
async function findDocsHoldingTokens(collectionName, tokens) {
    const collectionRef = firestore.collection(collectionName);
    const unique = Array.from(new Set(tokens));
    const canQuery = unique.length > 0 && unique.every((t) => typeof t === "string" && t.length > 0);
    if (canQuery) {
        try {
            const MAX_VALUES_PER_QUERY = 30; // Firestore limit for "in" / "array-contains-any"
            const queries = [];
            for (let i = 0; i < unique.length; i += MAX_VALUES_PER_QUERY) {
                const chunk = unique.slice(i, i + MAX_VALUES_PER_QUERY);
                queries.push(collectionRef.where("fcmTokens", "array-contains-any", chunk).get());
                queries.push(collectionRef.where("fcmToken", "in", chunk).get());
            }
            const snaps = await Promise.all(queries);
            const byPath = new Map();
            for (const snap of snaps) {
                for (const doc of snap.docs)
                    byPath.set(doc.ref.path, doc);
            }
            return Array.from(byPath.values());
        }
        catch (error) {
            logger.warn("Targeted stale-token lookup failed; scanning whole collection", {
                collectionName,
                error: String(error),
            });
        }
    }
    const snap = await collectionRef.get();
    return snap.docs;
}
async function purgeStaleTokensFromFirestore(staleTokens) {
    if (!staleTokens || staleTokens.length === 0)
        return;
    const BATCH_SIZE = 500;
    let batch = firestore.batch();
    let operationCount = 0;
    let totalRemoved = 0;
    try {
        const collectionsToSearch = [PARENTS_COLLECTION, "staff"];
        for (const collectionName of collectionsToSearch) {
            const docs = await findDocsHoldingTokens(collectionName, staleTokens);
            for (const doc of docs) {
                const data = doc.data();
                const fcmTokens = Array.isArray(data.fcmTokens) ? data.fcmTokens : [];
                let modified = false;
                // Remove stale tokens from the array
                const newTokens = fcmTokens.filter(t => !staleTokens.includes(String(t)));
                if (newTokens.length !== fcmTokens.length) {
                    modified = true;
                }
                // Check the single fcmToken field as well
                let singleToken = String(data.fcmToken ?? "");
                if (staleTokens.includes(singleToken)) {
                    singleToken = "";
                    modified = true;
                }
                if (modified) {
                    batch.update(doc.ref, {
                        fcmTokens: newTokens,
                        fcmToken: singleToken || FieldValue.delete()
                    });
                    operationCount++;
                    totalRemoved++;
                    if (operationCount >= BATCH_SIZE) {
                        await batch.commit();
                        batch = firestore.batch();
                        operationCount = 0;
                    }
                }
            }
        }
        if (operationCount > 0) {
            await batch.commit();
        }
        logger.info("Successfully purged stale tokens", {
            staleTokensCount: staleTokens.length,
            documentsUpdated: totalRemoved
        });
    }
    catch (error) {
        logger.error("Error purging stale tokens", { error: String(error) });
    }
}
async function processStopArrivals({ busId, busDoc, busPosition, sourceKey, payloadTimestamp, }) {
    const busAliases = await getBusAliases(busId, busDoc);
    logger.info("Processing bus location", {
        busId,
        busLat: busPosition.lat,
        busLng: busPosition.lng,
        aliasCount: busAliases.size,
        sourceKey,
        payloadTimestamp,
    });
    const runtimeRef = realtimeDb.ref(`${RUNTIME_ROOT}/${busId}`);
    const runtimeSnap = await runtimeRef.get();
    const runtime = runtimeSnap.val() ?? {};
    const nowMs = Date.now();
    const routeStopIds = await getRouteStopIdsForBus(busAliases);
    if (runtime.lastProcessedAtMs && nowMs - runtime.lastProcessedAtMs < MIN_PROCESS_INTERVAL_MS) {
        return;
    }
    // ── SCHOOL CAMPUS SUPPRESSION ─────────────────────────────────────────────
    // If the bus is physically located at or inside the school campus / parking depot
    // (within the School Profile's campus radius), NEVER trigger stop proximity alerts.
    // This completely stops false arrival alerts (e.g. for Jenni Kottai, 315m away)
    // while the bus is parked or idling at the school before departing on its trip.
    const school = await loadSchoolProfile();
    const campusRadiusKm = school.campusRadiusMeters / 1000;
    const distToSchoolKm = school.location ? haversineKm(busPosition, school.location) : Infinity;
    if (distToSchoolKm <= campusRadiusKm) {
        logger.info("Bus is inside school campus area; suppressing stop arrival alerts", {
            busId,
            distToSchoolMeters: Math.round(distToSchoolKm * 1000),
            radiusMeters: school.campusRadiusMeters,
        });
        await runtimeRef.set({
            lastNotifiedStopIds: [],
            lastProcessedAtMs: nowMs,
        });
        return;
    }
    const assignmentStopIds = new Set();
    try {
        const assignmentsSnap = await getCachedCollection("busStopAssignments");
        for (const aDoc of assignmentsSnap.docs) {
            const aData = aDoc.data();
            const rawBusValues = [
                aData.busId, aData.busID, aData.busNumber, aData.vehicleNumber, aData.number
            ];
            let matchesBus = false;
            for (const val of rawBusValues) {
                if (!isInvalidValue(val)) {
                    for (const exp of expandBusAliases(val)) {
                        if (busAliases.has(exp)) {
                            matchesBus = true;
                            break;
                        }
                    }
                }
                if (matchesBus)
                    break;
            }
            if (matchesBus) {
                const sId = normalize(String(aData.stopId ?? aData.id ?? ""));
                if (sId && !isInvalidValue(sId))
                    assignmentStopIds.add(sId);
            }
        }
    }
    catch (error) {
        logger.warn("Failed to read busStopAssignments", { error: String(error) });
    }
    const stopsSnap = await getCachedCollection(STOPS_COLLECTION);
    let linkedByBusField = 0;
    let linkedByRoute = 0;
    let linkedByAssignment = 0;
    const stops = stopsSnap.docs
        .map((doc) => {
        const data = doc.data();
        const stopBusRaw = data.busId ??
            data.busID ??
            data.busNumber ??
            data.registrationNumber ??
            data.vehicleNumber ??
            data.number;
        const stopBusAliases = expandBusAliases(stopBusRaw);
        const linkedViaBusField = stopBusAliases.some((alias) => busAliases.has(alias));
        const stopIdField = normalize(String(data.stopId ?? data.id ?? data.stopID ?? ""));
        const stopNameField = normalize(String(data.name ?? data.stopName ?? ""));
        const linkedViaRoute = routeStopIds.has(doc.id) ||
            routeStopIds.has(normalize(doc.id)) ||
            (stopIdField !== "" && routeStopIds.has(stopIdField)) ||
            (stopNameField !== "" && routeStopIds.has(stopNameField));
        const linkedViaAssignment = assignmentStopIds.has(doc.id) ||
            assignmentStopIds.has(normalize(doc.id)) ||
            (stopIdField !== "" && assignmentStopIds.has(stopIdField));
        if (!linkedViaBusField && !linkedViaRoute && !linkedViaAssignment) {
            return null;
        }
        if (linkedViaBusField)
            linkedByBusField += 1;
        if (linkedViaRoute)
            linkedByRoute += 1;
        if (linkedViaAssignment)
            linkedByAssignment += 1;
        return {
            id: doc.id,
            stopIdField: String(data.stopId ?? data.id ?? data.stopID ?? ""),
            name: String(data.name ?? data.stopName ?? "Stop"),
            lat: toNumber(data.lat ?? data.latitude),
            lng: toNumber(data.lng ?? data.longitude ?? data.lon),
        };
    })
        .filter((s) => s !== null);
    if (stops.length === 0) {
        logger.warn("No busStops found for bus aliases", {
            busId,
            aliasCount: busAliases.size,
            routeStopIds: routeStopIds.size,
            assignmentStopIds: assignmentStopIds.size,
        });
        return;
    }
    logger.info("Loaded candidate stops for bus", {
        busId,
        totalCandidateStops: stops.length,
        linkedByBusField,
        linkedByRoute,
        linkedByAssignment,
        routeStopIds: routeStopIds.size,
        assignmentStopIds: assignmentStopIds.size,
    });
    const nearestStop = stops.reduce((best, stop) => {
        if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) {
            return best;
        }
        const distanceKm = haversineKm(busPosition, stop);
        if (best === null || distanceKm < best.distanceKm) {
            return { id: stop.id, name: stop.name, distanceKm };
        }
        return best;
    }, null);
    if (nearestStop) {
        logger.info("Nearest stop diagnostics", {
            busId,
            sourceKey,
            nearestStopId: nearestStop.id,
            nearestStopName: nearestStop.name,
            nearestDistanceMeters: Math.round(nearestStop.distanceKm * 1000),
            stopArrivalRadiusMeters: Math.round(STOP_ARRIVAL_RADIUS_KM * 1000),
        });
    }
    const lastNotifiedIds = new Set(runtime.lastNotifiedStopIds ?? []);
    const nowNotifiedIds = [];
    let nearStopCount = 0;
    for (const stop of stops) {
        if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) {
            continue;
        }
        // Ignore the school stop itself (School Profile schoolStopId, e.g. SVVSP035, or a stop
        // named after the school, e.g. "SVV HI TECH SCHOOL"). School arrival is tracked via QR scan.
        const isSchoolStop = isSchoolStopFor(stop, school);
        if (isSchoolStop) {
            continue;
        }
        const distanceKm = haversineKm(busPosition, stop);
        // BUG FIX 1: Only notify when bus is within the true arrival radius (250m).
        // The old check used 0.75 km (750m), causing notifications long before arrival.
        if (distanceKm > STOP_ARRIVAL_RADIUS_KM) {
            continue;
        }
        // BUG FIX 2: Single alert stage "arrival" only (≤250m).
        // Removed the erroneous "750" stage which sent alerts when the bus was 750m away —
        // this was the main reason parents got notified for stops that weren't theirs,
        // as the bus simply drove past them on its route.
        const alertStage = "arrival";
        const alertTitle = `Bus arriving at ${stop.name}`;
        const alertBody = `Your school bus is now at ${stop.name} (${Math.round(distanceKm * 1000)}m away). Get ready!`;
        // BUG FIX 3: Skip stops already notified in the previous location update cycle.
        // Without this, each location ping re-fires a notification while the bus is
        // still within radius (before cooldown kicks in), spamming parents.
        if (lastNotifiedIds.has(stop.id)) {
            logger.info("Skipping: stop already notified this proximity window", {
                busId, stopId: stop.id, stopName: stop.name,
            });
            nowNotifiedIds.push(stop.id); // keep suppressed across next cycle too
            continue;
        }
        nearStopCount += 1;
        logger.info("Bus is inside stop arrival radius", {
            busId,
            stopId: stop.id,
            stopIdField: stop.stopIdField,
            stopName: stop.name,
            distanceMeters: Math.round(distanceKm * 1000),
            radiusMeters: Math.round(STOP_ARRIVAL_RADIUS_KM * 1000),
            alertStage,
        });
        nowNotifiedIds.push(stop.id);
        const lastSentKey = `${busId}:${stop.id}:${alertStage}`;
        const lastSentSnap = await realtimeDb.ref(`${RUNTIME_ROOT}/lastSent/${lastSentKey}`).get();
        const lastSentAt = lastSentSnap.val() ?? 0;
        const timeSinceLastMs = nowMs - lastSentAt;
        if (timeSinceLastMs < NOTIFICATION_COOLDOWN_MS) {
            logger.info("Skipping: cooldown active", {
                busId, stopId: stop.id, timeSinceLastMs, cooldownMs: NOTIFICATION_COOLDOWN_MS, alertStage,
            });
            continue;
        }
        // ── RULE 2: 3-minute global gap ────────────────────────────────────────
        // Even if we have a different stop to notify, we must wait at least 3 minutes
        // since the last successful notification sent for this bus. This ensures
        // consecutive stop notifications never arrive less than 3 minutes apart on
        // a parent’s device.
        const lastNotifSentAtMs = runtime.lastNotificationSentAtMs ?? 0;
        const timeSinceLastNotifMs = nowMs - lastNotifSentAtMs;
        if (timeSinceLastNotifMs < GLOBAL_MIN_GAP_BETWEEN_NOTIFS_MS) {
            logger.info("Skipping: global 3-minute inter-notification gap active", {
                busId, stopId: stop.id, timeSinceLastNotifMs, minGapMs: GLOBAL_MIN_GAP_BETWEEN_NOTIFS_MS,
            });
            continue;
        }
        const tokenLookup = await getParentTokensForStop(stop.id, stop.stopIdField, stop.name, busAliases);
        const parentTokens = tokenLookup.tokens;
        logger.info("Parent token lookup result", {
            busId,
            stopId: stop.id,
            stopName: stop.name,
            tokenCount: parentTokens.length,
            ...tokenLookup.stats,
        });
        if (parentTokens.length === 0) {
            logger.warn("No parent tokens found for near stop", {
                busId,
                stopId: stop.id,
                stopName: stop.name,
                ...tokenLookup.stats,
            });
            continue;
        }
        // ── RULE 1: Per-parent device 4-hour cap (max 2 notifications) ─────────
        // For each FCM token, read its notification history from RTDB. If it has
        // already received MAX_NOTIFS_PER_PARENT_4H (2) notifications within the
        // last FOUR_HOUR_WINDOW_MS (4 hours), skip it from this send batch.
        const cappedTokens = [];
        const tokenCapKeys = [];
        for (const token of parentTokens) {
            // Stable short key from token: first 40 chars is enough to uniquely
            // identify without hitting RTDB path length limits.
            const tokenKey = token.replace(/[.#$[\]]/g, "_").substring(0, 40);
            const capPath = `${RUNTIME_ROOT}/parentNotifCap/${tokenKey}`;
            const capSnap = await realtimeDb.ref(capPath).get();
            const capData = capSnap.val() ?? {};
            const recentTimestamps = (capData.timestamps ?? []).filter((ts) => nowMs - ts < FOUR_HOUR_WINDOW_MS);
            if (recentTimestamps.length >= MAX_NOTIFS_PER_PARENT_4H) {
                logger.info("Skipping token: 4-hour notification cap reached", {
                    busId,
                    stopId: stop.id,
                    tokenSample: token.substring(0, 20) + "...",
                    notifCountInWindow: recentTimestamps.length,
                    cap: MAX_NOTIFS_PER_PARENT_4H,
                });
                continue;
            }
            cappedTokens.push(token);
            tokenCapKeys.push(tokenKey);
        }
        if (cappedTokens.length === 0) {
            logger.info("All tokens suppressed by 4-hour cap", { busId, stopId: stop.id });
            continue;
        }
        try {
            logger.info("Sending FCM notification", {
                busId,
                stopId: stop.id,
                tokenCount: cappedTokens.length,
                suppressedByCap: parentTokens.length - cappedTokens.length,
                tokenSamples: cappedTokens.slice(0, 2).map(t => t.substring(0, 20) + "..."),
            });
            const sendResult = await messaging.sendEachForMulticast({
                tokens: cappedTokens,
                notification: { title: alertTitle, body: alertBody },
                data: {
                    type: "bus_arrival",
                    busId,
                    stopId: stop.id,
                    stopName: stop.name,
                },
                android: {
                    ttl: 300000, // 5 minutes in ms — ensures reliable delivery even if device is momentarily sleeping/dozing
                    priority: "high",
                    notification: {
                        channelId: "parent_bus_alert_v4",
                        sound: "notification",
                    },
                },
                apns: {
                    headers: { "apns-priority": "10" },
                    payload: {
                        aps: {
                            sound: "notification.mp3",
                        },
                    },
                },
            });
            const failedTokenSamples = [];
            const staleTokens = [];
            const failureCodes = new Set();
            const successfulTokenIndices = [];
            sendResult.responses.forEach((response, index) => {
                if (response.success) {
                    successfulTokenIndices.push(index);
                    return;
                }
                const code = response.error?.code ?? "unknown";
                failureCodes.add(code);
                if (failedTokenSamples.length < 3) {
                    failedTokenSamples.push(cappedTokens[index]);
                }
                // Collect stale/invalid tokens for cleanup.
                // Firebase returns these codes for tokens that are no longer valid.
                if (code === "messaging/registration-token-not-registered" ||
                    code === "messaging/invalid-registration-token" ||
                    code === "messaging/invalid-argument") {
                    staleTokens.push(cappedTokens[index]);
                }
            });
            // Auto-purge stale FCM tokens from Firestore.
            // This stops duplicate notifications caused by multiple stale tokens
            // accumulating when parents log in/out without proper token cleanup.
            if (staleTokens.length > 0) {
                await purgeStaleTokensFromFirestore(staleTokens);
            }
            // ── RULE 1 update: Record this notification in the per-token 4-hour cap ──
            // For every token that was successfully delivered, push nowMs into its
            // RTDB timestamps array so subsequent invocations can enforce the 2-per-4h cap.
            for (const idx of successfulTokenIndices) {
                const tokenKey = tokenCapKeys[idx];
                if (!tokenKey)
                    continue;
                const capPath = `${RUNTIME_ROOT}/parentNotifCap/${tokenKey}`;
                const capSnap = await realtimeDb.ref(capPath).get();
                const capData = capSnap.val() ?? {};
                const updatedTimestamps = [
                    ...(capData.timestamps ?? []).filter((ts) => nowMs - ts < FOUR_HOUR_WINDOW_MS),
                    nowMs,
                ];
                await realtimeDb.ref(capPath).set({ timestamps: updatedTimestamps });
            }
            await realtimeDb.ref(`${RUNTIME_ROOT}/lastSent/${busId}:${stop.id}:${alertStage}`).set(nowMs);
            // Update global last-notification timestamp for the 3-minute gap rule.
            // Do this in-place on the runtime object so subsequent stops in the same
            // location batch also see the updated timestamp.
            runtime.lastNotificationSentAtMs = nowMs;
            logger.info("Bus arrival notification sent", {
                busId,
                stopId: stop.id,
                parentCount: cappedTokens.length,
                fcmSuccessCount: sendResult.successCount,
                fcmFailureCount: sendResult.failureCount,
                fcmFailureCodes: Array.from(failureCodes),
                failedTokenSamples,
                staleTokensPurged: staleTokens.length,
                ...tokenLookup.stats,
            });
        }
        catch (error) {
            logger.error("Failed to send notification", {
                busId,
                stopId: stop.id,
                error: String(error),
            });
        }
    }
    if (nearStopCount === 0) {
        logger.info("No stops near bus", {
            busId,
            busLat: busPosition.lat,
            busLng: busPosition.lng,
            totalStopsChecked: stops.length,
            radiusKm: STOP_ARRIVAL_RADIUS_KM,
        });
    }
    await runtimeRef.set({
        lastNotifiedStopIds: nowNotifiedIds,
        lastProcessedAtMs: nowMs,
        lastNotificationSentAtMs: runtime.lastNotificationSentAtMs ?? undefined,
    });
}
async function getParentTokensForStop(stopId, stopIdField, stopName, busAliases) {
    const parentsSnap = await getCachedCollection(PARENTS_COLLECTION);
    const facultySnap = await getCachedCollection("staff"); // Included faculty
    const studentsSnap = await getCachedCollection(STUDENTS_COLLECTION);
    const tokenSet = new Set();
    const normalizedStopId = normalize(stopId);
    const normalizedStopName = normalize(stopName);
    const normalizedStopIdField = normalize(stopIdField);
    const studentStopsByParent = new Map();
    const studentBusesByParent = new Map();
    const studentStopsByStudentId = new Map();
    const studentBusesByStudentId = new Map();
    for (const doc of studentsSnap.docs) {
        const sData = doc.data();
        const rawPids = [
            sData.parentIdNumber, sData.parentId, sData.fatherMobile, sData.motherMobile,
            sData.userId, sData.phone, sData.mobile, sData.contact, sData.parentPhone, sData.parentMobile
        ];
        const pidCandidates = new Set();
        for (const p of rawPids) {
            if (!isInvalidValue(p)) {
                for (const exp of expandPhoneCandidates(p)) {
                    pidCandidates.add(exp);
                }
            }
        }
        const rawStops = [
            sData.stopId, sData.stopID, sData.assignedStopId, sData.assignedStopID,
            sData.pickupStopId, sData.pickupStopID, sData.pickupStop, sData.stop,
            sData.stopName, sData.assignedStopName, sData.nearestStop, sData.nearestStopName,
            sData.boardingStop, sData.dropStop
        ];
        const sStopIds = new Set();
        for (const st of rawStops) {
            if (!isInvalidValue(st)) {
                sStopIds.add(normalize(String(st)));
            }
        }
        const rawBuses = [
            sData.busId, sData.busID, sData.assignedBusId, sData.currentBusId,
            sData.assignedBus, sData.busNumber, sData.registrationNumber, sData.vehicleNumber,
            sData.vanNumber
        ];
        const sBusIds = new Set();
        for (const b of rawBuses) {
            if (!isInvalidValue(b)) {
                for (const exp of expandBusAliases(b)) {
                    sBusIds.add(exp);
                }
            }
        }
        studentStopsByStudentId.set(doc.id, sStopIds);
        studentStopsByStudentId.set(normalize(doc.id), sStopIds);
        studentBusesByStudentId.set(doc.id, sBusIds);
        studentBusesByStudentId.set(normalize(doc.id), sBusIds);
        for (const pid of pidCandidates) {
            if (!studentStopsByParent.has(pid))
                studentStopsByParent.set(pid, new Set());
            if (!studentBusesByParent.has(pid))
                studentBusesByParent.set(pid, new Set());
            for (const st of sStopIds)
                studentStopsByParent.get(pid).add(st);
            for (const bs of sBusIds)
                studentBusesByParent.get(pid).add(bs);
        }
    }
    const stats = {
        parentDocs: parentsSnap.size,
        stopMatched: 0,
        busMatched: 0,
        tokenEligibleDocs: 0,
        docsMissingToken: 0,
        usedBusFallback: false,
        busFallbackTokenEligibleDocs: 0,
        stopConstraintDocs: 0,
        stopConstraintMismatchDocs: 0,
        stopConstraintSample: [],
    };
    const normalizeStopSelections = (raw) => {
        if (!Array.isArray(raw)) {
            return new Set();
        }
        const values = new Set();
        for (const entry of raw) {
            if (entry == null) {
                continue;
            }
            if (typeof entry === "string" || typeof entry === "number") {
                const normalized = normalize(String(entry));
                if (normalized && !isInvalidValue(normalized)) {
                    values.add(normalized);
                }
                continue;
            }
            if (typeof entry === "object") {
                const obj = entry;
                for (const key of ["id", "stopId", "stopID", "name", "stopName", "value", "label"]) {
                    const normalized = normalize(String(obj[key] ?? ""));
                    if (normalized && !isInvalidValue(normalized)) {
                        values.add(normalized);
                    }
                }
            }
        }
        return values;
    };
    const hasIntersection = (a, b) => {
        for (const value of a) {
            if (b.has(value)) {
                return true;
            }
        }
        return false;
    };
    const allUsers = [...parentsSnap.docs, ...facultySnap.docs];
    for (const doc of allUsers) {
        const data = doc.data();
        const parentIdCandidates = new Set();
        const rawParentIds = [
            doc.id,
            data.id,
            data.parentId,
            data.parentID,
            data.parentIdNumber,
            data.userId,
            data.phone,
            data.mobile,
            data.phoneNumber,
        ];
        for (const p of rawParentIds) {
            if (!isInvalidValue(p)) {
                for (const exp of expandPhoneCandidates(p)) {
                    parentIdCandidates.add(exp);
                }
            }
        }
        const parentStopIds = new Set();
        const rawParentStops = [
            data.stopId,
            data.stopID,
            data.assignedStopId,
            data.assignedStopID,
            data.pickupStopId,
            data.pickupStopID,
            data.pickupStop,
            data.stop,
            data.stopName,
            data.assignedStopName,
            data.nearestStop,
            data.nearestStopName,
        ];
        for (const st of rawParentStops) {
            if (!isInvalidValue(st)) {
                parentStopIds.add(normalize(String(st)));
            }
        }
        const parentStopSelections = normalizeStopSelections(data.assignedStopIds ?? data.assignedStops ?? data.stopIds ?? data.stops);
        const parentBusIds = new Set();
        const rawParentBuses = [
            data.busId,
            data.busID,
            data.assignedBusId,
            data.currentBusId,
            data.assignedBus,
            data.busNumber,
            data.registrationNumber,
            data.vehicleNumber,
            data.number,
        ];
        for (const b of rawParentBuses) {
            if (!isInvalidValue(b)) {
                for (const exp of expandBusAliases(b)) {
                    parentBusIds.add(exp);
                }
            }
        }
        // Link stops and buses from students via parent phone/ID candidates
        for (const pid of parentIdCandidates) {
            const sStops = studentStopsByParent.get(pid);
            if (sStops) {
                for (const st of sStops)
                    parentStopIds.add(st);
            }
            const sBuses = studentBusesByParent.get(pid);
            if (sBuses) {
                for (const bs of sBuses)
                    parentBusIds.add(bs);
            }
        }
        // Link stops and buses from students via parent's studentIds array or studentId field
        const linkedStudentIds = [];
        if (!isInvalidValue(data.studentId))
            linkedStudentIds.push(String(data.studentId));
        if (Array.isArray(data.studentIds)) {
            for (const sid of data.studentIds) {
                if (!isInvalidValue(sid))
                    linkedStudentIds.push(String(sid));
            }
        }
        for (const sid of linkedStudentIds) {
            const sStops = studentStopsByStudentId.get(sid) ?? studentStopsByStudentId.get(normalize(sid));
            if (sStops) {
                for (const st of sStops)
                    parentStopIds.add(st);
            }
            const sBuses = studentBusesByStudentId.get(sid) ?? studentBusesByStudentId.get(normalize(sid));
            if (sBuses) {
                for (const bs of sBuses)
                    parentBusIds.add(bs);
            }
        }
        const alertBusIds = new Set();
        for (const b of [data.alertBusId, data.alertBusID, data.selectedAlertBusId]) {
            if (!isInvalidValue(b)) {
                for (const exp of expandBusAliases(b)) {
                    alertBusIds.add(exp);
                }
            }
        }
        const selectedStopIds = normalizeStopSelections(Array.isArray(data.selectedAlertStopIds)
            ? data.selectedAlertStopIds
            : Array.isArray(data.alertStopIds)
                ? data.alertStopIds
                : Array.isArray(data.selectedStops)
                    ? data.selectedStops
                    : Array.isArray(data.selectedStopIds)
                        ? data.selectedStopIds
                        : []);
        const hasSelectedStopConstraint = selectedStopIds.size > 0;
        const hasDirectStopConstraint = parentStopIds.size > 0 || parentStopSelections.size > 0;
        const hasExplicitStopConstraint = hasSelectedStopConstraint || hasDirectStopConstraint;
        if (hasExplicitStopConstraint) {
            stats.stopConstraintDocs += 1;
        }
        const stopMatchesDirect = parentStopIds.has(normalizedStopId) ||
            parentStopIds.has(normalizedStopName) ||
            parentStopSelections.has(normalizedStopId) ||
            parentStopSelections.has(normalizedStopName) ||
            (normalizedStopIdField !== "" && (parentStopIds.has(normalizedStopIdField) || parentStopSelections.has(normalizedStopIdField)));
        const stopMatchesSelection = selectedStopIds.has(normalizedStopId) ||
            selectedStopIds.has(normalizedStopName) ||
            (normalizedStopIdField !== "" && selectedStopIds.has(normalizedStopIdField));
        const allowStop = hasSelectedStopConstraint
            ? stopMatchesSelection
            : hasDirectStopConstraint
                ? stopMatchesDirect
                : false;
        if (!allowStop) {
            if (hasExplicitStopConstraint) {
                stats.stopConstraintMismatchDocs += 1;
                if (stats.stopConstraintSample.length < 6) {
                    for (const value of [...selectedStopIds, ...parentStopSelections, ...parentStopIds]) {
                        if (!value) {
                            continue;
                        }
                        if (!stats.stopConstraintSample.includes(value)) {
                            stats.stopConstraintSample.push(value);
                        }
                        if (stats.stopConstraintSample.length >= 6) {
                            break;
                        }
                    }
                }
            }
            continue;
        }
        stats.stopMatched += 1;
        const parentBusMatches = hasIntersection(parentBusIds, busAliases);
        const alertBusMatches = hasIntersection(alertBusIds, busAliases);
        const hasBusConstraint = parentBusIds.size > 0 || alertBusIds.size > 0;
        // ── MANDATORY BUS CHECK ─────────────────────────────────────────────────
        // If this parent/student has any bus assignment, it MUST match the bus
        // that is currently near the stop. This prevents a Bus-2 stop arrival
        // from notifying parents whose child travels on Bus-1.
        // If no bus info exists at all, we rely solely on stop matching (safe
        // because the stop itself was already filtered to belong to this bus).
        if (hasBusConstraint && !parentBusMatches && !alertBusMatches) {
            continue; // Wrong bus — do not notify this parent.
        }
        if (parentBusMatches || alertBusMatches) {
            stats.busMatched += 1;
        }
        let docHasToken = false;
        const fcmTokens = Array.isArray(data.fcmTokens) ? data.fcmTokens : [];
        for (const token of fcmTokens) {
            const t = String(token).trim();
            if (t) {
                tokenSet.add(t);
                docHasToken = true;
            }
        }
        const singleToken = String(data.fcmToken ?? "").trim();
        if (singleToken) {
            tokenSet.add(singleToken);
            docHasToken = true;
        }
        const altTokenFields = ["notificationToken", "deviceToken", "pushToken", "fcm_token", "token"];
        for (const field of altTokenFields) {
            const token = String(data[field] ?? "").trim();
            if (token) {
                tokenSet.add(token);
                docHasToken = true;
            }
        }
        if (docHasToken) {
            stats.tokenEligibleDocs += 1;
        }
        else {
            stats.docsMissingToken += 1;
        }
    }
    const strictTokens = Array.from(tokenSet);
    if (strictTokens.length > 0) {
        return {
            tokens: strictTokens,
            stats,
        };
    }
    // ── FALLBACK: bus-only match (STRICT STOP REQUIRED) ──────────────────────
    // Previously this fallback notified parents who matched the bus but had NO
    // stop recorded, causing them to receive alerts for every stop on their bus.
    // The fallback now requires a stop match as well — parents with no stop data
    // are EXCLUDED. This is the main cause of non-related stop notifications.
    const busFallbackTokens = getBusFallbackTokens(parentsSnap.docs, busAliases, normalizedStopId, normalizedStopName, studentBusesByParent);
    if (busFallbackTokens.length > 0) {
        stats.usedBusFallback = true;
        stats.busFallbackTokenEligibleDocs = busFallbackTokens.length;
        return {
            tokens: busFallbackTokens,
            stats,
        };
    }
    return {
        tokens: [],
        stats,
    };
}
function getBusFallbackTokens(parentDocs, busAliases, normalizedStopId, normalizedStopName, studentBusesByParent) {
    const normalizeSet = (values) => new Set(values.map((v) => normalize(String(v ?? ""))).filter((v) => v.length > 0));
    const normalizeStopSelections = (raw) => {
        if (!Array.isArray(raw)) {
            return new Set();
        }
        const values = new Set();
        for (const entry of raw) {
            if (entry == null) {
                continue;
            }
            if (typeof entry === "string" || typeof entry === "number") {
                const normalized = normalize(String(entry));
                if (normalized) {
                    values.add(normalized);
                }
                continue;
            }
            if (typeof entry === "object") {
                const obj = entry;
                for (const key of ["id", "stopId", "stopID", "name", "stopName", "value", "label"]) {
                    const normalized = normalize(String(obj[key] ?? ""));
                    if (normalized) {
                        values.add(normalized);
                    }
                }
            }
        }
        return values;
    };
    const hasIntersection = (a, b) => {
        for (const value of a) {
            if (b.has(value)) {
                return true;
            }
        }
        return false;
    };
    const tokenSet = new Set();
    for (const doc of parentDocs) {
        const data = doc.data();
        const parentIdCandidates = normalizeSet([
            doc.id,
            data.id,
            data.parentId,
            data.parentID,
            data.parentIdNumber,
            data.userId,
            data.phone,
            data.mobile,
            data.phoneNumber,
        ]);
        const parentBusIds = normalizeSet([
            data.busId,
            data.busID,
            data.assignedBusId,
            data.currentBusId,
            data.assignedBus,
            data.busNumber,
            data.registrationNumber,
            data.vehicleNumber,
            data.number,
            data.alertBusId,
            data.alertBusID,
            data.selectedAlertBusId,
        ]);
        for (const pid of parentIdCandidates) {
            const sBuses = studentBusesByParent.get(pid);
            if (sBuses) {
                for (const bs of sBuses)
                    parentBusIds.add(bs);
            }
        }
        if (!hasIntersection(parentBusIds, busAliases)) {
            continue;
        }
        const selectedStopIds = normalizeStopSelections(Array.isArray(data.selectedAlertStopIds)
            ? data.selectedAlertStopIds
            : Array.isArray(data.alertStopIds)
                ? data.alertStopIds
                : Array.isArray(data.selectedStops)
                    ? data.selectedStops
                    : Array.isArray(data.selectedStopIds)
                        ? data.selectedStopIds
                        : []);
        const parentStopIds = normalizeSet([
            data.stopId,
            data.stopID,
            data.assignedStopId,
            data.assignedStopID,
            data.pickupStopId,
            data.pickupStopID,
            data.pickupStop,
            data.stop,
            data.stopName,
            data.assignedStopName,
            data.nearestStop,
            data.nearestStopName,
        ]);
        const hasSelectedStopConstraint = selectedStopIds.size > 0;
        const hasDirectStopConstraint = parentStopIds.size > 0;
        const hasExplicitStopConstraint = hasSelectedStopConstraint || hasDirectStopConstraint;
        // ── STRICT STOP REQUIREMENT in fallback ─────────────────────────────────
        // Parents with NO stop data are excluded from the fallback.
        // Previously, parents with no stop = they passed the bus-only check and
        // received notifications for EVERY stop on their bus. That is the bug.
        if (!hasExplicitStopConstraint) {
            continue; // No stop assigned — skip this parent in the fallback path.
        }
        if (hasExplicitStopConstraint) {
            const matchesSelectedStop = selectedStopIds.has(normalizedStopId) || selectedStopIds.has(normalizedStopName);
            const matchesAssignedStop = parentStopIds.has(normalizedStopId) || parentStopIds.has(normalizedStopName);
            const allowStop = hasSelectedStopConstraint ? matchesSelectedStop : matchesAssignedStop;
            if (!allowStop) {
                continue;
            }
        }
        const fcmTokens = Array.isArray(data.fcmTokens) ? data.fcmTokens : [];
        for (const token of fcmTokens) {
            const t = String(token).trim();
            if (t) {
                tokenSet.add(t);
            }
        }
        const singleToken = String(data.fcmToken ?? "").trim();
        if (singleToken) {
            tokenSet.add(singleToken);
        }
        for (const field of ["notificationToken", "deviceToken", "pushToken", "fcm_token", "token"]) {
            const token = String(data[field] ?? "").trim();
            if (token) {
                tokenSet.add(token);
            }
        }
    }
    return Array.from(tokenSet);
}
/**
 * `knownBusDoc` is the buses/{busId} document resolveBusId() just read for this
 * same event. Passing it avoids reading that document a second time.
 */
async function getBusAliases(busId, knownBusDoc) {
    const aliases = new Set();
    const addAlias = (value) => {
        for (const exp of expandBusAliases(value)) {
            aliases.add(exp);
        }
    };
    addAlias(busId);
    try {
        const busDoc = knownBusDoc && knownBusDoc.id === busId
            ? knownBusDoc
            : await firestore.collection(BUS_COLLECTION).doc(busId).get();
        if (busDoc.exists) {
            const data = busDoc.data();
            addAlias(busDoc.id);
            addAlias(data.busId);
            addAlias(data.busID);
            addAlias(data.busNumber);
            addAlias(data.registrationNumber);
            addAlias(data.vehicleNumber);
            addAlias(data.number);
        }
    }
    catch (error) {
        logger.warn("Failed to expand bus aliases", { busId, error: String(error) });
    }
    return aliases;
}
async function getRouteStopIdsForBus(busAliases) {
    const stopIds = new Set();
    try {
        const routesSnap = await getCachedCollection(ROUTES_COLLECTION);
        for (const doc of routesSnap.docs) {
            const data = doc.data();
            const rawRouteBuses = [
                data.busId,
                data.busID,
                data.assignedBusId,
                data.currentBusId,
                data.busNumber,
                data.registrationNumber,
                data.vehicleNumber,
                data.number,
            ];
            let busMatched = false;
            for (const val of rawRouteBuses) {
                if (!isInvalidValue(val)) {
                    for (const exp of expandBusAliases(val)) {
                        if (busAliases.has(exp)) {
                            busMatched = true;
                            break;
                        }
                    }
                }
                if (busMatched)
                    break;
            }
            if (!busMatched) {
                continue;
            }
            const rawStops = Array.isArray(data.stopIds)
                ? data.stopIds
                : Array.isArray(data.stops)
                    ? data.stops
                    : [];
            for (const item of rawStops) {
                if (typeof item === "string" || typeof item === "number") {
                    const norm = normalize(String(item));
                    if (norm && !isInvalidValue(norm)) {
                        stopIds.add(norm);
                    }
                }
                else if (item && typeof item === "object") {
                    const obj = item;
                    for (const k of ["id", "stopId", "stopID", "name", "stopName"]) {
                        const norm = normalize(String(obj[k] ?? ""));
                        if (norm && !isInvalidValue(norm)) {
                            stopIds.add(norm);
                        }
                    }
                }
            }
        }
    }
    catch (error) {
        logger.warn("Failed to read route stop ids", { error: String(error) });
    }
    return stopIds;
}
function haversineKm(a, b) {
    const R = 6371;
    const dLat = degToRad(b.lat - a.lat);
    const dLng = degToRad(b.lng - a.lng);
    const x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(degToRad(a.lat)) * Math.cos(degToRad(b.lat)) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}
function degToRad(v) {
    return (v * Math.PI) / 180;
}
function toNumber(value) {
    if (typeof value === "number") {
        return value;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
}
function isInvalidValue(value) {
    if (value == null)
        return true;
    const v = String(value).trim().toLowerCase();
    return !v || v === "—" || v === "-" || v === "none" || v === "n/a" || v === "null" || v === "undefined";
}
function normalize(value) {
    return value.trim().toLowerCase();
}
function normalizePhoneNumber(value) {
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 10)
        return digits;
    return digits.slice(-10);
}
function expandBusAliases(raw) {
    if (isInvalidValue(raw))
        return [];
    const norm = normalize(String(raw));
    if (!norm)
        return [];
    const results = new Set();
    results.add(norm);
    // Strip "bus", "van", "route" prefixes e.g. "bus 1" -> "1", "bus-12" -> "12"
    const stripped = norm.replace(/^(bus|van|route)\s*[-_]?\s*/i, "").trim();
    if (stripped && !isInvalidValue(stripped)) {
        results.add(stripped);
    }
    // Slugified version
    const slug = norm.replace(/\s+/g, "-").replace(/[^\w-]+/g, "");
    if (slug && !isInvalidValue(slug)) {
        results.add(slug);
    }
    return Array.from(results);
}
function expandPhoneCandidates(raw) {
    if (isInvalidValue(raw))
        return [];
    const str = String(raw).trim();
    const norm = normalize(str);
    if (!norm)
        return [];
    const results = new Set();
    results.add(norm);
    const prefix = parentPrefix().toLowerCase(); // e.g. "svvp"
    const digits = normalizePhoneNumber(str);
    if (digits.length >= 10) {
        results.add(digits);
        results.add(prefix + digits);
    }
    if (norm.startsWith(prefix)) {
        const withoutPrefix = norm.slice(prefix.length).trim();
        if (withoutPrefix && !isInvalidValue(withoutPrefix)) {
            results.add(withoutPrefix);
        }
    }
    return Array.from(results);
}
function readString(value) {
    if (typeof value !== "string")
        return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}
function firstString(data, keys) {
    for (const key of keys) {
        const value = readString(data[key]);
        if (value)
            return value;
    }
    return null;
}
function buildPhoneCandidates(phone) {
    const raw = phone.trim();
    const digits = raw.replace(/\D/g, "");
    const last10 = normalizePhoneNumber(raw);
    const candidates = new Set();
    if (raw)
        candidates.add(raw);
    if (digits)
        candidates.add(digits);
    if (last10) {
        candidates.add(last10);
        candidates.add(`91${last10}`);
        candidates.add(`+91${last10}`);
        candidates.add(`+91 ${last10}`);
    }
    return Array.from(candidates);
}
async function lookupParentFromParentsCollection(phone) {
    const candidates = buildPhoneCandidates(phone);
    const fields = ["phone", "mobile"];
    for (const field of fields) {
        for (const candidate of candidates) {
            const snap = await firestore
                .collection(PARENTS_COLLECTION)
                .where(field, "==", candidate)
                .limit(1)
                .get();
            if (!snap.empty) {
                const data = snap.docs[0].data();
                return {
                    fatherPhotoUrl: firstString(data, ["fatherPhotoUrl", "fatherPhotoURL", "fatherPhoto", "fatherphoto"]),
                    motherPhotoUrl: firstString(data, ["motherPhotoUrl", "motherPhotoURL", "motherPhoto", "motherphoto"]),
                    parentIdNumber: firstString(data, ["parentIdNumber"]),
                };
            }
        }
    }
    const normalizedCandidates = new Set(candidates.map((c) => normalizePhoneNumber(c)).filter(Boolean));
    const parentDocs = await getCachedCollection(PARENTS_COLLECTION);
    for (const docSnap of parentDocs.docs) {
        const data = docSnap.data();
        const values = [
            data.phone,
            data.Phone,
            data.mobile,
            data.Mobile,
            data.phoneDigits,
            data.phoneLast10,
            data.fatherMobile,
            data.fathermobile,
            data.motherMobile,
            data.mothermobile,
        ];
        const matched = values.some((value) => normalizedCandidates.has(normalizePhoneNumber(String(value ?? ""))));
        if (!matched)
            continue;
        return {
            fatherPhotoUrl: firstString(data, ["fatherPhotoUrl", "fatherPhotoURL", "fatherPhoto", "fatherphoto"]),
            motherPhotoUrl: firstString(data, ["motherPhotoUrl", "motherPhotoURL", "motherPhoto", "motherphoto"]),
            parentIdNumber: firstString(data, ["parentIdNumber"]),
        };
    }
    return null;
}
async function lookupParentFromParentsCollectionWithRef(phone) {
    const candidates = buildPhoneCandidates(phone);
    const fields = ["phone", "mobile"];
    for (const field of fields) {
        for (const candidate of candidates) {
            const snap = await firestore
                .collection(PARENTS_COLLECTION)
                .where(field, "==", candidate)
                .limit(1)
                .get();
            if (!snap.empty) {
                const docSnap = snap.docs[0];
                const data = docSnap.data();
                return {
                    ref: docSnap.ref,
                    fatherPhotoUrl: firstString(data, ["fatherPhotoUrl", "fatherPhotoURL", "fatherPhoto", "fatherphoto"]),
                    motherPhotoUrl: firstString(data, ["motherPhotoUrl", "motherPhotoURL", "motherPhoto", "motherphoto"]),
                    parentIdNumber: firstString(data, ["parentIdNumber"]),
                };
            }
        }
    }
    const normalizedCandidates = new Set(candidates.map((c) => normalizePhoneNumber(c)).filter(Boolean));
    const parentDocs = await getCachedCollection(PARENTS_COLLECTION);
    for (const docSnap of parentDocs.docs) {
        const data = docSnap.data();
        const values = [
            data.phone,
            data.Phone,
            data.mobile,
            data.Mobile,
            data.phoneDigits,
            data.phoneLast10,
            data.fatherMobile,
            data.fathermobile,
            data.motherMobile,
            data.mothermobile,
        ];
        const matched = values.some((value) => normalizedCandidates.has(normalizePhoneNumber(String(value ?? ""))));
        if (!matched)
            continue;
        return {
            ref: docSnap.ref,
            fatherPhotoUrl: firstString(data, ["fatherPhotoUrl", "fatherPhotoURL", "fatherPhoto", "fatherphoto"]),
            motherPhotoUrl: firstString(data, ["motherPhotoUrl", "motherPhotoURL", "motherPhoto", "motherphoto"]),
            parentIdNumber: firstString(data, ["parentIdNumber"]),
        };
    }
    return null;
}
async function lookupParentFromStudentsCollection(phone) {
    const candidates = buildPhoneCandidates(phone);
    const scans = await Promise.all([
        ...candidates.map((candidate) => firestore.collection("students").where("fatherMobile", "==", candidate).limit(1).get()),
        ...candidates.map((candidate) => firestore.collection("students").where("motherMobile", "==", candidate).limit(1).get()),
        ...candidates.map((candidate) => firestore.collection("students").where("parentId", "==", candidate).limit(1).get()),
    ]);
    for (const snap of scans) {
        if (snap.empty)
            continue;
        const data = snap.docs[0].data();
        return {
            fatherPhotoUrl: firstString(data, ["fatherPhoto", "fatherPhotoUrl", "fatherPhotoURL"]),
            motherPhotoUrl: firstString(data, ["motherPhoto", "motherPhotoUrl", "motherPhotoURL"]),
            parentIdNumber: firstString(data, ["parentIdNumber"]),
        };
    }
    return null;
}
function parseParentIdSerial(parentId) {
    return parseIdSerial(parentId, parentPrefix());
}
function twoDigitYear(value) {
    const trimmed = value.trim();
    if (trimmed.length <= 2)
        return trimmed.padStart(2, "0");
    return trimmed.slice(-2);
}
function leftPadSerial(value) {
    return String(value).padStart(3, "0");
}
function parseAdmissionNumber(value) {
    if (typeof value !== "string" && typeof value !== "number")
        return 0;
    const text = String(value).trim();
    if (!/^\d+$/.test(text))
        return 0;
    return Number(text);
}
async function getLastIssuedAdmissionNumberServer() {
    const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(ADMISSION_COUNTER_DOC);
    const counterSnap = await counterRef.get();
    const fromCounter = Number(counterSnap.get("lastIssued") ?? 0);
    if (Number.isFinite(fromCounter) && fromCounter >= 700) {
        return Math.floor(fromCounter);
    }
    const studentsSnap = await getCachedCollection(STUDENTS_COLLECTION);
    let maxExisting = 699;
    studentsSnap.docs.forEach((docSnap) => {
        const row = docSnap.data();
        const parsed = parseAdmissionNumber(row.admissionNumber);
        if (parsed > maxExisting)
            maxExisting = parsed;
    });
    await counterRef.set({ lastIssued: maxExisting, updatedAt: new Date() }, { merge: true });
    return maxExisting;
}
async function peekNextAdmissionNumberServer() {
    const lastIssued = await getLastIssuedAdmissionNumberServer();
    return lastIssued + 1;
}
async function issueNextAdmissionNumberServer() {
    await getLastIssuedAdmissionNumberServer();
    const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(ADMISSION_COUNTER_DOC);
    return await firestore.runTransaction(async (t) => {
        const doc = await t.get(counterRef);
        const current = Number(doc.get("lastIssued") ?? 699);
        const next = current + 1;
        t.set(counterRef, { lastIssued: next, updatedAt: new Date() }, { merge: true });
        return next;
    });
}
async function ensureAdmissionCounterAtLeastServer(value) {
    const parsed = parseAdmissionNumber(value);
    if (parsed <= 0)
        return;
    const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(ADMISSION_COUNTER_DOC);
    const lastIssued = await getLastIssuedAdmissionNumberServer();
    if (parsed > lastIssued) {
        await counterRef.set({ lastIssued: parsed, updatedAt: new Date() }, { merge: true });
    }
}
async function getLastIssuedParentSerialServer() {
    const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(PARENT_COUNTER_DOC);
    const counterSnap = await counterRef.get();
    const fromCounter = Number(counterSnap.get("lastIssuedSerial") ?? 0);
    if (Number.isFinite(fromCounter) && fromCounter > 0) {
        return Math.floor(fromCounter);
    }
    const [parentSnapshot, studentSnapshot] = await Promise.all([
        firestore.collection(PARENTS_COLLECTION).get(),
        firestore.collection(STUDENTS_COLLECTION).get(),
    ]);
    let maxSerial = 0;
    parentSnapshot.docs.forEach((docSnap) => {
        const row = docSnap.data();
        const serial = parseParentIdSerial(row.parentIdNumber);
        if (serial > maxSerial)
            maxSerial = serial;
    });
    studentSnapshot.docs.forEach((docSnap) => {
        const row = docSnap.data();
        const serial = parseParentIdSerial(row.parentIdNumber);
        if (serial > maxSerial)
            maxSerial = serial;
    });
    await counterRef.set({ lastIssuedSerial: maxSerial, updatedAt: new Date() }, { merge: true });
    return maxSerial;
}
async function peekNextParentIdNumberServer() {
    const nextSerial = (await getLastIssuedParentSerialServer()) + 1;
    return formatId(parentPrefix(), nextSerial, PARENT_ID_DIGITS);
}
async function getNextParentIdNumberServer() {
    const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(PARENT_COUNTER_DOC);
    const nextSerial = (await getLastIssuedParentSerialServer()) + 1;
    await counterRef.set({ lastIssuedSerial: nextSerial, updatedAt: new Date() }, { merge: true });
    return formatId(parentPrefix(), nextSerial, PARENT_ID_DIGITS);
}
async function ensureParentCounterAtLeastServer(parentId) {
    const serial = parseParentIdSerial(parentId);
    if (serial <= 0)
        return;
    const counterRef = firestore.collection(COUNTERS_COLLECTION).doc(PARENT_COUNTER_DOC);
    const current = await getLastIssuedParentSerialServer();
    if (serial > current) {
        await counterRef.set({ lastIssuedSerial: serial, updatedAt: new Date() }, { merge: true });
    }
}
async function upsertParentForStudentRegistration(params) {
    const existing = await lookupParentFromParentsCollectionWithRef(params.phone);
    const parentPayload = {
        phone: params.phone,
        mobile: params.phone,
        phoneDigits: params.phone,
        phoneLast10: params.phone,
        parentIdNumber: params.parentIdNumber,
        updatedAt: new Date(),
    };
    if (params.fatherPhotoUrl)
        parentPayload.fatherPhotoUrl = params.fatherPhotoUrl;
    if (params.motherPhotoUrl)
        parentPayload.motherPhotoUrl = params.motherPhotoUrl;
    if (params.fatherEmail)
        parentPayload.fatherEmail = params.fatherEmail;
    if (params.motherEmail)
        parentPayload.motherEmail = params.motherEmail;
    if (params.fatherName)
        parentPayload.name = params.fatherName;
    if (existing) {
        await existing.ref.set(parentPayload, { merge: true });
        await existing.ref.set({
            studentIds: FieldValue.arrayUnion(params.studentDocId),
        }, { merge: true });
        return;
    }
    await firestore.collection(PARENTS_COLLECTION).doc(`${parentPrefix()}${params.phone}`).set({
        ...parentPayload,
        studentIds: [params.studentDocId],
        createdAt: new Date(),
    }, { merge: true });
}
/** Returns the matched buses/{id} document along with its id, so callers can reuse it. */
async function resolveBusId(busKey, payload) {
    const rawBusKey = busKey.trim();
    const normalizedBusKey = normalize(rawBusKey);
    if (rawBusKey) {
        const directRaw = await firestore.collection(BUS_COLLECTION).doc(rawBusKey).get();
        if (directRaw.exists) {
            return { id: directRaw.id, doc: directRaw };
        }
    }
    if (normalizedBusKey && normalizedBusKey !== rawBusKey) {
        const direct = await firestore.collection(BUS_COLLECTION).doc(normalizedBusKey).get();
        if (direct.exists) {
            return { id: direct.id, doc: direct };
        }
    }
    const candidates = new Set();
    const payloadBusIdRaw = String(payload.busId ?? "").trim();
    const payloadBusIdNormalized = normalize(payloadBusIdRaw);
    if (rawBusKey)
        candidates.add(rawBusKey);
    if (normalizedBusKey)
        candidates.add(normalizedBusKey);
    if (payloadBusIdRaw)
        candidates.add(payloadBusIdRaw);
    if (payloadBusIdNormalized)
        candidates.add(payloadBusIdNormalized);
    const fields = ["id", "busId", "busID", "busNumber", "registrationNumber", "vehicleNumber", "number"];
    for (const candidate of candidates) {
        if (!candidate)
            continue;
        for (const field of fields) {
            const snap = await firestore.collection(BUS_COLLECTION).where(field, "==", candidate).limit(1).get();
            if (!snap.empty) {
                return { id: snap.docs[0].id, doc: snap.docs[0] };
            }
        }
    }
    return null;
}
// ─── Cloudinary Secure Operations ─────────────────────────────────────────────
export const getCloudinarySignature = onCall({ region: "asia-southeast1" }, async (request) => {
    requireOffice(request);
    const data = request.data;
    const folder = data.folder || "";
    const public_id = data.public_id || "";
    const overwrite = data.overwrite === "true" || data.overwrite === true;
    const timestamp = Math.round(new Date().getTime() / 1000);
    const apiSecret = process.env.CLOUDINARY_API_SECRET || "";
    const apiKey = process.env.CLOUDINARY_API_KEY || "";
    if (!apiSecret || !apiKey) {
        throw new Error("Cloudinary API credentials are not configured on the backend.");
    }
    // Sort parameters alphabetically per Cloudinary requirements
    let paramsToSign = `folder=${folder}&overwrite=${overwrite}&public_id=${public_id}&timestamp=${timestamp}`;
    // Generate SHA-1 signature
    const signature = crypto.createHash("sha1").update(paramsToSign + apiSecret).digest("hex");
    return {
        signature,
        timestamp,
        api_key: apiKey
    };
});
export const deleteCloudinaryAsset = onCall({ region: "asia-southeast1" }, async (request) => {
    requireOffice(request);
    const data = request.data;
    const public_id = data.public_id;
    if (!public_id)
        throw new Error("Missing public_id");
    const timestamp = Math.round(new Date().getTime() / 1000);
    const apiSecret = process.env.CLOUDINARY_API_SECRET || "";
    const apiKey = process.env.CLOUDINARY_API_KEY || "";
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME || "drsasl2kt";
    if (!apiSecret || !apiKey) {
        throw new Error("Cloudinary API credentials are not configured on the backend.");
    }
    const paramsToSign = `public_id=${public_id}&timestamp=${timestamp}`;
    const signature = crypto.createHash("sha1").update(paramsToSign + apiSecret).digest("hex");
    const formData = new URLSearchParams();
    formData.append("public_id", public_id);
    formData.append("timestamp", String(timestamp));
    formData.append("api_key", apiKey);
    formData.append("signature", signature);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, {
        method: "POST",
        body: formData
    });
    const json = await res.json();
    return json;
});
// ─── Pickup Cleanup ─────────────────────────────────────────────────────────
export const cleanupOldPickups = onSchedule("every 24 hours", async (event) => {
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);
    const snapshot = await firestore
        .collection("pickups")
        .where("createdAt", "<", threeDaysAgo)
        .get();
    if (snapshot.empty) {
        console.log("No old pickups found to delete.");
        return;
    }
    const batch = firestore.batch();
    let count = 0;
    snapshot.docs.forEach((docSnap) => {
        batch.delete(docSnap.ref);
        count++;
    });
    await batch.commit();
    console.log(`Successfully deleted ${count} old pickup records.`);
});
// Notify parent when a new exam mark is added
export const notifyParentOnNewMark = onDocumentCreated("marks/{docId}", async (event) => {
    if (!(await serviceIsOn()))
        return; // paused school: no pushes (license.ts)
    const data = event.data?.data();
    if (!data)
        return;
    const { studentId, subject, title, score, maxScore } = data;
    if (!studentId)
        return;
    try {
        const studentDoc = await firestore.collection("students").doc(studentId).get();
        if (!studentDoc.exists)
            return;
        const parentId = studentDoc.get("parentId");
        if (!parentId)
            return;
        // Use the document ID to find the parent
        const parentDoc = await firestore.collection("parents").doc(parentId).get();
        if (!parentDoc.exists)
            return;
        const fcmTokens = parentDoc.get("fcmTokens") || [];
        if (fcmTokens.length === 0)
            return;
        const studentName = studentDoc.get("name") || "your child";
        const notificationTitle = `New Exam Marks for ${studentName}`;
        const notificationBody = `Score for ${subject} (${title}): ${score}/${maxScore}`;
        await messaging.sendEachForMulticast({
            tokens: fcmTokens,
            notification: {
                title: notificationTitle,
                body: notificationBody,
            },
            data: {
                type: "exam_mark",
                studentId: studentId,
            },
        });
        console.log(`Notified parent ${parentId} of marks for ${studentId}`);
    }
    catch (error) {
        console.error("Error notifying parent for new mark:", error);
    }
});
// Notify parents when new homework is posted
export const notifyParentOnNewHomework = onDocumentCreated("homeworks/{docId}", async (event) => {
    if (!(await serviceIsOn()))
        return; // paused school: no pushes (license.ts)
    const data = event.data?.data();
    if (!data)
        return;
    const { className, section, subject, title, description } = data;
    if (!className || !section)
        return;
    // Homework posted from the admin website is pushed by postHomework (one
    // message per section); skip it here so parents don't get a second one per subject.
    if (data.source === "admin")
        return;
    try {
        const studentsSnapshot = await firestore
            .collection("students")
            .where("classApplyingFor", "==", className)
            // Use lowercase comparison for section to be safe
            .get();
        if (studentsSnapshot.empty)
            return;
        const parentIds = new Set();
        studentsSnapshot.docs.forEach(doc => {
            const studentSection = (doc.get("section") || "").toLowerCase().trim();
            if (studentSection === section.toLowerCase().trim()) {
                const parentId = doc.get("parentId");
                if (parentId)
                    parentIds.add(parentId);
            }
        });
        if (parentIds.size === 0)
            return;
        const allTokens = [];
        for (const parentId of Array.from(parentIds)) {
            const parentDoc = await firestore.collection("parents").doc(parentId).get();
            if (parentDoc.exists) {
                const tokens = parentDoc.get("fcmTokens") || [];
                allTokens.push(...tokens);
            }
        }
        if (allTokens.length === 0)
            return;
        const notificationTitle = title ? `New Homework: ${subject} (${title})` : `New Homework: ${subject}`;
        const notificationBody = description;
        await messaging.sendEachForMulticast({
            tokens: allTokens,
            notification: {
                title: notificationTitle,
                body: notificationBody,
            },
            data: {
                type: "homework",
            },
        });
        console.log(`Notified ${allTokens.length} devices of new homework in ${className}-${section}`);
    }
    catch (error) {
        console.error("Error notifying parents for new homework:", error);
    }
});
export const onAdminTrackingAlert = onDocumentCreated({
    document: "admin_notifications/{docId}",
    region: "asia-southeast1",
}, async (event) => {
    if (!(await serviceIsOn()))
        return; // paused school: no pushes (license.ts)
    const snap = event.data;
    if (!snap)
        return;
    const data = snap.data();
    if (data.type !== 'tracking_toggled')
        return;
    const driverName = data.driverName || 'Driver';
    // Read aloud on the admin's phone: the bus's number, not its record ID.
    const busId = data.busNumber || data.busId || 'A Bus';
    const started = data.started;
    try {
        await messaging.send({
            topic: 'admin_alerts',
            data: {
                type: 'admin_voice_alert',
                driverName: String(driverName),
                busId: String(busId),
                started: String(started)
            },
            android: {
                priority: 'high',
                ttl: 0,
            },
            apns: {
                headers: { "apns-priority": "10" },
                payload: {
                    aps: {
                        contentAvailable: true,
                    }
                }
            }
        });
        logger.info('Admin TTS alert sent', { busId, started });
    }
    catch (e) {
        logger.error('Failed to send admin TTS alert', { error: String(e) });
    }
});
// ─── Helpers ────────────────────────────────────────────────────────────────
/** Haversine distance between two GPS points (lat/lon as numbers), returns km */
function haversineKmCoords(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
/** Max radius (km) to consider a scan "at school" */
const SCHOOL_RADIUS_KM = 0.15; // 150 metres
async function findStudentDocById(studentId) {
    const direct = await firestore.collection(STUDENTS_COLLECTION).doc(studentId).get();
    if (direct.exists)
        return direct;
    const byAdmission = await firestore.collection(STUDENTS_COLLECTION)
        .where("admissionNumber", "==", studentId).limit(1).get();
    if (!byAdmission.empty)
        return byAdmission.docs[0];
    const byRegistration = await firestore.collection(STUDENTS_COLLECTION)
        .where("registrationNumber", "==", studentId).limit(1).get();
    if (!byRegistration.empty)
        return byRegistration.docs[0];
    return undefined;
}
async function getParentFcmTokensList(parentId) {
    // Direct doc lookup
    const directDoc = await firestore.collection(PARENTS_COLLECTION).doc(parentId).get();
    if (directDoc.exists) {
        const tokens = directDoc.get("fcmTokens") || [];
        if (tokens.length > 0)
            return tokens;
    }
    // Fallback field search
    for (const field of ["id", "parentId", "parentIdNumber", "userId"]) {
        const snap = await firestore.collection(PARENTS_COLLECTION)
            .where(field, "==", parentId).limit(5).get();
        if (!snap.empty) {
            const allTokens = [];
            snap.docs.forEach(d => {
                const t = d.get("fcmTokens") || [];
                allTokens.push(...t);
            });
            if (allTokens.length > 0)
                return allTokens;
        }
    }
    return [];
}
function getISTTimeString() {
    const now = new Date();
    const timeOptions = {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    };
    return now.toLocaleTimeString("en-US", timeOptions);
}
// ─── Notify Parent on Attendance Scan ───────────────────────────────────────
// Scenario 1: Morning + scanned at school  → "reached the school"
// Scenario 2: Morning + scanned elsewhere  → "boarded the school bus"
// Scenario 3: Evening + scanned at school  → "boarded school bus from school"
// Scenario 4: Emergency pickup             → handled by separate trigger below
export const notifyParentOnScan = onDocumentCreated({
    document: "attendanceScans/{docId}",
    region: "asia-southeast1",
}, async (event) => {
    if (!(await serviceIsOn()))
        return; // paused school: no pushes (license.ts)
    const data = event.data?.data();
    if (!data)
        return;
    const { studentId, busId, tripType, latitude, longitude } = data;
    if (!studentId)
        return;
    try {
        const studentDoc = await findStudentDocById(String(studentId));
        if (!studentDoc) {
            logger.warn("notifyParentOnScan: student not found", { studentId });
            return;
        }
        // Daily attendance summary (one doc per day; the raw scan expires in 24h).
        await recordDailyAttendance(studentDoc, data);
        const parentId = studentDoc.get("parentId") || studentDoc.get("parentID");
        if (!parentId)
            return;
        const fcmTokens = await getParentFcmTokensList(String(parentId));
        if (fcmTokens.length === 0) {
            logger.info("notifyParentOnScan: no FCM tokens for parent", { parentId });
            return;
        }
        const studentName = studentDoc.get("studentFullName") ||
            studentDoc.get("name") ||
            "Your child";
        const timeString = getISTTimeString();
        // Determine if scan is at school location
        const lat = typeof latitude === "number" ? latitude : parseFloat(String(latitude ?? ""));
        const lng = typeof longitude === "number" ? longitude : parseFloat(String(longitude ?? ""));
        const school = await loadSchoolProfile();
        const isAtSchool = !isNaN(lat) &&
            !isNaN(lng) &&
            school.location !== null &&
            haversineKmCoords(lat, lng, school.location.lat, school.location.lng) <= SCHOOL_RADIUS_KM;
        const trip = String(tripType ?? "morning").toLowerCase();
        let title;
        let body;
        if (trip === "morning") {
            if (isAtSchool) {
                // Scenario 1 – morning, at school
                title = "✅ Child Reached School";
                body = `${studentName} has reached the school safely at ${timeString}.`;
            }
            else {
                // Scenario 2 – morning, at bus stop / in transit
                title = "🚌 Child Boarded School Bus";
                body = `${studentName} has boarded the school bus at ${timeString}. On the way to school!`;
            }
        }
        else {
            if (isAtSchool) {
                // Scenario 3 – evening, at school (being sent home)
                title = "🚌 Child Boarded Bus from School";
                body = `${studentName} has boarded the school bus from school at ${timeString}. On the way home!`;
            }
            else {
                // Evening scan not at school (e.g. guest scan on another bus)
                title = "🚌 Child Scanned in Evening";
                body = `${studentName} was scanned at ${timeString} during the evening trip.`;
            }
        }
        await messaging.sendEachForMulticast({
            tokens: fcmTokens,
            notification: { title, body },
            data: {
                type: "attendance_scan",
                studentId: String(studentId),
                tripType: trip,
            },
            android: { priority: "high" },
        });
        logger.info("notifyParentOnScan: sent", { parentId, studentId, trip, isAtSchool });
    }
    catch (error) {
        logger.error("notifyParentOnScan: error", { error: String(error) });
    }
});
// ─── Notify Parent on Emergency Pickup ──────────────────────────────────────
// Scenario 4: A new document in 'pickups' → notify each student's parent
export const notifyParentOnEmergencyPickup = onDocumentCreated({
    document: "pickups/{docId}",
    region: "asia-southeast1",
}, async (event) => {
    if (!(await serviceIsOn()))
        return; // paused school: no pushes (license.ts)
    const data = event.data?.data();
    if (!data)
        return;
    const { pickedUpBy, students } = data;
    if (!students || students.length === 0)
        return;
    // With the parent's own passcode (pickupCodes.ts): one message, to the parent who made it.
    if (data.verifiedBy === "passcode" && data.parentDocId) {
        const tokens = [...(await tokensForParentIds(new Set([String(data.parentDocId)]))).keys()];
        if (tokens.length === 0)
            return;
        const names = joinNames(students.map((s) => s.name || "Your child"));
        await messaging.sendEachForMulticast({
            tokens,
            notification: {
                title: "Pickup passcode used",
                body: `${names} left school with ${pickedUpBy?.name || "someone"} (${pickedUpBy?.relation || "family"}) at ${getISTTimeString()}. If this is wrong, call the school now.`,
            },
            data: { type: "emergency_pickup", studentId: String(students[0].id ?? ""), verifiedBy: "passcode" },
            android: { priority: "high" },
        });
        return;
    }
    const pickupPersonName = pickedUpBy?.name || "someone";
    const relation = pickedUpBy?.relation || "a family member";
    const timeString = getISTTimeString();
    for (const s of students) {
        const studentId = s.id?.toString() || s.registrationNumber?.toString();
        const studentDisplayName = s.name || "Your child";
        if (!studentId)
            continue;
        try {
            const studentDoc = await findStudentDocById(studentId);
            const parentId = studentDoc?.get("parentId") || studentDoc?.get("parentID");
            if (!parentId) {
                logger.warn("notifyParentOnEmergencyPickup: no parentId for student", { studentId });
                continue;
            }
            const fcmTokens = await getParentFcmTokensList(String(parentId));
            if (fcmTokens.length === 0)
                continue;
            const studentName = studentDoc?.get("studentFullName") ||
                studentDoc?.get("name") ||
                studentDisplayName;
            const title = "⚠️ Emergency Pickup Alert";
            const body = `${studentName} has been picked up by ${pickupPersonName} (${relation}) at ${timeString}. Please verify if needed.`;
            await messaging.sendEachForMulticast({
                tokens: fcmTokens,
                notification: { title, body },
                data: {
                    type: "emergency_pickup",
                    studentId: String(studentId),
                },
                android: { priority: "high" },
            });
            logger.info("notifyParentOnEmergencyPickup: sent", { parentId, studentId });
        }
        catch (error) {
            logger.error("notifyParentOnEmergencyPickup: error for student", { studentId, error: String(error) });
        }
    }
});
export const onAdminAlertCreated = onDocumentCreated({
    document: "adminAlerts/{alertId}",
    region: "asia-southeast1",
}, async (event) => {
    if (!(await serviceIsOn()))
        return; // paused school: no pushes (license.ts)
    const snap = event.data;
    if (!snap)
        return;
    const data = snap.data();
    if (data.type !== "wrong_bus_boarding")
        return;
    try {
        await messaging.send(buildWrongBusPush(event.params.alertId, data, Date.now()));
        logger.info("Sent FCM admin alert", { alertId: event.params.alertId });
    }
    catch (error) {
        logger.error("Failed to send FCM admin alert", { error: String(error) });
    }
});
