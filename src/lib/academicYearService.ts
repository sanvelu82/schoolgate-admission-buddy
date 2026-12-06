// Academic year, promotion, Ready to Leave list and stop-fee changes (website side).
// Rules and pure helpers: functions/src/academicYearLogic.ts (tested in src/test/academicYear.test.ts).
//
// Collections
//   app_settings/academicYear   { current, legacyLabel }            the year new admissions / bills go into
//   academicYears/{label}       fee rates the year was started with  (one doc per year)
//   promotionBatches/{id}       one per promoted class + section, with old values for undo
//   leavingStudents/{id}        student record moved out of `students` (same id) until the TC is issued
//
// Every write that must not half-happen runs in a Firestore transaction.

import {
  collection, doc, getDoc, getDocs, onSnapshot, query, where, limit, orderBy, runTransaction, writeBatch,
  serverTimestamp, deleteField, deleteDoc, type DocumentData, type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import { authService } from "./authService";
import { cleanupRemovedStudent } from "./firestoreService";
import { computeFeeTotals, readFeeDetails } from "./studentFeeEdit";
import {
  ACADEMIC_YEAR_SETTINGS_COLLECTION, ACADEMIC_YEAR_SETTINGS_DOC, ACADEMIC_YEARS_COLLECTION,
  LEAVING_STUDENTS_COLLECTION, PROMOTION_BATCHES_COLLECTION,
  currentYearKey, feeYearKey, isValidYearLabel, planPromotion, planStopFeeChange, studentRegKeys,
  type AcademicYearSettings, type ClassRate, type PromotionAction, type PromotionPlan, type PromotionStudent,
  type StopFeePlan, type StopFeeStudent, type YearBill,
} from "../../functions/src/academicYearLogic";

export * from "../../functions/src/academicYearLogic";

const STUDENTS = "students";
const BILLS = "feeBills";
const FEE_STRUCTURE = "feeStructure";
const STOPS = "busStops";
const FEE_AUDIT = "studentFeeAudit";

/** Most students one promotion may move (keeps each transaction well inside Firestore limits). */
export const MAX_STUDENTS_PER_PROMOTION = 150;

/** Fields added to a student when moved to the Ready to Leave list (removed again on restore). */
export const LEAVING_FIELDS = ["leavingYearLabel", "leftFromClass", "leftFromSection", "leavingReason", "leftAt", "leftBy"] as const;

export function currentActor(): string {
  const u = authService.getUser();
  return u ? `${u.displayName} (${u.email})` : "Unknown staff";
}

const settingsRef = () => doc(db, ACADEMIC_YEAR_SETTINGS_COLLECTION, ACADEMIC_YEAR_SETTINGS_DOC);

// ─── Settings ───────────────────────────────────────────────────────────────

export function subscribeAcademicYearSettings(
  callback: (settings: AcademicYearSettings | null) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return onSnapshot(
    settingsRef(),
    (snap) => callback(snap.exists() ? (snap.data() as AcademicYearSettings) : null),
    (error) => {
      console.error("[subscribeAcademicYearSettings] failed", error);
      onError?.(error);
    },
  );
}

export async function getAcademicYearSettings(): Promise<AcademicYearSettings | null> {
  const snap = await getDoc(settingsRef());
  return snap.exists() ? (snap.data() as AcademicYearSettings) : null;
}

// ─── Start a new academic year (fee rates) ──────────────────────────────────

export interface StartYearInput {
  /** Label of the year that ends (used for students/bills without a year the first time). */
  fromLabel: string;
  toYear: string;
  /** Rate for every class, by class name. */
  classRates: Record<string, ClassRate>;
  /** New bus fee for each stop whose fee changes, by stop id. */
  stopFees: Record<string, number>;
  /** Existing feeStructure doc ids by class (all of them are updated so lookups agree). */
  structureIdsByClass: Record<string, string[]>;
}

/**
 * Save the new year's fee rates and make it the current year. From now on new
 * admissions use these rates and join `toYear`; students are moved into it
 * class by class with promoteStudents(). Students not promoted yet keep their
 * fee. Saving again for the current year just updates the rates.
 */
export async function startAcademicYear(input: StartYearInput): Promise<void> {
  if (!isValidYearLabel(input.toYear) || !isValidYearLabel(input.fromLabel)) throw new Error("Enter valid academic years, e.g. 2027-28.");
  if (input.fromLabel >= input.toYear) throw new Error("The new year must come after the current one.");
  const actor = currentActor();

  await runTransaction(db, async (tx) => {
    const sSnap = await tx.get(settingsRef());
    const settings = (sSnap.exists() ? sSnap.data() : {}) as AcademicYearSettings;
    const current = currentYearKey(settings);
    if (current && current > input.toYear) throw new Error(`The current year is already ${current}.`);
    const firstStart = !current;

    for (const [grade, rate] of Object.entries(input.classRates)) {
      const data = { grade, academicFee: rate.academicFee, additionalFees: rate.additionalFees, updatedAt: serverTimestamp() };
      const ids = input.structureIdsByClass[grade] ?? [];
      if (ids.length) ids.forEach((id) => tx.set(doc(db, FEE_STRUCTURE, id), data, { merge: true }));
      else tx.set(doc(collection(db, FEE_STRUCTURE)), { ...data, stopFees: [] });
    }
    for (const [stopId, fee] of Object.entries(input.stopFees)) {
      tx.update(doc(db, STOPS, stopId), { busFee: fee });
    }
    tx.set(
      doc(db, ACADEMIC_YEARS_COLLECTION, input.toYear),
      {
        label: input.toYear,
        fromLabel: input.fromLabel,
        classRates: input.classRates,
        stopFeesChanged: input.stopFees,
        ...(current === input.toYear ? { ratesUpdatedAt: serverTimestamp(), ratesUpdatedBy: actor } : { startedAt: serverTimestamp(), startedBy: actor }),
      },
      { merge: true },
    );
    tx.set(
      settingsRef(),
      {
        current: input.toYear,
        ...(firstStart && !settings.legacyLabel ? { legacyLabel: input.fromLabel } : {}),
        updatedAt: serverTimestamp(),
        updatedBy: actor,
      },
      { merge: true },
    );
  });
}

// ─── Bills of a set of students (fresh from the server) ─────────────────────

async function fetchBillsForStudents(students: PromotionStudent[]): Promise<YearBill[]> {
  const keys = [...new Set(students.flatMap((s) => studentRegKeys(s)))];
  const out: YearBill[] = [];
  for (let i = 0; i < keys.length; i += 30) {
    const snap = await getDocs(query(collection(db, BILLS), where("regNo", "in", keys.slice(i, i + 30))));
    snap.docs.forEach((d) => out.push(d.data() as YearBill));
  }
  return out;
}

// ─── Promotion ──────────────────────────────────────────────────────────────

export interface PromotionChoice {
  studentId: string;
  action: PromotionAction;
  toClass: string;
  toSection: string;
  /** Label of the year being closed for this student. */
  fromLabel: string;
  rate: ClassRate | null;
  stopFee: number | null;
  /** What the office reviewed; if the fresh figures differ, nothing is saved. */
  expectedOldBalance: number;
  /** For leave / remove: "Completed V" or "Left school". */
  leavingReason?: string;
}

export interface PromoteInput {
  fromClass: string;
  fromSection: string;
  toYear: string;
  keepScholarship: boolean;
  keepRte: boolean;
  choices: PromotionChoice[];
}

export interface PromoteResult {
  batchId: string;
  promoted: number;
  repeated: number;
  leaving: number;
  removed: number;
  removeFailed: string[];
}

export class PromotionChangedError extends Error {
  constructor(names: string[]) {
    super(`Fees changed while you were reviewing (${names.slice(0, 5).join(", ")}${names.length > 5 ? " …" : ""}). The list has been refreshed; check it and confirm again.`);
    this.name = "PromotionChangedError";
  }
}

/**
 * Promote / keep back / send to the Ready to Leave list one class + section,
 * all or nothing. Student records and their bills are re-read on the server
 * side of the transaction, so a payment saved while the office was reviewing
 * is never lost (Collect Fee touches the student record in its own
 * transaction, which makes this one retry). Students picked for "Remove now"
 * are deleted after the move succeeds.
 */
export async function promoteStudents(input: PromoteInput): Promise<PromoteResult> {
  if (!isValidYearLabel(input.toYear)) throw new Error("The new academic year is not valid.");
  if (input.choices.length === 0) throw new Error("No students selected.");
  if (input.choices.length > MAX_STUDENTS_PER_PROMOTION) throw new Error(`Promote at most ${MAX_STUDENTS_PER_PROMOTION} students at a time.`);
  const actor = currentActor();
  const batchRef = doc(collection(db, PROMOTION_BATCHES_COLLECTION));
  const nowIso = new Date().toISOString();

  const result = await runTransaction(db, async (tx) => {
    const refs = input.choices.map((c) => doc(db, STUDENTS, c.studentId));
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    const missing = refs.filter((_, i) => !snaps[i].exists()).map((r) => r.id);
    if (missing.length) throw new PromotionChangedError(missing);
    const students = snaps.map((s) => ({ id: s.id, ...(s.data() as DocumentData) }) as PromotionStudent);
    // Not a transactional read, but any bill saved after it also writes the
    // student record (see saveFeeBill), which forces this transaction to retry.
    const bills = await fetchBillsForStudents(students);

    const plans: { plan: PromotionPlan; student: PromotionStudent; choice: PromotionChoice }[] = [];
    const changed: string[] = [];
    input.choices.forEach((choice, i) => {
      const student = students[i];
      const plan = planPromotion(student, bills, {
        action: choice.action,
        toClass: choice.toClass,
        toSection: choice.toSection,
        fromLabel: choice.fromLabel,
        toYear: input.toYear,
        rate: choice.rate,
        stopFee: choice.stopFee,
        keepScholarship: input.keepScholarship,
        keepRte: input.keepRte,
        batchId: batchRef.id,
        nowIso,
      });
      if (plan.error) throw new Error(`${String(student.studentFullName ?? student.id)}: ${plan.error}`);
      if (plan.pending.totalPending !== choice.expectedOldBalance) changed.push(String(student.studentFullName ?? student.id));
      plans.push({ plan, student, choice });
    });
    if (changed.length) throw new PromotionChangedError(changed);

    const counts = { promoted: 0, repeated: 0, leaving: 0, removed: 0 };
    for (const { plan, student, choice } of plans) {
      const ref = doc(db, STUDENTS, student.id);
      if (plan.action === "promote" || plan.action === "repeat") {
        tx.update(ref, { ...plan.update, promotedAt: serverTimestamp() });
        counts[plan.action === "promote" ? "promoted" : "repeated"]++;
      } else {
        const { id: _id, ...data } = student as PromotionStudent & Record<string, unknown>;
        tx.set(doc(db, LEAVING_STUDENTS_COLLECTION, student.id), {
          ...data,
          ...plan.update,
          leavingYearLabel: choice.fromLabel,
          leftFromClass: String(student.classApplyingFor ?? ""),
          leftFromSection: String(student.section ?? ""),
          leavingReason: choice.leavingReason || "Left school",
          leftAt: serverTimestamp(),
          leftBy: actor,
        });
        tx.delete(ref);
        counts[plan.action === "remove" ? "removed" : "leaving"]++;
      }
    }

    tx.set(batchRef, {
      fromClass: input.fromClass,
      fromSection: input.fromSection,
      toYear: input.toYear,
      keepScholarship: input.keepScholarship,
      keepRte: input.keepRte,
      counts,
      students: plans.map(({ plan, student, choice }) => ({
        id: student.id,
        name: String(student.studentFullName ?? ""),
        regNo: String(student.registrationNumber || student.admissionNumber || ""),
        action: plan.action,
        toClass: plan.update.classApplyingFor ?? null,
        toSection: plan.update.section ?? null,
        fromLabel: choice.fromLabel,
        pendingCarried: plan.pending.totalPending,
        before: plan.before,
      })),
      createdAt: serverTimestamp(),
      createdBy: actor,
      undone: false,
    });
    return { counts, removeIds: plans.filter((p) => p.plan.action === "remove").map((p) => p.student.id) };
  });

  // "Remove now": the record is already on the leaving list; delete it from there.
  const removeFailed: string[] = [];
  for (const id of result.removeIds) {
    try {
      await removeLeavingStudent(id);
    } catch (err) {
      console.error("[promoteStudents] remove failed", id, err);
      removeFailed.push(id);
    }
  }
  return { batchId: batchRef.id, ...result.counts, removeFailed };
}

// ─── Promotion history and undo ─────────────────────────────────────────────

export interface PromotionBatch {
  id: string;
  fromClass: string;
  fromSection: string;
  toYear: string;
  counts: { promoted: number; repeated: number; leaving: number; removed: number };
  students: {
    id: string; name: string; regNo: string; action: PromotionAction; toClass: string | null; toSection: string | null;
    fromLabel: string; pendingCarried: number; before: Record<string, unknown>;
  }[];
  createdAt?: { toMillis?: () => number };
  createdBy?: string;
  undone?: boolean;
  undoneAt?: { toMillis?: () => number };
  undoneBy?: string;
}

export function subscribePromotionBatches(callback: (batches: PromotionBatch[]) => void, onError?: (e: unknown) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, PROMOTION_BATCHES_COLLECTION), orderBy("createdAt", "desc"), limit(60)),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PromotionBatch, "id">) }))),
    (error) => {
      console.error("[subscribePromotionBatches] failed", error);
      onError?.(error);
    },
  );
}

