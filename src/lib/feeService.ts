import { createSharedSubscription } from "./sharedSubscription";

import {
  collection, addDoc, doc, updateDoc,
  query, orderBy, where, limit, getDocs, serverTimestamp, onSnapshot, runTransaction, type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import type { StudentFormData } from "./admissionTypes";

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
}

const COLLECTION = "feeStructure";
const BILL_COLLECTION = "feeBills";
const BILL_COUNTER_COLLECTION = "feeBillCounters";
const BILL_COUNTER_DOC = "sequence";

export async function saveFeeStructure(data: Omit<FeeStructure, "id">): Promise<string> {
  const ref = await addDoc(collection(db, COLLECTION), { ...data, updatedAt: serverTimestamp() });
  return ref.id;
}

export async function updateFeeStructure(id: string, data: Partial<FeeStructure>): Promise<void> {
  await updateDoc(doc(db, COLLECTION, id), { ...data, updatedAt: serverTimestamp() });
}

export function subscribeFeeStructures(callback: (structures: FeeStructure[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, COLLECTION), orderBy("updatedAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      callback(
        snap.docs.map((d) => {
          const row = d.data() as Partial<FeeStructure> & { academicYear?: string };
          return {
            id: d.id,
            grade: row.grade ?? row.academicYear ?? "",
            academicFee: row.academicFee ?? 0,
            stopFees: row.stopFees ?? [],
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
  const q = query(collection(db, BILL_COLLECTION), where("billNumber", "==", billNumber));
  const snap = await getDocs(q);
  return !snap.empty;
}

export async function saveFeeBill(data: Omit<FeeBill, "id" | "createdAt" | "updatedAt">): Promise<string> {
  const payload: Omit<FeeBill, "id"> = {
    ...data,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  return runTransaction(db, async (transaction) => {
    let nextBillNumber = data.billNumber;

    if (!nextBillNumber) {
      const counterRef = doc(db, BILL_COUNTER_COLLECTION, BILL_COUNTER_DOC);
      const counterSnap = await transaction.get(counterRef);
      const currentNumber = counterSnap.exists() ? Number(counterSnap.data().currentNumber ?? 3999) : 3999;
      nextBillNumber = currentNumber + 1;

      transaction.set(counterRef, {
        currentNumber: nextBillNumber,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    }

    const billRef = doc(collection(db, BILL_COLLECTION));
    transaction.set(billRef, {
      ...payload,
      billNumber: nextBillNumber,
    });

    return billRef.id;
  });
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

export function subscribeAllFeeBills(callback: (bills: FeeBill[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, BILL_COLLECTION), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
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

  const allSnap = await getDocs(collection(db, "students"));
  const lowerSearch = normalized.toLowerCase();
  const matches = allSnap.docs
    .map(d => ({ id: d.id, ...(d.data() as StudentFormData) }))
    .filter(s => (s.studentFullName || "").toLowerCase().includes(lowerSearch));
  
  return matches;
}