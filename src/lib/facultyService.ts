import {
  collection, doc, updateDoc, deleteDoc,
  query, orderBy, serverTimestamp, onSnapshot, type Unsubscribe, setDoc, getDocs, where
} from "firebase/firestore";
import { db } from "./firebase";
import { uploadToCloudinary, getHighWaterMark, updateHighWaterMark } from "./firestoreService";

export type StaffRole = "teacher" | "driver" | "support" | "transport_admin" | "principal";

export interface StaffMember {
  id?: string;
  staffId?: string;
  name: string;
  phone: string;
  email?: string;
  doorNumber?: string;
  street?: string;
  areaLocality?: string;
  cityVillage?: string;
  district?: string;
  state?: string;
  pincode?: string;
  photo?: string;
  role: StaffRole;
  subject?: string;          // teachers only
  classes?: string[];        // teachers only
  needsTransport?: boolean;  // teachers only
  stopId?: string;           // teachers only
  assignedBusId?: string;    // drivers and teachers
  assignedBusNumber?: string;// drivers and teachers
  isActive: boolean;
  pin?: string;              // Auto-generated Login PIN
}

const STAFF = "staff";

export async function uploadStaffPhoto(dataUrl: string | null, staffId: string): Promise<string | null> {
  if (!dataUrl || !dataUrl.startsWith("data:")) return dataUrl ?? null;
  try {
    return await uploadToCloudinary(dataUrl, `${staffId}_staff`, "schoolgate/staff");
  } catch (err) {
    console.warn(`Staff photo upload failed (${staffId}):`, err);
    return null;
  }
}

export async function addStaff(member: Omit<StaffMember, "id" | "staffId" | "pin">): Promise<string> {
  const normalizedPhone = (member.phone || "").replace(/\D/g, "").slice(-10);
  
  let prefix = "SVVS";
  if (member.role === "teacher" || member.role === "support") prefix = "SVVF";
  else if (member.role === "transport_admin") prefix = "SVVT";
  else if (member.role === "driver") prefix = "SVVD";

  const q = query(collection(db, STAFF), where("staffId", ">=", prefix), where("staffId", "<", prefix + "\uf8ff"));
  const snapshot = await getDocs(q);
  let maxNum = 0;
  snapshot.docs.forEach((d) => {
    const id = d.data().staffId as string;
    if (id && id.startsWith(prefix)) {
      const num = parseInt(id.replace(prefix, ""), 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  });
  
  const nextNum = maxNum + 1;
  const staffId = `${prefix}${nextNum.toString().padStart(2, "0")}`;
  
  let pin = "123456";
  if (normalizedPhone.length >= 6) {
    pin = normalizedPhone.slice(-6);
  }

  let photoUrl = member.photo;
  if (photoUrl && photoUrl.startsWith("data:")) {
    const uploadedUrl = await uploadStaffPhoto(photoUrl, staffId);
    if (uploadedUrl) {
      photoUrl = uploadedUrl;
    }
  }

  await setDoc(doc(db, STAFF, staffId), { 
    ...member, 
    photo: photoUrl || null,
    staffId,
    pin,
    phone: normalizedPhone, 
    createdAt: serverTimestamp() 
  }, { merge: true });
  
  return staffId;
}

export async function updateStaff(id: string, member: Partial<StaffMember>): Promise<void> {
  const updates = { ...member };
  if (updates.photo && updates.photo.startsWith("data:")) {
    const uploadedUrl = await uploadStaffPhoto(updates.photo, id);
    if (uploadedUrl) {
      updates.photo = uploadedUrl;
    }
  }
  await updateDoc(doc(db, STAFF, id), updates);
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
