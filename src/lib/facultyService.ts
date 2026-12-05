import { createSharedSubscription, createSharedQuery } from "./sharedSubscription";

import {
  collection, doc, updateDoc, deleteDoc,
  query, orderBy, serverTimestamp, onSnapshot, type Unsubscribe, setDoc, getDocs, where, getDoc, writeBatch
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

  const counterRef = doc(db, "counters", "staff_counters");
  const counterDoc = await getDoc(counterRef);
  let savedMax = 0;
  if (counterDoc.exists()) {
    savedMax = counterDoc.data()[prefix] || 0;
  }

  const q = query(collection(db, STAFF), where("staffId", ">=", prefix), where("staffId", "<", prefix + "\uf8ff"));
  const snapshot = await getDocs(q);
  let currentMax = 0;
  snapshot.docs.forEach((d) => {
    const id = d.data().staffId as string;
    if (id && id.startsWith(prefix)) {
      const num = parseInt(id.replace(prefix, ""), 10);
      if (!isNaN(num) && num > currentMax) currentMax = num;
    }
  });
  
  const nextNum = Math.max(savedMax, currentMax) + 1;
  const staffId = `${prefix}${nextNum.toString().padStart(2, "0")}`;

  await setDoc(counterRef, { [prefix]: nextNum }, { merge: true });
  
  // No PIN is stored. The office gives a one-time first-login code from
  // "App Access → Reset App PIN", and the staff member sets their own PIN.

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

// One listener shared by every page that shows this list (see sharedSubscription.ts).
const sharedStaffQuery = createSharedQuery(() => query(collection(db, STAFF), orderBy("createdAt", "asc")));

export function subscribeStaff(callback: (members: StaffMember[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return sharedStaffQuery.listen(
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, "id">) })));
    },
    (error) => {
      console.error("[subscribeStaff] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

export interface StaffAttendanceRecord {
  id?: string;
  staffId: string;
  name: string;
  role: string;
  timestamp: any;
  type: "check-in" | "check-out";
}

const ATTENDANCE = "staff_attendance";

export async function logStaffAttendance(staff: StaffMember, type: "check-in" | "check-out"): Promise<void> {
  const docRef = doc(collection(db, ATTENDANCE));
  await setDoc(docRef, {
    staffId: staff.staffId || staff.id,
    name: staff.name,
    role: staff.role,
    type,
    timestamp: serverTimestamp(),
  });
}

export async function getTodayStaffAttendance(): Promise<StaffAttendanceRecord[]> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const q = query(
    collection(db, ATTENDANCE),
    where("timestamp", ">=", startOfToday),
    orderBy("timestamp", "desc")
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map(d => ({
    id: d.id,
    ...(d.data() as Omit<StaffAttendanceRecord, "id">)
  }));
}

export async function deleteOldAttendanceRecords(): Promise<void> {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - 60);

  try {
    const q = query(
      collection(db, ATTENDANCE),
      where("timestamp", "<", cutoffDate)
    );
    
    const snapshot = await getDocs(q);
    if (snapshot.empty) return;

    // Delete in batches of 500 (Firestore limit)
    let batch = writeBatch(db);
    let count = 0;
    
    for (const docSnap of snapshot.docs) {
      batch.delete(docSnap.ref);
      count++;
      
      if (count === 500) {
        await batch.commit();
        batch = writeBatch(db);
        count = 0;
      }
    }
    
    if (count > 0) {
      await batch.commit();
    }
    console.log(`Deleted ${snapshot.docs.length} old attendance records.`);
  } catch (error) {
    console.error("Failed to delete old attendance records:", error);
  }
}
