import { createSharedSubscription, createSharedQuery } from "./sharedSubscription";

import {
  collection, addDoc, doc, getDoc, updateDoc,
  query, orderBy, where, limit, getDocs, serverTimestamp, onSnapshot, runTransaction, type Unsubscribe, type DocumentReference,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { cloudFunctions, db } from "./firebase";
import type { StudentFormData } from "./admissionTypes";
import { sharedStudentsQuery } from "./firestoreService";
import {
  billNumberKey, billNumberQueryValues, autoBillNumberFloor, nextFreeBillNumber, AUTO_BILL_NUMBER_MAX_SKIP,
} from "./feeBillLogic";

export interface StopFee {
  stopId: string;
  stopName: string;
  fee: number;
}

export interface FeeStructure {
  id?: string;
  grade: string;
  academicFee: number;
  stopFees: StopFee[];
  /** Extra fee parts for the class (books, exam …), set when a new academic year is started. */
  additionalFees?: { name: string; amount: number }[];
}

export interface FeeBill {
  billDate?: string;
  id?: string;
  billNumber?: string | number;
  regNo: string;
  studentName: string;
  className: string;
  section: string;
  academicDue: number;
  busDue: number;
  academicPaid: number;
  busPaid: number;
  totalPaid: number;
  totalDue: number;
  balanceAmount: number;
  paymentMode: "cash" | "upi" | "card" | "bank-transfer";
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  lastEditedBy?: string;
  editCount?: number;
  /** Academic year of the student's fee when paid ("2027-28"); missing = before the first promotion. */
  academicYear?: string;
}

const COLLECTION = "feeStructure";
const BILL_COLLECTION = "feeBills";
const BILL_COUNTER_COLLECTION = "feeBillCounters";
// Next automatic bill number ({ nextNumber }). Only automatic numbers move it.
const AUTO_BILL_COUNTER_DOC = "autoBillNumber";
// One doc per bill number (id = billNumberKey). Created in the same transaction
// as the bill, so two bills can never get the same number.
const BILL_NUMBER_COLLECTION = "feeBillNumbers";

export class DuplicateBillNumberError extends Error {
  constructor(billNumber: string | number) {
    super(`Bill number ${billNumber} has already been used.`);
    this.name = "DuplicateBillNumberError";
  }
}

export async function saveFeeStructure(data: Omit<FeeStructure, "id">): Promise<string> {
  const ref = await addDoc(collection(db, COLLECTION), { ...data, updatedAt: serverTimestamp() });
  return ref.id;
}

export async function updateFeeStructure(id: string, data: Partial<FeeStructure>): Promise<void> {
  await updateDoc(doc(db, COLLECTION, id), { ...data, updatedAt: serverTimestamp() });
}

// One listener shared by every page that shows this list (see sharedSubscription.ts).
const sharedFeeStructuresQuery = createSharedQuery(() => query(collection(db, COLLECTION), orderBy("updatedAt", "desc")));

export function subscribeFeeStructures(callback: (structures: FeeStructure[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return sharedFeeStructuresQuery.listen(
    (snap) => {
      callback(
        snap.docs.map((d) => {
          const row = d.data() as Partial<FeeStructure> & { academicYear?: string };
          return {
            id: d.id,
            grade: row.grade ?? row.academicYear ?? "",
            academicFee: row.academicFee ?? 0,
            stopFees: row.stopFees ?? [],
            additionalFees: Array.isArray(row.additionalFees) ? row.additionalFees : [],
          };
        }),
      );
    },
    (error) => {
      console.error("[subscribeFeeStructures] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

export async function getFeeStructureByGrade(grade: string): Promise<FeeStructure | null> {
  const trimmed = grade.trim();
  if (!trimmed) return null;

  const byGrade = query(collection(db, COLLECTION), where("grade", "==", trimmed), limit(1));
  const snap = await getDocs(byGrade);
  if (!snap.empty) {
    const docSnap = snap.docs[0];
    const row = docSnap.data() as Omit<FeeStructure, "id">;
    return { id: docSnap.id, ...row };
  }

  // Backward compatibility: older records stored class value in academicYear.
  const legacy = query(collection(db, COLLECTION), where("academicYear", "==", trimmed), limit(1));
  const legacySnap = await getDocs(legacy);
  if (!legacySnap.empty) {
    const docSnap = legacySnap.docs[0];
    const row = docSnap.data() as Partial<FeeStructure>;
    return {
      id: docSnap.id,
      grade: trimmed,
      academicFee: row.academicFee ?? 0,
      stopFees: row.stopFees ?? [],
    };
  }

  return null;
}

export async function checkBillNumberExists(billNumber: string | number): Promise<boolean> {
  const key = billNumberKey(billNumber);
  if (key) {
    const reserved = await getDoc(doc(db, BILL_NUMBER_COLLECTION, key));
    if (reserved.exists()) return true;
  }
  // Bills saved before reservations existed (stored as text or as a number).
  const q = query(collection(db, BILL_COLLECTION), where("billNumber", "in", billNumberQueryValues(String(billNumber))), limit(1));
  const snap = await getDocs(q);
  return !snap.empty;
}

export interface SaveFeeBillResult {
  id: string;
  /** True when this attempt had already been saved (e.g. a retry or double click). */
  alreadySaved: boolean;
  /** The bill number the bill was saved with. */
  billNumber: string | number;
}

export interface SaveFeeBillOptions {
  /**
   * Give the bill the next automatic number (from 10015 up) inside the
   * transaction, instead of `data.billNumber`. Numbers already used by a bill
   * are skipped, so two people paying at once never get the same number.
   */
  autoNumber?: boolean;
  /** billNumberKey of every bill already loaded, so older bills are skipped too. */
  usedBillNumberKeys?: ReadonlySet<string>;
  /**
   * The student record the bill is for. Read inside the transaction: the bill
   * gets the student's academic year, and if the student was promoted since
   * the dues were worked out (`expectedYearKey` differs) nothing is saved.
   * The record is also touched (lastPaymentAt), so a promotion running at the
   * same moment retries and counts this payment.
   */
  student?: { collection: "students" | "leavingStudents"; id: string; expectedYearKey: string };
}

export class StudentYearChangedError extends Error {
  constructor() {
    super("This student was just promoted or moved. Search for the student again and re-enter the payment.");
    this.name = "StudentYearChangedError";
  }
}

/**
 * The number the next automatic bill would get right now, to pre-fill the
 * form. The real number is fixed when the bill is saved (see saveFeeBill).
 */
export async function getSuggestedBillNumber(usedKeys: ReadonlySet<string>): Promise<number> {
  const counter = await getDoc(doc(db, BILL_COUNTER_COLLECTION, AUTO_BILL_COUNTER_DOC));
  return nextFreeBillNumber(autoBillNumberFloor(counter.exists() ? counter.data().nextNumber : undefined), usedKeys);
}

/**
 * Save a bill exactly once.
 *
 * `attemptKey` identifies one Pay attempt and becomes the bill's document id:
 * if the same attempt is sent twice (double click, network retry) the second
 * call finds the bill already there and returns it instead of adding another.
 * The bill number is reserved in `feeBillNumbers` inside the same transaction,
 * so two different attempts can't use the same number either.
 *
 * With `autoNumber` the number is taken from the auto counter
 * (`feeBillCounters/autoBillNumber`). A typed number never moves that counter,
 * so entering an old paper bill's number can't push auto numbers back.
 */
export async function saveFeeBill(
  data: Omit<FeeBill, "id" | "createdAt" | "updatedAt">,
  attemptKey?: string,
  options: SaveFeeBillOptions = {},
): Promise<SaveFeeBillResult> {
  const billRef = attemptKey ? doc(db, BILL_COLLECTION, attemptKey) : doc(collection(db, BILL_COLLECTION));
  const usedKeys = options.usedBillNumberKeys ?? new Set<string>();

  return runTransaction(db, async (transaction) => {
    // Reads first (Firestore transactions require all reads before writes).
    const existing = await transaction.get(billRef);
    if (existing.exists()) {
      return { id: billRef.id, alreadySaved: true, billNumber: existing.data().billNumber };
    }

    let academicYear = "";
    const studentRef = options.student ? doc(db, options.student.collection, options.student.id) : null;
    if (studentRef && options.student) {
      const studentSnap = await transaction.get(studentRef);
      if (!studentSnap.exists()) throw new StudentYearChangedError();
      academicYear = String(studentSnap.get("academicYear") ?? "").trim();
      if (academicYear !== options.student.expectedYearKey) throw new StudentYearChangedError();
    }

    const counterRef = doc(db, BILL_COUNTER_COLLECTION, AUTO_BILL_COUNTER_DOC);
    let billNumber: string | number | undefined = data.billNumber;
    let numberRef: DocumentReference | null = null;

    if (options.autoNumber) {
      const counterSnap = await transaction.get(counterRef);
      let candidate = autoBillNumberFloor(counterSnap.exists() ? counterSnap.data().nextNumber : undefined);
      for (let tries = 0; ; tries++) {
        if (tries > AUTO_BILL_NUMBER_MAX_SKIP) throw new Error("Couldn't find a free bill number. Please type one.");
        candidate = nextFreeBillNumber(candidate, usedKeys);
        const ref = doc(db, BILL_NUMBER_COLLECTION, billNumberKey(candidate)!);
        const reserved = await transaction.get(ref);
        if (!reserved.exists()) {
          numberRef = ref;
          break;
        }
        candidate += 1;
      }
      billNumber = String(candidate);
    } else {
      if (!billNumber) throw new Error("Bill number is required.");
      const key = billNumberKey(billNumber);
      numberRef = key ? doc(db, BILL_NUMBER_COLLECTION, key) : null;
      if (numberRef) {
        const reserved = await transaction.get(numberRef);
        if (reserved.exists() && reserved.data().billId !== billRef.id) {
          throw new DuplicateBillNumberError(billNumber);
        }
      }
    }

    // Writes.
    if (options.autoNumber) {
      transaction.set(counterRef, { nextNumber: Number(billNumber) + 1, updatedAt: serverTimestamp() }, { merge: true });
    }
    if (numberRef) {
      transaction.set(numberRef, { billId: billRef.id, billNumber, createdAt: serverTimestamp() });
    }
    transaction.set(billRef, {
      ...data,
      billNumber,
      ...(academicYear ? { academicYear } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (studentRef) transaction.update(studentRef, { lastPaymentAt: serverTimestamp() });

    return { id: billRef.id, alreadySaved: false, billNumber };
  });
}

// ─── Edit / delete with emailed OTP (verified by Cloud Functions) ───────────

export type FeeBillChangeAction = "edit" | "delete";

export interface FeeBillEditChanges {
  billNumber: string;
  billDate: string;
  academicPaid: number;
  busPaid: number;
  paymentMode: FeeBill["paymentMode"];
  notes: string;
}

export async function requestFeeBillOtp(
  billId: string,
  action: FeeBillChangeAction,
  actor: string,
): Promise<{ otpId: string; ttlSeconds: number }> {
  const callable = httpsCallable<
    { billId: string; action: FeeBillChangeAction; actor: string },
    { otpId: string; ttlSeconds: number }
  >(cloudFunctions, "requestFeeBillOtp");
  const res = await callable({ billId, action, actor });
  return res.data;
}

export async function confirmFeeBillChange(params: {
  otpId: string;
  otp: string;
  billId: string;
  action: FeeBillChangeAction;
  actor: string;
  reason?: string;
  changes?: FeeBillEditChanges;
}): Promise<void> {
  const callable = httpsCallable<typeof params, { ok: boolean }>(cloudFunctions, "confirmFeeBillChange");
  await callable(params);
}

/** Readable message from a callable / Firestore error. */
export function describeFeeError(error: unknown, fallback: string): string {
  const e = error as { code?: string; message?: string } | undefined;
  if (e?.code === "functions/not-found" && /^not[- ]found$/i.test(e.message ?? "")) {
    return "The OTP service is not deployed yet. Deploy the Cloud Functions first.";
  }
  if (e?.code === "functions/internal" && (e.message ?? "").toLowerCase() === "internal") {
    // What the browser reports when the function isn't deployed (CORS/404) or the network failed.
    return "Can't reach the OTP service. If the Cloud Functions requestFeeBillOtp / confirmFeeBillChange haven't been deployed yet, deploy them (see FEE_BILL_OTP_SETUP.md); otherwise check your internet connection.";
  }
  if (e?.message && (e.code?.startsWith("functions/") || error instanceof DuplicateBillNumberError || error instanceof StudentYearChangedError)) return e.message;
  return fallback;
}

export async function getFeeBillsByRegNo(regNo: string): Promise<FeeBill[]> {
  const normalized = regNo.trim();
  if (!normalized) return [];

  const q = query(collection(db, BILL_COLLECTION), where("regNo", "==", normalized));
  const snap = await getDocs(q);

  const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FeeBill, "id">) }));
  rows.sort((a, b) => {
    const aMillis = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    const bMillis = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    return bMillis - aMillis;
  });

  return rows;
}

// One listener shared by every page that shows this list (see sharedSubscription.ts).
const sharedFeeBillsQuery = createSharedQuery(() => query(collection(db, BILL_COLLECTION), orderBy("createdAt", "desc")));

export function subscribeAllFeeBills(callback: (bills: FeeBill[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return sharedFeeBillsQuery.listen(
    (snap) => {
      const bills = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FeeBill, "id">) }));
      callback(bills);
    },
    (error) => {
      console.error("[subscribeAllFeeBills] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

export async function searchStudentsForFeeCollection(searchTerm: string): Promise<(StudentFormData & { id: string })[]> {
  const normalized = searchTerm.trim();
  if (!normalized) return [];

  let q = query(collection(db, "students"), where("registrationNumber", "==", normalized), limit(1));
  let snap = await getDocs(q);
  if (!snap.empty) return [{ id: snap.docs[0].id, ...(snap.docs[0].data() as StudentFormData) }];

  q = query(collection(db, "students"), where("admissionNumber", "==", normalized), limit(1));
  snap = await getDocs(q);
  if (!snap.empty) return [{ id: snap.docs[0].id, ...(snap.docs[0].data() as StudentFormData) }];

  // Same documents as getDocs(collection(db, "students")); answered without
  // reads when the students list is already loaded in this browser tab.
  const allSnap = await sharedStudentsQuery.getOnce();
  const lowerSearch = normalized.toLowerCase();
  const matches = allSnap.docs
    .map(d => ({ id: d.id, ...(d.data() as StudentFormData) }))
    .filter(s => (s.studentFullName || "").toLowerCase().includes(lowerSearch));
  
  return matches;
}