/**
 * Put every student of a promotion back exactly as they were. Refused when a
 * student has a bill in the new year or was changed by a later promotion.
 * Students already removed from Ready to Leave (TC issued) can't come back;
 * they are skipped and their names returned.
 */
export async function undoPromotion(batchId: string): Promise<{ skipped: string[] }> {
  const actor = currentActor();
  return runTransaction(db, async (tx) => {
    const batchRef = doc(db, PROMOTION_BATCHES_COLLECTION, batchId);
    const bSnap = await tx.get(batchRef);
    if (!bSnap.exists()) throw new Error("This promotion no longer exists.");
    const batch = { id: bSnap.id, ...(bSnap.data() as Omit<PromotionBatch, "id">) };
    if (batch.undone) throw new Error("This promotion was already undone.");

    const allRows = await Promise.all(
      batch.students.map(async (s) => {
        const inStudents = s.action === "promote" || s.action === "repeat";
        const ref = doc(db, inStudents ? STUDENTS : LEAVING_STUDENTS_COLLECTION, s.id);
        const snap = await tx.get(ref);
        const back = inStudents ? null : await tx.get(doc(db, STUDENTS, s.id));
        return { s, ref, snap, back };
      }),
    );

    // Removed for good (TC issued): nothing to bring back.
    const leftForGood = (r: (typeof allRows)[number]) => (r.s.action === "leave" || r.s.action === "remove") && !r.snap.exists();
    const skipped = allRows.filter(leftForGood).map((r) => r.s.name);
    const rows = allRows.filter((r) => !leftForGood(r));

    const problems: string[] = [];
    for (const { s, snap, back } of rows) {
      if (!snap.exists()) problems.push(`${s.name}: student record not found`);
      else if (snap.get("lastPromotionBatchId") !== batchId) problems.push(`${s.name}: changed by a later promotion`);
      else if (back?.exists()) problems.push(`${s.name}: already back in the student list`);
    }
    if (problems.length) throw new Error(`Can't undo: ${problems.slice(0, 4).join("; ")}${problems.length > 4 ? " …" : ""}`);

    // No bill may have been saved in the new year for a promoted student.
    const promoted = rows.filter((r) => r.s.action === "promote" || r.s.action === "repeat").map((r) => ({ id: r.s.id, ...(r.snap.data() as DocumentData) }) as PromotionStudent);
    const bills = await fetchBillsForStudents(promoted);
    const withBills = promoted.filter((st) => bills.some((b) => studentRegKeys(st).includes(String(b.regNo ?? "").trim()) && feeYearKey(b) === batch.toYear));
    if (withBills.length) {
      throw new Error(`Can't undo: fee already collected in ${batch.toYear} for ${withBills.map((s) => String(s.studentFullName ?? s.id)).slice(0, 4).join(", ")}. Delete those bills first or correct the students one by one.`);
    }

    for (const { s, ref, snap } of rows) {
      const restore: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(s.before ?? {})) restore[k] = v === null ? deleteField() : v;
      if (s.action === "promote" || s.action === "repeat") {
        tx.update(ref, { ...restore, promotedAt: deleteField() });
      } else {
        const data = { ...(snap.data() as DocumentData) };
        for (const f of LEAVING_FIELDS) delete data[f];
        for (const [k, v] of Object.entries(s.before ?? {})) {
          if (v === null) delete data[k];
          else data[k] = v;
        }
        tx.set(doc(db, STUDENTS, s.id), data);
        tx.delete(ref);
      }
    }
    tx.update(batchRef, { undone: true, undoneAt: serverTimestamp(), undoneBy: actor, undoSkipped: skipped });
    return { skipped };
  });
}

