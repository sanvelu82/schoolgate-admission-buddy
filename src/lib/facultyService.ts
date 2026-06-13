import {
  collection, addDoc, doc, updateDoc, deleteDoc,
  query, orderBy, serverTimestamp, onSnapshot, type Unsubscribe, setDoc
} from "firebase/firestore";
import { db } from "./firebase";

export type StaffRole = "teacher" | "driver" | "support";

export interface StaffMember {
  id?: string;
  name: string;
  phone: string;
  email?: string;
  role: StaffRole;
  subject?: string;          // teachers only
  assignedBusId?: string;    // drivers only
  assignedBusNumber?: string;// drivers only
  isActive: boolean;
}

const STAFF = "staff";

export async function addStaff(member: Omit<StaffMember, "id">): Promise<string> {
  const normalizedPhone = (member.phone || "").replace(/\D/g, "").slice(-10);
  const docId = normalizedPhone || Date.now().toString(); // fallback if no phone
  await setDoc(doc(db, STAFF, docId), { ...member, phone: normalizedPhone, createdAt: serverTimestamp() }, { merge: true });
  return docId;
}

export async function updateStaff(id: string, member: Partial<StaffMember>): Promise<void> {
  await updateDoc(doc(db, STAFF, id), member);
}

export async function deleteStaff(id: string): Promise<void> {
  await deleteDoc(doc(db, STAFF, id));
}

export function subscribeStaff(callback: (members: StaffMember[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, STAFF), orderBy("createdAt", "asc"));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, "id">) })));
    },
    (error) => {
      console.error("[subscribeStaff] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}
