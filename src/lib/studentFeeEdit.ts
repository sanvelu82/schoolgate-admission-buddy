// Edit a student's fee details (Fees page → Edit Student Fee).
// The fee is stored on the student record the same way the admission form
// stores it, so Collect Fee, the Pending Fees report and the mobile app all
// pick up the change:
//   totalFee = academicFee + vanFee + additional fees
//   finalFee = totalFee − RTE amount − scholarship
// Old balance (earlier years' dues) is kept apart in `oldBalance` and is
// collected as part of the academic fee (see studentFeeSplit).
// Every save also writes a copy of the old and new values to `studentFeeAudit`.

import { collection, doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";
import { toAmount } from "./feeBillLogic";

export const MAX_FEE_AMOUNT = 10_000_000;
export const MAX_NOTE_LENGTH = 200;

export interface AdditionalFee {
  name: string;
  amount: number;
}

/** The fee fields staff can edit. */
export interface StudentFeeDetails {
  academicFee: number;
  vanFee: number;
  additionalFees: AdditionalFee[];
  scholarshipAmount: number;
  rteAmount: number;
  oldBalance: number;
  oldBalanceNote: string;
}

export interface StoredStudentFee {
  academicFee?: unknown;
  vanFee?: unknown;
  additionalFees?: unknown;
  scholarshipAmount?: unknown;
  rteAmount?: unknown;
  totalFee?: unknown;
  finalFee?: unknown;
  oldBalance?: unknown;
  oldBalanceNote?: unknown;
}

/** The editable fee details as stored on a student (bad or missing values → 0). */
export function readFeeDetails(student: StoredStudentFee): StudentFeeDetails {
  const additional = Array.isArray(student.additionalFees) ? student.additionalFees : [];
  return {
    academicFee: toAmount(student.academicFee),
    vanFee: toAmount(student.vanFee),
    additionalFees: additional.map((f) => ({
      name: String((f as AdditionalFee | undefined)?.name ?? ""),
      amount: toAmount((f as AdditionalFee | undefined)?.amount),
    })),
    scholarshipAmount: toAmount(student.scholarshipAmount),
    rteAmount: toAmount(student.rteAmount),
    oldBalance: toAmount(student.oldBalance),
    oldBalanceNote: typeof student.oldBalanceNote === "string" ? student.oldBalanceNote : "",
  };
}

/** totalFee / finalFee with the admission form's formula. */
export function computeFeeTotals(d: Pick<StudentFeeDetails, "academicFee" | "vanFee" | "additionalFees" | "scholarshipAmount" | "rteAmount">) {
  const totalFee = d.academicFee + d.vanFee + d.additionalFees.reduce((sum, f) => sum + f.amount, 0);
  return { totalFee, finalFee: totalFee - d.rteAmount - d.scholarshipAmount };
}

/** True when the stored totals don't match the formula (older or imported records). */
export function storedTotalsDiffer(student: StoredStudentFee): boolean {
  const { totalFee, finalFee } = computeFeeTotals(readFeeDetails(student));
  return toAmount(student.totalFee) !== totalFee || toAmount(student.finalFee) !== finalFee;
}

/** Additional fees without blank rows, names trimmed. */
const cleanAdditional = (fees: AdditionalFee[]): AdditionalFee[] =>
  fees.map((f) => ({ name: f.name.trim(), amount: f.amount })).filter((f) => f.name || f.amount > 0);

const sameAdditional = (a: AdditionalFee[], b: AdditionalFee[]) =>
  a.length === b.length && a.every((f, i) => f.name === b[i].name && f.amount === b[i].amount);

/** Whether any of the parts that make up totalFee / finalFee changed. */
export function feePartsChanged(before: StudentFeeDetails, after: StudentFeeDetails): boolean {
  return (
    before.academicFee !== after.academicFee ||
    before.vanFee !== after.vanFee ||
    before.scholarshipAmount !== after.scholarshipAmount ||
    before.rteAmount !== after.rteAmount ||
    !sameAdditional(cleanAdditional(before.additionalFees), cleanAdditional(after.additionalFees))
  );
}

/**
 * Check the form and work out what to write. Returns an error message, or the
 * fields to update. totalFee / finalFee are only rewritten when a fee part
 * changed, so changing just the old balance never alters the rest of the fee.
 */
export function prepareFeeUpdate(
  before: StudentFeeDetails,
  after: StudentFeeDetails,
): { error: string } | { update: Record<string, unknown>; changedFields: string[] } {
  const amounts: [string, number][] = [
    ["Academic fee", after.academicFee],
    ["Bus fee", after.vanFee],
    ["Scholarship", after.scholarshipAmount],
    ["RTE amount", after.rteAmount],
    ["Old balance", after.oldBalance],
    ...after.additionalFees.map((f, i): [string, number] => [f.name.trim() || `Additional fee ${i + 1}`, f.amount]),
  ];
  for (const [label, value] of amounts) {
    if (!Number.isFinite(value)) return { error: `${label} must be a number.` };
    if (value < 0) return { error: `${label} can't be negative.` };
    if (value > MAX_FEE_AMOUNT) return { error: `${label} is too large.` };
  }
  if (after.additionalFees.some((f) => f.amount > 0 && !f.name.trim())) {
    return { error: "Give each additional fee a name." };
  }
  if (after.oldBalanceNote.trim().length > MAX_NOTE_LENGTH) {
    return { error: `Old balance note must be ${MAX_NOTE_LENGTH} characters or fewer.` };
  }

  const cleanAfter: StudentFeeDetails = {
    ...after,
    additionalFees: cleanAdditional(after.additionalFees),
    oldBalanceNote: after.oldBalanceNote.trim(),
  };

  const update: Record<string, unknown> = {};
  const changedFields: string[] = [];
  if (feePartsChanged(before, cleanAfter)) {
    const totals = computeFeeTotals(cleanAfter);
    if (totals.finalFee < 0) return { error: "Scholarship and RTE amount can't be more than the total fee." };
    Object.assign(update, {
      academicFee: cleanAfter.academicFee,
      vanFee: cleanAfter.vanFee,
      additionalFees: cleanAfter.additionalFees,
      scholarshipAmount: cleanAfter.scholarshipAmount,
      rteAmount: cleanAfter.rteAmount,
      totalFee: totals.totalFee,
      finalFee: totals.finalFee,
    });
    changedFields.push("fee");
  }
  if (before.oldBalance !== cleanAfter.oldBalance || before.oldBalanceNote !== cleanAfter.oldBalanceNote) {
    update.oldBalance = cleanAfter.oldBalance;
    update.oldBalanceNote = cleanAfter.oldBalanceNote;
    changedFields.push("oldBalance");
  }
  if (changedFields.length === 0) return { error: "Nothing has changed." };
  return { update, changedFields };
}

/**
 * Save the change to the student and log it in `studentFeeAudit`, in one
 * transaction. The "before" values in the log are read fresh from the database.
 * Returns the fields written.
 */
export async function saveStudentFeeDetails(params: {
  studentId: string;
  after: StudentFeeDetails;
  actor: string;
  reason: string;
}): Promise<Record<string, unknown>> {
  const studentRef = doc(db, "students", params.studentId);
  const auditRef = doc(collection(db, "studentFeeAudit"));
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(studentRef);
    if (!snap.exists()) throw new Error("This student no longer exists.");
    const stored = snap.data() as StoredStudentFee & { registrationNumber?: string; admissionNumber?: string; studentFullName?: string };
    const result = prepareFeeUpdate(readFeeDetails(stored), params.after);
    if ("error" in result) throw new Error(result.error);

    const oldValues: Record<string, unknown> = {};
    for (const key of Object.keys(result.update)) oldValues[key] = (stored as Record<string, unknown>)[key] ?? null;

    tx.update(studentRef, { ...result.update, feeUpdatedAt: serverTimestamp(), feeUpdatedBy: params.actor });
    tx.set(auditRef, {
      studentId: params.studentId,
      regNo: stored.registrationNumber || stored.admissionNumber || "",
      studentName: stored.studentFullName || "",
      changed: result.changedFields,
      oldValues,
      newValues: result.update,
      reason: params.reason.trim().slice(0, 300),
      changedBy: params.actor,
      changedAt: serverTimestamp(),
    });
    return result.update;
  });
}