// ─── Ready to Leave list ────────────────────────────────────────────────────

export type LeavingStudent = PromotionStudent & {
  leavingYearLabel?: string;
  leftFromClass?: string;
  leftFromSection?: string;
  leavingReason?: string;
  leftAt?: { toMillis?: () => number };
  leftBy?: string;
  fatherName?: string;
  fatherMobile?: string;
  studentPhoto?: string | null;
};

export function subscribeLeavingStudents(callback: (rows: LeavingStudent[]) => void, onError?: (e: unknown) => void): Unsubscribe {
  return onSnapshot(
    query(collection(db, LEAVING_STUDENTS_COLLECTION), limit(1000)),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentData) }) as LeavingStudent)),
    (error) => {
      console.error("[subscribeLeavingStudents] failed", error);
      onError?.(error);
    },
  );
}

export async function fetchLeavingStudents(): Promise<LeavingStudent[]> {
  const snap = await getDocs(query(collection(db, LEAVING_STUDENTS_COLLECTION), limit(1000)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as DocumentData) }) as LeavingStudent);
}

/** A student's record read fresh from the server (student list, or Ready to Leave list). */
export async function getStudentRecord(id: string, leaving: boolean): Promise<(PromotionStudent & DocumentData) | null> {
  const snap = await getDoc(doc(db, leaving ? LEAVING_STUDENTS_COLLECTION : STUDENTS, id));
  return snap.exists() ? ({ id: snap.id, ...(snap.data() as DocumentData) } as PromotionStudent & DocumentData) : null;
}

