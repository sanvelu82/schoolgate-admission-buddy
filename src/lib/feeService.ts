import {
  collection, addDoc, doc, updateDoc,
  query, orderBy, serverTimestamp, onSnapshot, type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";

export interface StopFee {
  stopId: string;
  stopName: string;
  fee: number;
}

export interface FeeStructure {
  id?: string;
  academicYear: string;
  admissionFee: number;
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

export function subscribeFeeStructures(callback: (structures: FeeStructure[]) => void): Unsubscribe {
  const q = query(collection(db, COLLECTION), orderBy("updatedAt", "desc"));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FeeStructure, "id">) })));
  });
}
