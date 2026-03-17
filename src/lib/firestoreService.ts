import {
  collection,
  addDoc,
  getDocs,
  doc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  where,
  limit,
  serverTimestamp,
  onSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";
import type { StudentFormData } from "./admissionTypes";

const STUDENTS_COLLECTION = "students";
// Separate collection that stores parent photos keyed by phone number
const PARENTS_COLLECTION = "parents";

const CLOUDINARY_CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string;
const CLOUDINARY_UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string;

// ─── Cloudinary helpers ──────────────────────────────────────────────────────

async function uploadToCloudinary(
  dataUrl: string,
  publicId: string,
  folder: string
): Promise<string> {
  const formData = new FormData();
  formData.append("file", dataUrl);
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);
  formData.append("public_id", publicId);
  formData.append("folder", folder);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
    { method: "POST", body: formData }
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(`Cloudinary upload failed: ${res.status} — ${errBody?.error?.message ?? JSON.stringify(errBody)}`);
  }
  const json = await res.json();
  return json.secure_url as string;
}

// Upload student photo → schoolgate/students/{regNo}_student
async function uploadStudentPhoto(
  dataUrl: string | null,
  regNo: string
): Promise<string | null> {
  if (!dataUrl || !dataUrl.startsWith("data:")) return dataUrl ?? null;
  try {
    return await uploadToCloudinary(dataUrl, `${regNo}_student`, "schoolgate/students");
  } catch (err) {
    console.warn(`Student photo upload failed (${regNo}):`, err);
    return null;
  }
}

// Upload a parent photo → schoolgate/parents/{phone}_{role}
// Overwrites if photo already exists for this phone (keeps latest).
async function uploadParentPhoto(
  dataUrl: string | null,
  phone: string,
  role: "father" | "mother"
): Promise<string | null> {
  if (!dataUrl || !dataUrl.startsWith("data:")) return dataUrl ?? null;
  try {
    return await uploadToCloudinary(dataUrl, `${phone}_${role}`, "schoolgate/parents");
  } catch (err) {
    console.warn(`Parent photo upload failed (${phone} ${role}):`, err);
    return null;
  }
}

// ─── Parent photo cache (Firestore) ─────────────────────────────────────────

interface ParentRecord {
  fatherPhotoUrl: string | null;
  motherPhotoUrl: string | null;
  fatherEmail: string | null;
  motherEmail: string | null;
  parentIdNumber: string | null;
}

async function getParentPhotosByPhone(phone: string): Promise<ParentRecord | null> {
  if (!phone) return null;
  const q = query(collection(db, PARENTS_COLLECTION), where("phone", "==", phone));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return snap.docs[0].data() as ParentRecord;
}