/** Move a student from Ready to Leave back to the student list (e.g. moved by mistake). */
export async function restoreLeavingStudent(id: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const ref = doc(db, LEAVING_STUDENTS_COLLECTION, id);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("This student is no longer on the Ready to Leave list.");
    const target = doc(db, STUDENTS, id);
    if ((await tx.get(target)).exists()) throw new Error("A student with this ID is already in the student list.");
    const data = { ...(snap.data() as DocumentData) };
    for (const f of LEAVING_FIELDS) delete data[f];
    tx.set(target, { ...data, restoredAt: serverTimestamp(), restoredBy: currentActor() });
    tx.delete(ref);
  });
}

/**
 * TC issued: delete the student for good (record, photo, parent link).
 * Fee bills stay in `feeBills` with the student's name, class and number.
 */
export async function removeLeavingStudent(id: string): Promise<void> {
  const ref = doc(db, LEAVING_STUDENTS_COLLECTION, id);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  await cleanupRemovedStudent(id, snap.data());
  await deleteDoc(ref);
}

// ─── Bus fee of a stop changed → students at that stop ──────────────────────

export interface StopFeeChange {
  stopId: string;
  stopName: string;
  oldFee: number;
  newFee: number;
}

export interface StopFeePreviewRow {
  change: StopFeeChange;
  student: StopFeeStudent & { studentFullName?: unknown; classApplyingFor?: unknown; section?: unknown };
  plan: StopFeePlan;
}

