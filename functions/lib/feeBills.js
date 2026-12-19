// Fee bill edit / delete protected by an emailed one-time password.
//
// Flow:
//   1. requestFeeBillOtp   → makes a 6-digit OTP, stores only its salted hash,
//                            emails it to the school account (valid 60 s).
//   2. confirmFeeBillChange → verifies the OTP and, in the SAME Firestore
//                            transaction, applies the edit or delete, writes an
//                            audit record with the old values, and recalculates
//                            the stored balances of the student's later bills.
//
// Bills are grouped by academic year (`academicYear`, see academicYearLogic.ts):
// recalculation only touches bills of the changed bill's year. If that year is
// already closed (the student was promoted), the amount carried into the
// current year (`oldBalance`) is corrected by the same difference.
//
// Deleted bills are removed from `feeBills` (so every balance — website and
// mobile app, including older app versions — updates immediately) and a full
// copy is kept in `feeBillAudit`.
import * as crypto from "crypto";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import nodemailer from "nodemailer";
import { OTP_MAX_ATTEMPTS, OTP_TTL_MS, billNumberKey, checkOtpSendRate, duesBefore, generateOtp, hashOtp, onlyChanged, otpMatches, recalcBillsFrom, studentFeeSplit, toAmount, validateBillEdit, } from "./feeLogic.js";
import { LEAVING_STUDENTS_COLLECTION, feeYearKey, oldBalanceAfterClosedBillChange } from "./academicYearLogic.js";
import { FEE_OTP_EMAIL_PARAM, loadSchoolProfile } from "./schoolProfile.js";
import { maskEmail } from "./schoolProfileLogic.js";
import { assertServiceOn } from "./license.js";
import { requireOffice } from "./officeAuth.js";
// Set with: npx firebase-tools functions:secrets:set FEE_OTP_GMAIL_USER (etc.)
const GMAIL_USER = defineSecret("FEE_OTP_GMAIL_USER");
const GMAIL_APP_PASSWORD = defineSecret("FEE_OTP_GMAIL_APP_PASSWORD");
// The OTP goes to the FEE_OTP_EMAIL param (functions/.env.<projectId>), not to the
// person asking, so the office owner approves every bill change.
const REGION = "asia-southeast1";
const BILLS = "feeBills";
const BILL_NUMBERS = "feeBillNumbers";
const OTPS = "feeBillOtps";
const OTP_RATE = "feeBillOtpRate";
const AUDIT = "feeBillAudit";
const STUDENTS = "students";
function parseAction(value) {
    if (value === "edit" || value === "delete")
        return value;
    throw new HttpsError("invalid-argument", "Action must be 'edit' or 'delete'.");
}
function parseId(value, label) {
    if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
        throw new HttpsError("invalid-argument", `Invalid ${label}.`);
    }
    return value;
}
function cleanActor(value) {
    return String(value ?? "").trim().slice(0, 80) || "Unknown staff";
}
function formatBillNo(n) {
    return n === undefined || n === null || n === "" ? "N/A" : `BL-${String(n).padStart(4, "0")}`;
}
function rupees(n) {
    return `Rs. ${Number(n || 0).toLocaleString("en-IN")}`;
}
function createdAtMs(data) {
    const ts = data?.createdAt;
    return ts?.toMillis?.() ?? 0;
}
function toBalanceBill(snap) {
    const d = snap.data() ?? {};
    return {
        id: snap.id,
        createdAtMs: createdAtMs(d),
        academicPaid: d.academicPaid,
        busPaid: d.busPaid,
        academicDue: d.academicDue,
        busDue: d.busDue,
        totalDue: d.totalDue,
        balanceAmount: d.balanceAmount,
    };
}
// ─── 1. Send OTP ─────────────────────────────────────────────────────────────
export const requestFeeBillOtp = onCall({ region: REGION, secrets: [GMAIL_USER, GMAIL_APP_PASSWORD], maxInstances: 3 }, async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    requireOffice(request);
    const data = (request.data ?? {});
    const billId = parseId(data.billId, "bill id");
    const action = parseAction(data.action);
    const actor = cleanActor(data.actor);
    const db = getFirestore();
    const billSnap = await db.collection(BILLS).doc(billId).get();
    if (!billSnap.exists)
        throw new HttpsError("not-found", "Bill not found. It may already have been deleted.");
    const bill = billSnap.data();
    // One mailbox receives every OTP, so the send limit is global.
    const now = Date.now();
    await db.runTransaction(async (tx) => {
        const rateRef = db.collection(OTP_RATE).doc("global");
        const rateSnap = await tx.get(rateRef);
        const result = checkOtpSendRate(rateSnap.get("sendsMs") ?? [], now);
        if (!result.ok)
            throw new HttpsError("resource-exhausted", result.message);
        tx.set(rateRef, { sendsMs: result.sends, updatedAt: FieldValue.serverTimestamp() });
    });
    // A new OTP replaces any earlier unused one for the same bill.
    const pending = await db.collection(OTPS).where("billId", "==", billId).where("used", "==", false).get();
    const batch = db.batch();
    pending.docs.forEach((d) => batch.update(d.ref, { used: true, supersededAt: FieldValue.serverTimestamp() }));
    const otp = generateOtp();
    const salt = crypto.randomBytes(16).toString("hex");
    const otpRef = db.collection(OTPS).doc();
    const expiresAtMs = now + OTP_TTL_MS;
    batch.set(otpRef, {
        hash: hashOtp(otp, salt),
        salt,
        billId,
        action,
        attempts: 0,
        used: false,
        expiresAtMs,
        requestedBy: actor,
        createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    const verb = action === "edit" ? "EDIT" : "DELETE";
    const summary = `${verb} fee bill ${formatBillNo(bill.billNumber)}\n` +
        `Student: ${bill.studentName ?? ""} (${bill.regNo ?? ""})\n` +
        `Amount on bill: ${rupees(bill.totalPaid)}\n` +
        `Requested by: ${actor}`;
    const otpRecipient = FEE_OTP_EMAIL_PARAM.value().trim();
    const school = await loadSchoolProfile();
    try {
        const transporter = nodemailer.createTransport({
            service: "gmail",
            // Google shows App Passwords as "abcd efgh ijkl mnop"; the spaces aren't part of the code.
            auth: { user: GMAIL_USER.value().trim(), pass: GMAIL_APP_PASSWORD.value().replace(/\s+/g, "") },
        });
        await transporter.sendMail({
            // Shown as a no-reply sender; replies are not monitored.
            from: `"${school.shortName} OTP (No Reply)" <${GMAIL_USER.value()}>`,
            to: otpRecipient,
            subject: `OTP ${otp} to ${verb.toLowerCase()} bill ${formatBillNo(bill.billNumber)}`,
            text: `Your one-time password is: ${otp}\n\n` +
                `It is valid for 60 seconds and only for this request:\n\n${summary}\n\n` +
                `If you did not expect this, do not share the code.\n\n` +
                `This is an automated message. Please do not reply.`,
        });
    }
    catch (error) {
        logger.error("Fee OTP email failed", { error: String(error) });
        await otpRef.update({ used: true, sendFailed: true });
        throw new HttpsError("unavailable", "Could not send the OTP email. Check the Gmail secrets and try again.");
    }
    logger.info("Fee OTP sent", { billId, action, actor });
    return { otpId: otpRef.id, ttlSeconds: OTP_TTL_MS / 1000, sentTo: maskEmail(otpRecipient) };
});
export const confirmFeeBillChange = onCall({ region: REGION, maxInstances: 3 }, async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    requireOffice(request);
    const data = (request.data ?? {});
    const otpId = parseId(data.otpId, "OTP id");
    const billId = parseId(data.billId, "bill id");
    const action = parseAction(data.action);
    const actor = cleanActor(data.actor);
    const otp = String(data.otp ?? "").trim();
    const reason = String(data.reason ?? "").trim().slice(0, 300);
    let edit = null;
    if (action === "edit") {
        try {
            edit = validateBillEdit(data.changes);
        }
        catch (e) {
            throw new HttpsError("invalid-argument", e.message);
        }
    }
    const db = getFirestore();
    const otpRef = db.collection(OTPS).doc(otpId);
    const billRef = db.collection(BILLS).doc(billId);
    // A wrong OTP must still record the failed attempt, so the transaction
    // returns a verdict instead of throwing for OTP problems. Any other error
    // (e.g. duplicate bill number) throws and rolls everything back, leaving
    // the OTP unused so staff can correct the form and retry within 60 s.
    const verdict = await db.runTransaction(async (tx) => {
        // ── reads ──
        const otpSnap = await tx.get(otpRef);
        const billSnap = await tx.get(billRef);
        if (!otpSnap.exists)
            return { ok: false, code: "not-found", message: "OTP not found. Request a new one." };
        const o = otpSnap.data();
        if (o.used)
            return { ok: false, code: "failed-precondition", message: "This OTP was already used or replaced. Request a new one." };
        if (o.billId !== billId || o.action !== action) {
            return { ok: false, code: "permission-denied", message: "This OTP was issued for a different bill or action." };
        }
        if (Date.now() > Number(o.expiresAtMs)) {
            tx.update(otpRef, { used: true, expiredAt: FieldValue.serverTimestamp() });
            return { ok: false, code: "deadline-exceeded", message: "OTP expired (60 seconds). Request a new one." };
        }
        if (!otpMatches(otp, String(o.salt), String(o.hash))) {
            const attempts = Number(o.attempts || 0) + 1;
            const left = OTP_MAX_ATTEMPTS - attempts;
            tx.update(otpRef, { attempts, ...(left <= 0 ? { used: true, lockedAt: FieldValue.serverTimestamp() } : {}) });
            return {
                ok: false,
                code: "permission-denied",
                message: left > 0 ? `Incorrect OTP. ${left} attempt(s) left.` : "Too many wrong attempts. Request a new OTP.",
            };
        }
        if (!billSnap.exists)
            throw new HttpsError("not-found", "Bill not found. It may already have been deleted.");
        const bill = billSnap.data();
        const regNo = String(bill.regNo ?? "");
        // Student (in school, or on the Ready to Leave list) + their bills of the
        // same academic year as this bill (bills may be stored under reg no or admission no).
        let student = null;
        let studentRef = null;
        if (regNo) {
            for (const col of [STUDENTS, LEAVING_STUDENTS_COLLECTION]) {
                const byReg = await tx.get(db.collection(col).where("registrationNumber", "==", regNo).limit(1));
                const byAdm = byReg.empty ? await tx.get(db.collection(col).where("admissionNumber", "==", regNo).limit(1)) : null;
                const hit = byReg.docs[0] ?? byAdm?.docs[0];
                if (hit) {
                    student = hit.data();
                    studentRef = hit.ref;
                    break;
                }
            }
        }
        const regKeys = Array.from(new Set([regNo, student?.registrationNumber, student?.admissionNumber].map((v) => String(v ?? "").trim()).filter(Boolean)));
        const billYear = feeYearKey(bill);
        const studentBillSnaps = regKeys.length
            ? (await tx.get(db.collection(BILLS).where("regNo", "in", regKeys))).docs.filter((d) => feeYearKey(d.data()) === billYear)
            : [billSnap];
        const billsBefore = studentBillSnaps.map(toBalanceBill);
        if (!billsBefore.some((b) => b.id === billId))
            billsBefore.push(toBalanceBill(billSnap));
        const target = billsBefore.find((b) => b.id === billId);
        // A bill of a year the student has already been promoted out of.
        const closedYear = !!student && feeYearKey(student) !== billYear;
        const fees = student && !closedYear ? studentFeeSplit(student) : null;
        const startDues = duesBefore(target, billsBefore, fees);
        // Closed year: what stayed unpaid was carried into the current old balance,
        // so a change to this bill changes that carried amount by the same difference.
        let oldBalanceFix = null;
        if (closedYear && student && studentRef) {
            const paidBefore = toAmount(bill.academicPaid) + toAmount(bill.busPaid);
            const paidAfter = edit ? edit.totalPaid : 0;
            const fix = oldBalanceAfterClosedBillChange(student, billYear, paidBefore, paidAfter);
            if (!fix.ok)
                throw new HttpsError("failed-precondition", fix.message);
            if (fix.delta !== 0) {
                const history = [...student.yearHistory];
                const last = history[history.length - 1];
                history[history.length - 1] = {
                    ...last,
                    academicPaid: Math.max(0, toAmount(last.academicPaid) - toAmount(bill.academicPaid) + (edit ? edit.academicPaid : 0)),
                    busPaid: Math.max(0, toAmount(last.busPaid) - toAmount(bill.busPaid) + (edit ? edit.busPaid : 0)),
                    pendingCarried: Math.max(0, toAmount(last.pendingCarried) + fix.delta),
                };
                oldBalanceFix = { before: toAmount(student.oldBalance), after: fix.oldBalance, delta: fix.delta, history };
            }
        }
        const oldKey = billNumberKey(bill.billNumber);
        const oldNumberRef = oldKey ? db.collection(BILL_NUMBERS).doc(oldKey) : null;
        const oldNumberSnap = oldNumberRef ? await tx.get(oldNumberRef) : null;
        let newKey = null;
        let newNumberRef = null;
        if (edit) {
            newKey = billNumberKey(edit.billNumber);
            if (newKey && newKey !== oldKey) {
                newNumberRef = db.collection(BILL_NUMBERS).doc(newKey);
                const reserved = await tx.get(newNumberRef);
                if (reserved.exists && reserved.get("billId") !== billId) {
                    throw new HttpsError("already-exists", `Bill number ${edit.billNumber} is already used by another bill.`);
                }
                // Older bills were saved before number reservations existed.
                const asNumber = Number(edit.billNumber);
                const candidates = [edit.billNumber];
                if (Number.isFinite(asNumber) && String(asNumber) === edit.billNumber)
                    candidates.push(asNumber);
                const legacy = await tx.get(db.collection(BILLS).where("billNumber", "in", candidates).limit(5));
                if (legacy.docs.some((d) => d.id !== billId)) {
                    throw new HttpsError("already-exists", `Bill number ${edit.billNumber} is already used by another bill.`);
                }
            }
        }
        // ── writes ──
        const auditRef = db.collection(AUDIT).doc();
        const oldValues = { ...bill };
        if (oldBalanceFix && studentRef) {
            tx.update(studentRef, {
                oldBalance: oldBalanceFix.after,
                yearHistory: oldBalanceFix.history,
                feeUpdatedAt: FieldValue.serverTimestamp(),
                feeUpdatedBy: actor,
            });
        }
        const oldBalanceAdjustment = oldBalanceFix
            ? { before: oldBalanceFix.before, after: oldBalanceFix.after, delta: oldBalanceFix.delta, billYear: billYear || null }
            : null;
        if (edit) {
            const billsAfter = billsBefore.map((b) => b.id === billId ? { ...b, academicPaid: edit.academicPaid, busPaid: edit.busPaid } : b);
            const snapshots = recalcBillsFrom(billsAfter, target, startDues);
            const own = snapshots.find((s) => s.id === billId);
            tx.update(billRef, {
                academicPaid: edit.academicPaid,
                busPaid: edit.busPaid,
                totalPaid: edit.totalPaid,
                billDate: edit.billDate,
                paymentMode: edit.paymentMode,
                notes: edit.notes,
                billNumber: edit.billNumber,
                academicDue: own.academicDue,
                busDue: own.busDue,
                totalDue: own.totalDue,
                balanceAmount: own.balanceAmount,
                updatedAt: FieldValue.serverTimestamp(),
                lastEditedBy: actor,
                lastEditedAt: FieldValue.serverTimestamp(),
                editCount: FieldValue.increment(1),
            });
            for (const s of onlyChanged(snapshots, billsBefore)) {
                if (s.id === billId)
                    continue;
                tx.update(db.collection(BILLS).doc(s.id), {
                    academicDue: s.academicDue, busDue: s.busDue, totalDue: s.totalDue, balanceAmount: s.balanceAmount,
                    updatedAt: FieldValue.serverTimestamp(),
                });
            }
            if (newNumberRef) {
                tx.set(newNumberRef, { billId, billNumber: edit.billNumber, createdAt: FieldValue.serverTimestamp() });
                if (oldNumberRef && oldNumberSnap?.exists && oldNumberSnap.get("billId") === billId)
                    tx.delete(oldNumberRef);
            }
            tx.set(auditRef, {
                action: "edit",
                billId,
                billNumber: bill.billNumber ?? null,
                regNo,
                studentName: bill.studentName ?? "",
                oldValues,
                newValues: edit,
                oldBalanceAdjustment,
                reason,
                performedBy: actor,
                otpId,
                performedAt: FieldValue.serverTimestamp(),
            });
        }
        else {
            const billsAfter = billsBefore.filter((b) => b.id !== billId);
            const snapshots = onlyChanged(recalcBillsFrom(billsAfter, target, startDues), billsBefore);
            for (const s of snapshots) {
                tx.update(db.collection(BILLS).doc(s.id), {
                    academicDue: s.academicDue, busDue: s.busDue, totalDue: s.totalDue, balanceAmount: s.balanceAmount,
                    updatedAt: FieldValue.serverTimestamp(),
                });
            }
            tx.delete(billRef);
            if (oldNumberRef && oldNumberSnap?.exists && oldNumberSnap.get("billId") === billId)
                tx.delete(oldNumberRef);
            tx.set(auditRef, {
                action: "delete",
                billId,
                billNumber: bill.billNumber ?? null,
                regNo,
                studentName: bill.studentName ?? "",
                oldValues,
                oldBalanceAdjustment,
                reason,
                performedBy: actor,
                otpId,
                performedAt: FieldValue.serverTimestamp(),
            });
        }
        tx.update(otpRef, { used: true, usedAt: FieldValue.serverTimestamp() });
        return { ok: true, billNumber: bill.billNumber };
    });
    if (!verdict.ok)
        throw new HttpsError(verdict.code, verdict.message);
    logger.info("Fee bill changed with OTP", { action, billId, actor });
    return { ok: true, action, billId };
});
