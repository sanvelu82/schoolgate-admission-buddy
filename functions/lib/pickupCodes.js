// One-time pickup passcodes (rules in pickupCodeLogic.ts).
//
//   parentPickupCode → the parent's app: create / cancel / status of the own passcode.
//   officePickupCode → the pickup page: check a passcode, then confirm the pickup with it.
//
// pickupCodes/{parent record id} holds only a peppered hash of the passcode, and one
// document per parent: a new passcode replaces the old one. Confirming checks everything
// again and saves the pickup in the same transaction, so a passcode can never work twice.
import { randomUUID } from "crypto";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { APP_PIN_PEPPER, childStudents } from "./appAuth.js";
import { generateResetCode, hashSecret, verifySecret } from "./appAuthLogic.js";
import { assertServiceOn } from "./license.js";
import { requireOffice } from "./officeAuth.js";
import { PICKUP_CODES, PICKUP_CODE_GUARD, PICKUP_CODE_KEEP_MS, PICKUP_CODE_TTL_MS, PICKUP_MAX_WRONG, PICKUP_RELATIONS, afterWrongCode, cleanStudentIds, cleanVisitorName, isPickupCode, nextCreateCount, pickupCodeState, readPickupGuard, } from "./pickupCodeLogic.js";
const REGION = "asia-southeast1";
const db = () => getFirestore();
function studentName(s) {
    return String(s?.get("studentFullName") ?? s?.get("studentName") ?? s?.get("name") ?? "").trim() || "Student";
}
/** The parent's children as the school's records say now, not as the phone or token says. */
async function childrenOf(parentId) {
    const ref = db().collection("parents").doc(parentId);
    const snap = await ref.get();
    return snap.exists ? childStudents({ kind: "parents", ref, data: snap.data() ?? {} }) : [];
}
export const parentPickupCode = onCall({ region: REGION, secrets: [APP_PIN_PEPPER], maxInstances: 10, timeoutSeconds: 30 }, async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    const token = request.auth?.token;
    const parentId = token?.docId;
    if (token?.kind !== "parents" || typeof parentId !== "string" || !/^[^/]{1,128}$/.test(parentId)) {
        throw new HttpsError("permission-denied", "Please sign in again as a parent.");
    }
    if (token.mustSetPin === true)
        throw new HttpsError("failed-precondition", "Choose your new PIN first.");
    const ref = db().collection(PICKUP_CODES).doc(parentId);
    const action = request.data?.action;
    if (action === "status" || action === "cancel") {
        const d = (await ref.get()).data();
        if (!d)
            return { state: "none" };
        if (action === "cancel" && pickupCodeState(d, Date.now()) === "active") {
            // In a transaction: the office may be confirming this very moment.
            return db().runTransaction(async (tx) => {
                const now = (await tx.get(ref)).data() ?? {};
                const state = pickupCodeState(now, Date.now());
                if (state === "active")
                    tx.update(ref, { cancelled: true });
                return { state: state === "active" ? "cancelled" : state, codeId: now.codeId, usedAtMs: now.usedAtMs ?? 0 };
            });
        }
        return { state: pickupCodeState(d, Date.now()), codeId: d.codeId, usedAtMs: d.usedAtMs ?? 0 };
    }
    if (action !== "create")
        throw new HttpsError("invalid-argument", "Unknown request.");
    const visitorName = cleanVisitorName(request.data?.visitorName);
    if (!visitorName)
        throw new HttpsError("invalid-argument", "Enter the name of the person who is coming.");
    const relation = request.data?.relation;
    if (!PICKUP_RELATIONS.includes(relation))
        throw new HttpsError("invalid-argument", "Choose who they are to your child.");
    const studentIds = cleanStudentIds(request.data?.studentIds);
    if (!studentIds)
        throw new HttpsError("invalid-argument", "Choose at least one child.");
    const children = await childrenOf(parentId);
    const familyIds = children.map((c) => c.id);
    if (!studentIds.every((id) => familyIds.includes(id))) {
        throw new HttpsError("permission-denied", "This child is not linked to your account. Please contact the school office.");
    }
    const code = generateResetCode();
    const codeHash = hashSecret(code, APP_PIN_PEPPER.value());
    const codeId = randomUUID();
    const nowMs = Date.now();
    const expiresAtMs = nowMs + PICKUP_CODE_TTL_MS;
    await db().runTransaction(async (tx) => {
        const { allowed, ...counter } = nextCreateCount((await tx.get(ref)).data(), nowMs);
        if (!allowed)
            throw new HttpsError("resource-exhausted", "You made many passcodes. Please try again in an hour.");
        tx.set(ref, { codeId, codeHash, studentIds, familyIds, visitorName, relation, createdAtMs: nowMs, expiresAtMs, usedAtMs: 0, cancelled: false, ...counter });
    });
    logger.info("parentPickupCode: created", { parentId, children: studentIds.length });
    return { state: "active", code, codeId, createdAtMs: nowMs, expiresAtMs };
});
export const officePickupCode = onCall({ region: REGION, secrets: [APP_PIN_PEPPER], maxInstances: 5, timeoutSeconds: 30 }, async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    requireOffice(request);
    const action = request.data?.action;
    if (action !== "check" && action !== "confirm")
        throw new HttpsError("invalid-argument", "Unknown request.");
    const code = request.data?.code;
    if (!isPickupCode(code))
        throw new HttpsError("invalid-argument", "The passcode has 6 digits.");
    const scanned = cleanStudentIds(request.data?.studentIds);
    if (!scanned)
        throw new HttpsError("invalid-argument", "Scan the student cards first.");
    const found = await db().collection(PICKUP_CODES).where("familyIds", "array-contains-any", scanned).limit(20).get();
    const families = found.docs.filter((d) => d.get("cancelled") !== true);
    if (families.length === 0)
        return { ok: false, reason: "none" };
    const [kids, students] = await Promise.all([
        Promise.all(families.map((f) => childrenOf(f.id))),
        db().getAll(...scanned.map((id) => db().collection("students").doc(id))),
    ]);
    const nameOf = new Map([...kids.flat(), ...students].filter((s) => s.exists).map((s) => [s.id, studentName(s)]));
    const names = (ids) => ids.map((id) => nameOf.get(id) ?? "Student");
    const pepper = APP_PIN_PEPPER.value();
    return db().runTransaction(async (tx) => {
        const nowMs = Date.now();
        const guardRefs = families.map((f) => db().collection(PICKUP_CODE_GUARD).doc(f.id));
        const snaps = await tx.getAll(...families.map((f) => f.ref), ...guardRefs);
        const codes = snaps.slice(0, families.length);
        const guards = snaps.slice(families.length).map((g) => readPickupGuard(g.data(), nowMs));
        const lockedUntil = Math.max(...guards.map((g) => g.lockedUntilMs));
        if (lockedUntil > nowMs)
            return { ok: false, reason: "locked", retryAfterMs: lockedUntil - nowMs };
        const i = codes.findIndex((c) => c.exists && c.get("cancelled") !== true && verifySecret(code, c.get("codeHash"), pepper));
        if (i < 0) {
            // Counts against every family scanned, so scanning more cards gives no extra guesses.
            const next = guards.map((g) => afterWrongCode(g, nowMs));
            next.forEach((g, k) => tx.set(guardRefs[k], { ...g, updatedAtMs: nowMs }));
            const locked = Math.max(...next.map((g) => g.lockedUntilMs));
            if (locked > nowMs)
                return { ok: false, reason: "locked", retryAfterMs: locked - nowMs };
            return { ok: false, reason: "wrong", triesLeft: PICKUP_MAX_WRONG - Math.max(...next.map((g) => g.fails)) };
        }
        const d = codes[i].data() ?? {};
        const state = pickupCodeState(d, nowMs);
        if (state === "used")
            return { ok: false, reason: "used", atMs: Number(d.usedAtMs) };
        if (state !== "active")
            return { ok: false, reason: "expired", atMs: Number(d.expiresAtMs) };
        // Chosen by the parent AND still that parent's child today.
        const current = new Set(kids[i].map((k) => k.id));
        const covered = d.studentIds.filter((id) => current.has(id));
        const others = scanned.filter((id) => !covered.includes(id));
        if (others.length)
            return { ok: false, reason: "other-child", coveredNames: names(covered), studentIds: others, names: names(others) };
        if (action === "confirm") {
            const byId = new Map(students.map((s) => [s.id, s]));
            const pickup = db().collection("pickups").doc();
            tx.create(pickup, {
                parentIdNumber: String(byId.get(scanned[0])?.get("parentIdNumber") ?? ""),
                parentDocId: codes[i].id,
                students: scanned.map((id) => ({
                    id,
                    name: nameOf.get(id) ?? "Student",
                    registrationNumber: String(byId.get(id)?.get("registrationNumber") || byId.get(id)?.get("admissionNumber") || ""),
                })),
                pickedUpBy: { name: d.visitorName, relation: d.relation, informedToParent: true },
                verifiedBy: "passcode",
                createdAt: Timestamp.fromMillis(nowMs),
            });
            tx.update(codes[i].ref, { usedAtMs: nowMs, pickupId: pickup.id });
            tx.delete(guardRefs[i]);
            logger.info("officePickupCode: pickup confirmed", { pickupId: pickup.id, students: scanned.length });
        }
        return {
            ok: true,
            visitorName: String(d.visitorName),
            relation: String(d.relation),
            createdAtMs: Number(d.createdAtMs),
            notScanned: names(covered.filter((id) => !scanned.includes(id))),
        };
    });
});
/** Part of the nightly purge (homework.ts): finished passcodes and old wrong-try counters. */
export async function purgePickupCodes() {
    const before = Date.now() - PICKUP_CODE_KEEP_MS;
    let deleted = 0;
    for (const [name, field] of [[PICKUP_CODES, "expiresAtMs"], [PICKUP_CODE_GUARD, "updatedAtMs"]]) {
        for (;;) {
            const snap = await db().collection(name).where(field, "<", before).limit(400).get();
            if (snap.empty)
                break;
            const batch = db().batch();
            snap.docs.forEach((d) => batch.delete(d.ref));
            await batch.commit();
            deleted += snap.size;
            if (snap.size < 400)
                break;
        }
    }
    return deleted;
}