/** Students at the changed stops (by stop id, or by stop name for older records without one). */
export async function previewStopFeeChanges(changes: StopFeeChange[]): Promise<{ rows: StopFeePreviewRow[]; yearKey: string }> {
  const yearKey = currentYearKey(await getAcademicYearSettings());
  const rows: StopFeePreviewRow[] = [];
  const seen = new Set<string>();
  for (const change of changes) {
    const [byId, byName] = await Promise.all([
      getDocs(query(collection(db, STUDENTS), where("stopId", "==", change.stopId))),
      change.stopName ? getDocs(query(collection(db, STUDENTS), where("pickupLocation", "==", change.stopName))) : Promise.resolve(null),
    ]);
    const docs = [...byId.docs, ...(byName?.docs ?? []).filter((d) => !String(d.get("stopId") ?? "").trim())];
    for (const d of docs) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      const student = { id: d.id, ...(d.data() as DocumentData) } as StopFeePreviewRow["student"];
      rows.push({ change, student, plan: planStopFeeChange(student, change.oldFee, change.newFee, yearKey) });
    }
  }
  return { rows, yearKey };
}

/** Write the new bus fee (and totals) to the chosen students, with an audit entry each. */
export async function applyStopFeeChanges(rows: StopFeePreviewRow[]): Promise<number> {
  const actor = currentActor();
  const todo = rows.filter((r) => r.plan.ok);
  for (let i = 0; i < todo.length; i += 200) {
    const batch = writeBatch(db);
    for (const { student, plan, change } of todo.slice(i, i + 200)) {
      if (!plan.ok) continue;
      // Totals use the same formula as Edit Student Fee.
      const details = { ...readFeeDetails(student), vanFee: plan.update.vanFee };
      const totals = computeFeeTotals(details);
      const update = { vanFee: plan.update.vanFee, totalFee: totals.totalFee, finalFee: totals.finalFee };
      batch.update(doc(db, STUDENTS, student.id), { ...update, feeUpdatedAt: serverTimestamp(), feeUpdatedBy: actor });
      batch.set(doc(collection(db, FEE_AUDIT)), {
        studentId: student.id,
        regNo: String(student.registrationNumber || student.admissionNumber || ""),
        studentName: String(student.studentFullName ?? ""),
        changed: ["busFee"],
        oldValues: { vanFee: student.vanFee ?? null, totalFee: student.totalFee ?? null, finalFee: student.finalFee ?? null },
        newValues: update,
        reason: `Bus fee of stop ${change.stopName} changed from ₹${change.oldFee} to ₹${change.newFee}`,
        changedBy: actor,
        changedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
  return todo.length;
}
