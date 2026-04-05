import {
  collection, addDoc, doc, updateDoc,
  query, orderBy, where, limit, getDocs, serverTimestamp, onSnapshot, type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";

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

const COLLECTION = "feeStructure";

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