async function upsertParentPhotos(
  phone: string,
  fatherPhotoUrl: string | null,
  motherPhotoUrl: string | null,
  fatherEmail?: string | null,
  motherEmail?: string | null,
  parentIdNumber?: string | null,
): Promise<void> {
  if (!phone) return;
  const q = query(collection(db, PARENTS_COLLECTION), where("phone", "==", phone));
  const snap = await getDocs(q);
  const payload: Record<string, unknown> = { phone };
  if (fatherPhotoUrl) payload.fatherPhotoUrl = fatherPhotoUrl;
  if (motherPhotoUrl) payload.motherPhotoUrl = motherPhotoUrl;
  if (fatherEmail != null) payload.fatherEmail = fatherEmail;
  if (motherEmail != null) payload.motherEmail = motherEmail;
  if (parentIdNumber) payload.parentIdNumber = parentIdNumber;

  if (snap.empty) {
    await addDoc(collection(db, PARENTS_COLLECTION), payload);
  } else {
    await updateDoc(snap.docs[0].ref, payload);
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

export interface ParentPhotoLookup {
  fatherPhotoUrl: string | null;
  motherPhotoUrl: string | null;
  found: boolean;
}

/**
 * Check if a parent (by father's mobile) already has photos stored.
 * Call this in Step 6 when the user enters the father's phone number.
 */
export async function lookupParentPhotos(fatherMobile: string): Promise<ParentPhotoLookup> {
  const record = await getParentPhotosByPhone(fatherMobile);
  if (!record) return { fatherPhotoUrl: null, motherPhotoUrl: null, found: false };
  return { fatherPhotoUrl: record.fatherPhotoUrl, motherPhotoUrl: record.motherPhotoUrl, found: true };
}

const PARENT_ID_PREFIX = "SVVP";
const PARENT_ID_DIGITS = 4;

function parseParentIdSerial(parentId: unknown): number {
  if (typeof parentId !== "string") return 0;
  const value = parentId.trim().toUpperCase();
  if (!value.startsWith(PARENT_ID_PREFIX)) return 0;
  const serialPart = value.slice(PARENT_ID_PREFIX.length);
  if (!/^\d+$/.test(serialPart)) return 0;
  return Number(serialPart);
}

// Generate next parent unique ID in format SVVP0001
export async function getNextParentIdNumber(): Promise<string> {
  const [parentSnapshot, studentSnapshot] = await Promise.all([
    getDocs(collection(db, PARENTS_COLLECTION)),
    getDocs(collection(db, STUDENTS_COLLECTION)),
  ]);

  let maxSerial = 0;
  parentSnapshot.docs.forEach((docSnap) => {
    const row = docSnap.data() as Partial<ParentRecord>;
    const serial = parseParentIdSerial(row.parentIdNumber);
    if (serial > maxSerial) maxSerial = serial;
  });

  studentSnapshot.docs.forEach((docSnap) => {
    const row = docSnap.data() as Partial<StudentFormData>;
    const serial = parseParentIdSerial(row.parentIdNumber);
    if (serial > maxSerial) maxSerial = serial;
  });

  const serial = String(maxSerial + 1).padStart(PARENT_ID_DIGITS, "0");
  return `${PARENT_ID_PREFIX}${serial}`;
}

// Get the next admission number starting from 700.
export async function getNextAdmissionNumber(): Promise<number> {
  const snapshot = await getDocs(collection(db, STUDENTS_COLLECTION));
  return 700 + snapshot.size;
}

function twoDigitYear(value: string) {
  if (!value) return "";
  const trimmed = value.trim();
  if (trimmed.length <= 2) return trimmed.padStart(2, "0");
  return trimmed.slice(-2);
}

function leftPadSerial(value: number) {
  return String(value).padStart(3, "0");
}

export async function getNextRegistrationNumber(data: Pick<StudentFormData, "batch" | "completionYear" | "classApplyingFor">): Promise<string> {
  const batch = data.batch?.trim();
  const completion = twoDigitYear(data.completionYear);
  const classApplyingFor = data.classApplyingFor?.trim();

  if (!batch || !completion || !classApplyingFor) return "";

  const q = query(collection(db, STUDENTS_COLLECTION), where("batch", "==", batch));
  const snapshot = await getDocs(q);

  const matchingCount = snapshot.docs.filter((docSnap) => {
    const row = docSnap.data() as Partial<StudentFormData>;
    return twoDigitYear(row.completionYear ?? "") === completion && row.classApplyingFor === classApplyingFor;
  }).length;

  const serial = leftPadSerial(matchingCount + 1);
  return `${batch}${completion}${serial}`;
}

export async function getStudentByAdmissionNumber(admissionNumber: string): Promise<StudentFormData | null> {
  const target = admissionNumber.trim();
  if (!target) return null;

  const q = query(
    collection(db, STUDENTS_COLLECTION),
    where("admissionNumber", "==", target),
    limit(1),
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return null;
  return snapshot.docs[0].data() as StudentFormData;
}

export async function getStudentsByParentId(parentIdNumber: string): Promise<StudentFormData[]> {
  const target = parentIdNumber.trim().toUpperCase();
  if (!target) return [];

  const q = query(
    collection(db, STUDENTS_COLLECTION),
    where("parentIdNumber", "==", target),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => docSnap.data() as StudentFormData);
}

export type ParentChildStudent = Pick<
  StudentFormData,
  "admissionNumber" | "registrationNumber" | "studentFullName" | "studentPhoto" | "classApplyingFor" | "completionYear"
>;

// Fetch all students linked to the same parent (father/mother phone) for ID card back side.
export async function getChildrenByParentPhones(
  fatherMobile: string,
  motherMobile: string,
): Promise<ParentChildStudent[]> {
  const father = fatherMobile.trim();
  const mother = motherMobile.trim();

  const tasks: Array<Promise<Awaited<ReturnType<typeof getDocs>>>> = [];
  if (father) {
    tasks.push(getDocs(query(collection(db, STUDENTS_COLLECTION), where("fatherMobile", "==", father))));
  }
  if (mother && mother !== father) {
    tasks.push(getDocs(query(collection(db, STUDENTS_COLLECTION), where("motherMobile", "==", mother))));
  }

  if (tasks.length === 0) return [];

  const snapshots = await Promise.all(tasks);
  const unique = new Map<string, ParentChildStudent>();

  snapshots.forEach((snap) => {
    snap.docs.forEach((docSnap) => {
      const row = docSnap.data() as StudentFormData;
      const key = row.registrationNumber || row.admissionNumber || docSnap.id;
      unique.set(key, {
        admissionNumber: row.admissionNumber,
        registrationNumber: row.registrationNumber,
        studentFullName: row.studentFullName,
        studentPhoto: row.studentPhoto,
        classApplyingFor: row.classApplyingFor,
        completionYear: row.completionYear,
      });
    });
  });

  return Array.from(unique.values());
}

/**
 * Save a new student. Flow:
 * 1. Upload student photo → schoolgate/students/
 * 2. If parent already exists (same fatherMobile), reuse existing parent Cloudinary URLs.
 *    Otherwise upload new parent photos → schoolgate/parents/ and upsert the parent record.
 * 3. Save everything to Firestore students collection.
 */
export async function saveStudent(data: StudentFormData): Promise<{ id: string; parentIdNumber: string }> {
  const registrationNumber =
    data.registrationNumber ||
    (await getNextRegistrationNumber({
      batch: data.batch,
      completionYear: data.completionYear,
      classApplyingFor: data.classApplyingFor,
    }));

  const reg = registrationNumber || data.admissionNumber;
  const phone = data.fatherMobile?.trim();

  // 1. Student photo (always per-student)
  const studentPhotoUrl = await uploadStudentPhoto(data.studentPhoto, reg);

  // 2. Parent photos — reuse if phone already registered
  let fatherPhotoUrl: string | null = null;
  let motherPhotoUrl: string | null = null;

  let assignedParentIdNumber = data.parentIdNumber?.trim() || "";

  if (phone) {
    const existing = await getParentPhotosByPhone(phone);
    if (existing) {
      // Reuse existing parent photos; only re-upload if new ones were explicitly provided
      fatherPhotoUrl = data.fatherPhoto?.startsWith("data:")
        ? await uploadParentPhoto(data.fatherPhoto, phone, "father")
        : existing.fatherPhotoUrl;
      motherPhotoUrl = data.motherPhoto?.startsWith("data:")
        ? await uploadParentPhoto(data.motherPhoto, phone, "mother")
        : existing.motherPhotoUrl;
      // Preserve existing parent ID if not overridden
      if (!assignedParentIdNumber) {
        assignedParentIdNumber = existing.parentIdNumber || (await getNextParentIdNumber());
      }
    } else {
      // First time registering this parent — upload both photos
      [fatherPhotoUrl, motherPhotoUrl] = await Promise.all([
        uploadParentPhoto(data.fatherPhoto, phone, "father"),
        uploadParentPhoto(data.motherPhoto, phone, "mother"),
      ]);
      // Assign a new parent ID number
      if (!assignedParentIdNumber) {
        assignedParentIdNumber = await getNextParentIdNumber();
      }
    }
    // Keep parent record up to date
    await upsertParentPhotos(
      phone,
      fatherPhotoUrl,
      motherPhotoUrl,
      data.fatherEmail || null,
      data.motherEmail || null,
      assignedParentIdNumber || null,
    );
  }

  if (!assignedParentIdNumber) {
    assignedParentIdNumber = await getNextParentIdNumber();
  }

  const payload = {
    ...data,
    registrationNumber,
    studentPhoto: studentPhotoUrl,
    fatherPhoto: fatherPhotoUrl,
    motherPhoto: motherPhotoUrl,
    parentIdNumber: assignedParentIdNumber,
    createdAt: serverTimestamp(),
    status: "Active",
  };

  const docRef = await addDoc(collection(db, STUDENTS_COLLECTION), payload);
  return { id: docRef.id, parentIdNumber: assignedParentIdNumber };
}

// Fetch all students once (used for initial load).
export async function fetchStudents(): Promise<(StudentFormData & { id: string; status: string })[]> {
  const q = query(collection(db, STUDENTS_COLLECTION), orderBy("createdAt", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({ id: d.id, status: "Active", ...(d.data() as StudentFormData) }));
}

// Subscribe to real-time student updates. Returns an unsubscribe function.
export function subscribeStudents(
  callback: (students: (StudentFormData & { id: string; status: string })[]) => void
): Unsubscribe {
  const q = query(collection(db, STUDENTS_COLLECTION), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snapshot) => {
    const students = snapshot.docs.map((d) => ({
      id: d.id,
      status: "Active",
      ...(d.data() as StudentFormData),
    }));
    callback(students);
  });
}

// Update an existing student record.
export async function updateStudent(id: string, data: Partial<StudentFormData>): Promise<void> {
  await updateDoc(doc(db, STUDENTS_COLLECTION, id), data);
}

// Delete a student record.
export async function deleteStudent(id: string): Promise<void> {
  await deleteDoc(doc(db, STUDENTS_COLLECTION, id));
}

// Legacy — kept for backward compat.
export async function getNextSerial(): Promise<number> {
  return getNextAdmissionNumber();
}

