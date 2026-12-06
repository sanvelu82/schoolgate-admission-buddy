import { createSharedSubscription, createSharedQuery } from "./sharedSubscription";

import {
  collection,
  addDoc,
  getDocs,
  getDoc,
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
  setDoc,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, cloudFunctions } from "./firebase";
import type { StudentFormData } from "./admissionTypes";
import {
  ACADEMIC_YEAR_SETTINGS_COLLECTION, ACADEMIC_YEAR_SETTINGS_DOC, currentYearKey, type AcademicYearSettings,
} from "../../functions/src/academicYearLogic";

const STUDENTS_COLLECTION = "students";
// Separate collection that stores parent photos keyed by phone number
const PARENTS_COLLECTION = "parents";
const COUNTERS_COLLECTION = "counters";

const CLOUDINARY_CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string;
const CLOUDINARY_UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as string;

// ─── Cloudinary helpers ──────────────────────────────────────────────────────

export async function uploadToCloudinary(
  dataUrl: string,
  publicId: string,
  folder: string
): Promise<string> {
  try {
    const getSignature = httpsCallable(cloudFunctions, "getCloudinarySignature");
    const sigResult = await getSignature({ folder, public_id: publicId, overwrite: true });
    const { signature, timestamp, api_key } = sigResult.data as any;

    const formData = new FormData();
    formData.append("file", dataUrl);
    formData.append("public_id", publicId);
    formData.append("folder", folder);
    formData.append("timestamp", String(timestamp));
    formData.append("api_key", api_key);
    formData.append("signature", signature);
    formData.append("overwrite", "true");

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
      { method: "POST", body: formData }
    );
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(`Cloudinary secure upload failed: ${res.status} — ${errBody?.error?.message ?? JSON.stringify(errBody)}`);
    }
    const json = await res.json();
    return json.secure_url as string;
  } catch (err) {
    console.error("Signed upload failed, falling back to unsigned", err);
    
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
      throw new Error(`Cloudinary unsigned upload failed: ${res.status} — ${errBody?.error?.message ?? JSON.stringify(errBody)}`);
    }
    const json = await res.json();
    return json.secure_url as string;
  }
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
  identifier: string,
  role: "father" | "mother"
): Promise<string | null> {
  if (!dataUrl || !dataUrl.startsWith("data:")) return dataUrl ?? null;
  try {
    return await uploadToCloudinary(dataUrl, `${identifier}_${role}`, "schoolgate/parents");
  } catch (err) {
    console.warn(`Parent photo upload failed (${identifier} ${role}):`, err);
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

interface ParentLookupCallableRequest {
  phone: string;
}

interface ParentLookupCallableResponse {
  found: boolean;
  fatherPhotoUrl?: string | null;
  motherPhotoUrl?: string | null;
  parentIdNumber?: string | null;
}

interface AdmissionMetaCallableRequest {
  batch?: string;
  completionYear?: string;
  classApplyingFor?: string;
}

interface AdmissionMetaCallableResponse {
  admissionNumber: number;
  registrationNumber: string;
}

interface ParentMetaCallableResponse {
  parentIdNumber: string;
}

interface RegisterStudentCallableResponse {
  id: string;
  parentIdNumber: string;
  admissionNumber: string;
  registrationNumber: string;
}

interface ParentChildrenCallableRequest {
  fatherMobile: string;
  motherMobile: string;
}

interface ParentChildrenCallableResponse {
  rows: ParentChildStudent[];
}

function readString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function firstString(record: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = readString(record[key]);
    if (value) return value;
  }
  return null;
}

function normalizePhoneForMatch(value: unknown): string {
  if (value == null) return "";
  return normalizePhoneNumber(String(value));
}

function normalizePhoneNumber(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length <= 10) return digits;
  return digits.slice(-10);
}

function buildPhoneCandidates(value: string): string[] {
  const raw = value.trim();
  const digits = value.replace(/\D/g, "");
  const last10 = normalizePhoneNumber(value);
  const candidates = new Set<string>();

  if (raw) candidates.add(raw);
  if (digits) candidates.add(digits);
  if (last10) {
    candidates.add(last10);
    candidates.add(`91${last10}`);
    candidates.add(`+91${last10}`);
    candidates.add(`+91 ${last10}`);
  }

  return Array.from(candidates);
}

async function findParentByPhoneCandidates(phone: string) {
  if (!phone) return null;

  const candidates = buildPhoneCandidates(phone);
  const normalizedCandidates = new Set(candidates.map((c) => normalizePhoneForMatch(c)).filter(Boolean));
  const fields: Array<"phone" | "mobile"> = ["phone", "mobile"];

  for (const field of fields) {
    for (const candidate of candidates) {
      const q = query(collection(db, PARENTS_COLLECTION), where(field, "==", candidate), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs[0];
      }
    }
  }

  for (const field of fields) {
    for (const candidate of candidates) {
      if (!/^\d+$/.test(candidate)) continue;
      const q = query(collection(db, PARENTS_COLLECTION), where(field, "==", Number(candidate)), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs[0];
      }
    }
  }

  // Fallback for legacy/dirty data: scan and compare normalized last 10 digits.
  const allParents = await getDocs(collection(db, PARENTS_COLLECTION));
  for (const parentDoc of allParents.docs) {
    const data = parentDoc.data() as Record<string, unknown>;
    const parentPhones = [
      data.phone,
      data.Phone,
      data.mobile,
      data.Mobile,
      data.phoneDigits,
      data.phoneLast10,
      data.fatherMobile,
      data.fathermobile,
      data.motherMobile,
      data.mothermobile,
    ];
    const matched = parentPhones.some((value) => normalizedCandidates.has(normalizePhoneForMatch(value)));
    if (matched) {
      return parentDoc;
    }
  }

  return null;
}

async function getParentPhotosByPhone(phone: string): Promise<ParentRecord | null> {
  const docSnap = await findParentByPhoneCandidates(phone);
  if (!docSnap) return null;
  const data = docSnap.data() as Record<string, unknown>;
  return {
    fatherPhotoUrl: firstString(data, ["fatherPhotoUrl", "fatherPhotoURL", "fatherPhoto", "fatherphoto"]) ?? null,
    motherPhotoUrl: firstString(data, ["motherPhotoUrl", "motherPhotoURL", "motherPhoto", "motherphoto"]) ?? null,
    fatherEmail: readString(data.fatherEmail),
    motherEmail: readString(data.motherEmail),
    parentIdNumber: readString(data.parentIdNumber),
  };
}

async function getParentPhotosFromStudents(phone: string): Promise<ParentRecord | null> {
  if (!phone) return null;

  const phoneCandidates = buildPhoneCandidates(phone);
  const normalizedCandidates = new Set(phoneCandidates.map((c) => normalizePhoneForMatch(c)).filter(Boolean));

  const scans = await Promise.all([
    getDocs(query(collection(db, STUDENTS_COLLECTION), where("fatherMobile", "==", phone), limit(5))),
    getDocs(query(collection(db, STUDENTS_COLLECTION), where("motherMobile", "==", phone), limit(5))),
    getDocs(query(collection(db, STUDENTS_COLLECTION), where("parentId", "==", phone), limit(5))),
  ]);

  const docs = scans.flatMap((s) => s.docs);

  // If direct phone query didn't hit due formatting differences, match normalized values from fetched docs.
  for (const docSnap of docs) {
    const data = docSnap.data() as Record<string, unknown>;
    const candidates = [data.fatherMobile, data.motherMobile, data.parentId];
    const hasPhoneMatch = candidates.some((value) => normalizedCandidates.has(normalizePhoneForMatch(value)));
    if (!hasPhoneMatch) continue;

    return {
      fatherPhotoUrl: firstString(data, ["fatherPhoto", "fatherPhotoUrl", "fatherPhotoURL"]) ?? null,
      motherPhotoUrl: firstString(data, ["motherPhoto", "motherPhotoUrl", "motherPhotoURL"]) ?? null,
      fatherEmail: readString(data.fatherEmail),
      motherEmail: readString(data.motherEmail),
      parentIdNumber: readString(data.parentIdNumber),
    };
  }

  return null;
}

async function getParentPhotosViaCallable(phone: string): Promise<ParentRecord | null> {
  const callable = httpsCallable<ParentLookupCallableRequest, ParentLookupCallableResponse>(
    cloudFunctions,
    "lookupParentPhotosPublic",
  );
  const result = await callable({ phone });
  const data = result.data;

  if (!data?.found) {
    return null;
  }

  return {
    fatherPhotoUrl: data.fatherPhotoUrl ?? null,
    motherPhotoUrl: data.motherPhotoUrl ?? null,
    fatherEmail: null,
    motherEmail: null,
    parentIdNumber: data.parentIdNumber ?? null,
  };
}

async function getAdmissionMetaViaCallable(
  data: Pick<StudentFormData, "batch" | "completionYear" | "classApplyingFor">,
): Promise<AdmissionMetaCallableResponse> {
  const callable = httpsCallable<AdmissionMetaCallableRequest, AdmissionMetaCallableResponse>(
    cloudFunctions,
    "getAdmissionMetaPublic",
  );
  const result = await callable({
    batch: data.batch,
    completionYear: data.completionYear,
    classApplyingFor: data.classApplyingFor,
  });
  return result.data;
}

async function getParentMetaViaCallable(): Promise<ParentMetaCallableResponse> {
  const callable = httpsCallable<Record<string, never>, ParentMetaCallableResponse>(
    cloudFunctions,
    "getParentMetaPublic",
  );
  const result = await callable({});
  return result.data;
}

async function registerStudentViaCallable(data: StudentFormData): Promise<RegisterStudentCallableResponse> {
  const callable = httpsCallable<{ student: StudentFormData }, RegisterStudentCallableResponse>(
    cloudFunctions,
    "registerStudentPublic",
  );
  const result = await callable({ student: data });
  return result.data;
}

async function getParentChildrenViaCallable(
  fatherMobile: string,
  motherMobile: string,
): Promise<ParentChildStudent[]> {
  const callable = httpsCallable<ParentChildrenCallableRequest, ParentChildrenCallableResponse>(
    cloudFunctions,
    "getParentChildrenPublic",
  );
  const result = await callable({ fatherMobile, motherMobile });
  return result.data?.rows ?? [];
}

async function upsertParentPhotos(
  phone: string,
  fatherPhotoUrl: string | null,
  motherPhotoUrl: string | null,
  fatherEmail?: string | null,
  motherEmail?: string | null,
  parentIdNumber?: string | null,
  fatherName?: string | null,
): Promise<void> {
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedPhone) return;
  
  const payload: Record<string, unknown> = { phone: normalizedPhone };
  if (fatherPhotoUrl) payload.fatherPhotoUrl = fatherPhotoUrl;
  if (motherPhotoUrl) payload.motherPhotoUrl = motherPhotoUrl;
  if (fatherEmail != null) payload.fatherEmail = fatherEmail;
  if (motherEmail != null) payload.motherEmail = motherEmail;
  if (parentIdNumber) payload.parentIdNumber = parentIdNumber;
  // Write denormalised fields so Flutter app can read parent info directly
  if (fatherName) payload.name = fatherName;
  payload.mobile = normalizedPhone;
  payload.phoneDigits = normalizedPhone;
  payload.phoneLast10 = normalizedPhone;

  await setDoc(doc(db, PARENTS_COLLECTION, normalizedPhone), payload, { merge: true });
}

/**
 * Add a student Firestore doc ID to the parent's `studentIds` array.
 * Creates/upserts the parent doc keyed by father's mobile number.
 * Called automatically after each student admission.
 */
async function upsertParentStudentIds(
  phone: string,
  studentDocId: string,
  studentName: string,
  parentIdNumber: string,
  fatherName: string,
): Promise<void> {
  const normalizedPhone = normalizePhoneNumber(phone);
  if (!normalizedPhone || !studentDocId) return;
  const { arrayUnion } = await import("firebase/firestore");
  
  const payload: Record<string, unknown> = {
    phone: normalizedPhone,
    parentIdNumber,
    name: fatherName,
    mobile: normalizedPhone,
    phoneDigits: normalizedPhone,
    phoneLast10: normalizedPhone,
    studentIds: arrayUnion(studentDocId),
    updatedAt: serverTimestamp(),
  };
  
  await setDoc(doc(db, PARENTS_COLLECTION, normalizedPhone), payload, { merge: true });
}


/**
 * Migrates a student's ID from one parent phone document to another.
 * Called when fatherMobile is changed on a student record.
 *
 * Case 1 — new phone already exists in parents:
 *   - Remove studentDocId from old phone's studentIds.
 *   - Add studentDocId to new phone's studentIds.
 *
 * Case 2 — new phone does NOT exist in parents:
 *   - Create a new parent doc at newPhone with basic profile fields only
 *     (name, parentIdNumber) and studentIds: [studentDocId].
 *   - Remove studentDocId from old phone's studentIds.
 *
 * In both cases: if the old phone's studentIds becomes empty, delete it.
 */
async function migrateParentPhone(
  oldPhone: string,
  newPhone: string,
  studentDocId: string,
  parentName: string,
  parentIdNumber: string,
): Promise<void> {
  const { arrayUnion, arrayRemove } = await import("firebase/firestore");

  const normOld = normalizePhoneNumber(oldPhone);
  const normNew = normalizePhoneNumber(newPhone);

  // Nothing to do if phones are the same or either is empty.
  if (!normOld || !normNew || normOld === normNew) return;

  // Fetch old parent doc first so we can copy profile fields (photos etc.) into the new doc.
  const oldParentDoc = await findParentByPhoneCandidates(normOld);
  const oldData = oldParentDoc ? (oldParentDoc.data() as Record<string, unknown>) : {};

  // Step 1: Handle the NEW phone parent document
  const newParentRef = doc(db, PARENTS_COLLECTION, normNew);
  const newParentSnap = await getDoc(newParentRef);

  if (newParentSnap.exists()) {
    // Case 1: new phone already has a parent doc — just add this student.
    await updateDoc(newParentRef, {
      studentIds: arrayUnion(studentDocId),
      updatedAt: serverTimestamp(),
    });
  } else {
    // Case 2: new phone doesn't exist — create a new parent doc.
    // Copy profile fields from old doc; exclude session/device/token data.
    const newParentPayload: Record<string, unknown> = {
      phone: normNew,
      mobile: normNew,
      phoneDigits: normNew,
      phoneLast10: normNew,
      name: parentName || oldData.name || "",
      parentIdNumber: parentIdNumber || oldData.parentIdNumber || "",
      studentIds: [studentDocId],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // Copy photo URLs if they exist on the old doc.
    const fatherPhotoUrl = oldData.fatherPhotoUrl ?? oldData.fatherPhoto ?? null;
    const motherPhotoUrl = oldData.motherPhotoUrl ?? oldData.motherPhoto ?? null;
    if (fatherPhotoUrl) newParentPayload.fatherPhotoUrl = fatherPhotoUrl;
    if (motherPhotoUrl) newParentPayload.motherPhotoUrl = motherPhotoUrl;

    // Copy email fields if present.
    if (oldData.fatherEmail) newParentPayload.fatherEmail = oldData.fatherEmail;
    if (oldData.motherEmail) newParentPayload.motherEmail = oldData.motherEmail;

    await setDoc(newParentRef, newParentPayload);
  }

  // Step 2: Remove student from OLD phone parent document
  if (!oldParentDoc) return; // Old parent doc doesn't exist — nothing to clean up.

  const oldStudentIds: string[] = Array.isArray(oldData.studentIds)
    ? (oldData.studentIds as string[])
    : [];

  const remaining = oldStudentIds.filter((sid) => sid !== studentDocId);

  if (remaining.length === 0) {
    // No students left — delete the old parent doc entirely.
    await deleteDoc(oldParentDoc.ref);
  } else {
    // Still has other students — just remove this one.
    await updateDoc(oldParentDoc.ref, {
      studentIds: arrayRemove(studentDocId),
      updatedAt: serverTimestamp(),
    });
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
  const normalized = normalizePhoneNumber(fatherMobile);
  if (normalized.length < 10) {
    console.warn("[lookupParentPhotos] skipped: phone shorter than 10 digits", {
      input: fatherMobile,
      normalized,
    });
    return { fatherPhotoUrl: null, motherPhotoUrl: null, found: false };
  }
  console.warn("[lookupParentPhotos] start", { input: fatherMobile, normalized });

  let fromCallable: ParentRecord | null = null;
  let fromParents: ParentRecord | null = null;
  let fromStudents: ParentRecord | null = null;

  try {
    fromCallable = await getParentPhotosViaCallable(normalized);
  } catch (error) {
    console.error("[lookupParentPhotos] callable lookup failed", {
      input: fatherMobile,
      normalized,
      error,
    });
  }

  if (fromCallable) {
    console.warn("[lookupParentPhotos] result", {
      input: fatherMobile,
      normalized,
      source: "callable",
      hasFatherPhoto: !!fromCallable.fatherPhotoUrl,
      hasMotherPhoto: !!fromCallable.motherPhotoUrl,
    });
    return {
      fatherPhotoUrl: fromCallable.fatherPhotoUrl,
      motherPhotoUrl: fromCallable.motherPhotoUrl,
      found: true,
    };
  }

  try {
    fromParents = await getParentPhotosByPhone(normalized);
  } catch (error) {
    console.error("[lookupParentPhotos] parents lookup failed", {
      input: fatherMobile,
      normalized,
      error,
    });
  }

  if (!fromParents) {
    try {
      fromStudents = await getParentPhotosFromStudents(normalized);
    } catch (error) {
      console.error("[lookupParentPhotos] students lookup failed", {
        input: fatherMobile,
        normalized,
        error,
      });
    }
  }

  const record = fromParents ?? fromStudents;
  console.warn("[lookupParentPhotos] result", {
    input: fatherMobile,
    normalized,
    source: fromParents ? "parents" : fromStudents ? "students" : "none",
    hasFatherPhoto: !!record?.fatherPhotoUrl,
    hasMotherPhoto: !!record?.motherPhotoUrl,
  });

  if (!record) return { fatherPhotoUrl: null, motherPhotoUrl: null, found: false };
  return { fatherPhotoUrl: record.fatherPhotoUrl, motherPhotoUrl: record.motherPhotoUrl, found: true };
}

export async function lookupFullParentDetailsByPhone(phone: string): Promise<Partial<StudentFormData> | null> {
  const normalized = normalizePhoneNumber(phone);
  if (!normalized || normalized.length < 10) return null;

  try {
    const qFather = query(collection(db, STUDENTS_COLLECTION), where("fatherMobile", "==", normalized), limit(1));
    const snapFather = await getDocs(qFather);
    if (!snapFather.empty) {
      return snapFather.docs[0].data() as Partial<StudentFormData>;
    }

    const qMother = query(collection(db, STUDENTS_COLLECTION), where("motherMobile", "==", normalized), limit(1));
    const snapMother = await getDocs(qMother);
    if (!snapMother.empty) {
      return snapMother.docs[0].data() as Partial<StudentFormData>;
    }
  } catch (err) {
    console.error("Failed to lookup full parent details", err);
  }
  return null;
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
  try {
    const response = await getParentMetaViaCallable();
    if (readString(response.parentIdNumber)) {
      return response.parentIdNumber;
    }
  } catch {
    // Fallback to direct query for environments where callable is unavailable.
  }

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
  try {
    const response = await getAdmissionMetaViaCallable({
      batch: "",
      completionYear: "",
      classApplyingFor: "",
    });
    if (Number.isFinite(response.admissionNumber)) {
      return response.admissionNumber;
    }
  } catch {
    // Fallback to direct query for environments where callable is unavailable.
  }

  const snapshot = await getDocs(collection(db, STUDENTS_COLLECTION));
  let maxAdmission = 699;
  snapshot.docs.forEach((docSnap) => {
    const row = docSnap.data() as Partial<StudentFormData>;
    const raw = String(row.admissionNumber ?? "").trim();
    if (!/^\d+$/.test(raw)) return;
    const parsed = Number(raw);
    if (parsed > maxAdmission) maxAdmission = parsed;
  });
  return maxAdmission + 1;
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
  try {
    const response = await getAdmissionMetaViaCallable(data);
    return response.registrationNumber ?? "";
  } catch {
    // Fallback to direct query for environments where callable is unavailable.
  }

  const batch = data.batch?.trim();
  const completion = twoDigitYear(data.completionYear);

  if (!batch || !completion) return "";

  const q = query(collection(db, STUDENTS_COLLECTION), where("batch", "==", batch));
  const snapshot = await getDocs(q);

  const prefix = `${batch}${completion}`;

  try {
    const counterDoc = await getDoc(doc(db, COUNTERS_COLLECTION, `REG_${prefix}`));
    if (counterDoc.exists()) {
      const availableGaps: number[] = counterDoc.data().availableGaps ?? [];
      if (availableGaps.length > 0) {
        availableGaps.sort((a, b) => a - b);
        return `${prefix}${leftPadSerial(availableGaps[0])}`;
      }
    }
  } catch (err) {
    console.error("Failed to fetch available gaps:", err);
  }

  let maxSerial = 0;

  snapshot.docs.forEach((docSnap) => {
    const row = docSnap.data() as Partial<StudentFormData>;
    const regNo = String(row.registrationNumber ?? "").trim();
    if (regNo.startsWith(prefix)) {
      const serialStr = regNo.slice(prefix.length);
      if (/^\d+$/.test(serialStr)) {
        const serial = parseInt(serialStr, 10);
        if (serial > maxSerial) maxSerial = serial;
      }
    }
  });

  const serial = leftPadSerial(maxSerial + 1);
  return `${prefix}${serial}`;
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

  try {
    return await getParentChildrenViaCallable(father, mother);
  } catch {
    // Fallback to direct query for local/dev environments.
  }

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
export async function saveStudent(data: StudentFormData): Promise<StudentFormData & { id: string }> {
  const registrationNumber = await getNextRegistrationNumber({
    batch: data.batch,
    completionYear: data.completionYear,
    classApplyingFor: data.classApplyingFor,
  });

  const reg = registrationNumber || data.admissionNumber;
  const phone = normalizePhoneNumber(data.fatherMobile);

  // 1. Student photo (always per-student)
  const studentPhotoUrl = await uploadStudentPhoto(data.studentPhoto, reg);

  // 2. Parent photos — reuse if phone already registered
  let fatherPhotoUrl: string | null = null;
  let motherPhotoUrl: string | null = null;

  if (phone) {
    const existing = await getParentPhotosViaCallable(phone);
    if (existing) {
      // Reuse existing parent photos; only re-upload if new ones were explicitly provided
      fatherPhotoUrl = data.fatherPhoto?.startsWith("data:")
        ? await uploadParentPhoto(data.fatherPhoto, phone, "father")
        : existing.fatherPhotoUrl;
      motherPhotoUrl = data.motherPhoto?.startsWith("data:")
        ? await uploadParentPhoto(data.motherPhoto, phone, "mother")
        : existing.motherPhotoUrl;
    } else {
      // First time registering this parent — upload both photos
      [fatherPhotoUrl, motherPhotoUrl] = await Promise.all([
        uploadParentPhoto(data.fatherPhoto, phone, "father"),
        uploadParentPhoto(data.motherPhoto, phone, "mother"),
      ]);
    }
  }

  // New students join the current academic year (none before the first promotion).
  const yearSnap = await getDoc(doc(db, ACADEMIC_YEAR_SETTINGS_COLLECTION, ACADEMIC_YEAR_SETTINGS_DOC));
  const academicYear = currentYearKey(yearSnap.exists() ? (yearSnap.data() as AcademicYearSettings) : null);

  const payload: StudentFormData = {
    ...data,
    registrationNumber,
    studentPhoto: studentPhotoUrl,
    fatherPhoto: fatherPhotoUrl,
    motherPhoto: motherPhotoUrl,
    parentIdNumber: data.parentIdNumber,
    ...(academicYear ? { academicYear } : {}),
  };

  const saved = await registerStudentViaCallable(payload);
  
  // Fetch the complete saved student record from Firestore to ensure we have all updated data including photo URLs
  const studentDoc = await getDoc(doc(db, STUDENTS_COLLECTION, saved.id));
  if (!studentDoc.exists()) {
    throw new Error("Student record not found after creation");
  }

  return {
    id: saved.id,
    ...(studentDoc.data() as StudentFormData),
  };
}

/**
 * The whole students collection, shared by subscribeStudents(), fetchStudents()
 * and the fee-collection name search, so it is downloaded once per visit
 * instead of once per page (see sharedSubscription.ts).
 */
export const sharedStudentsQuery = createSharedQuery(() => query(collection(db, STUDENTS_COLLECTION)));

// Fetch all students once (used for initial load).
export async function fetchStudents(): Promise<(StudentFormData & { id: string; status: string })[]> {
  const snapshot = await sharedStudentsQuery.getOnce();
  const rows = snapshot.docs.map((d) => ({
    id: d.id,
    status: "Active",
    ...(d.data() as StudentFormData & { createdAt?: unknown }),
  }));

  rows.sort((a, b) => {
    const aTs = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    const bTs = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    return bTs - aTs;
  });

  return rows;
}

// Subscribe to real-time student updates. Returns an unsubscribe function.
export function subscribeStudents(
  callback: (students: (StudentFormData & { id: string; status: string })[]) => void,
  onError?: (error: unknown) => void,
): Unsubscribe {
  return sharedStudentsQuery.listen(
    (snapshot) => {
      const students = snapshot.docs.map((d) => ({
        id: d.id,
        status: "Active",
        ...(d.data() as StudentFormData & { createdAt?: unknown }),
      }));

      students.sort((a, b) => {
        const aTs = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const bTs = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return bTs - aTs;
      });

      callback(students);
    },
    (error) => {
      console.error("[subscribeStudents] snapshot listener failed", error);
      if (onError) onError(error);
    },
  );
}

// Update an existing student record.
export async function updateStudent(id: string, data: Partial<StudentFormData>): Promise<void> {
  const updates: Partial<StudentFormData> = { ...data };
  const reg = readString(data.registrationNumber) ?? readString(data.admissionNumber) ?? id;
  const normalizedPhone = normalizePhoneNumber(readString(data.fatherMobile) ?? null);
  const parentIdentifier = normalizedPhone || reg;

  // Fetch old phone BEFORE any writes so we can migrate the parent doc if needed.
  let oldFatherMobile: string | null = null;
  if (data.fatherMobile !== undefined) {
    const currentSnap = await getDoc(doc(db, STUDENTS_COLLECTION, id));
    if (currentSnap.exists()) {
      const cur = currentSnap.data() as Partial<StudentFormData>;
      oldFatherMobile = normalizePhoneNumber(readString(cur.fatherMobile) ?? null);
    }
  }

  let updatedParentPhotos = false;

  if (typeof updates.studentPhoto === "string" && updates.studentPhoto.startsWith("data:")) {
    updates.studentPhoto = await uploadStudentPhoto(updates.studentPhoto, reg);
  }

  if (typeof updates.fatherPhoto === "string" && updates.fatherPhoto.startsWith("data:")) {
    updates.fatherPhoto = await uploadParentPhoto(updates.fatherPhoto, parentIdentifier, "father");
    updatedParentPhotos = true;
  }

  if (typeof updates.motherPhoto === "string" && updates.motherPhoto.startsWith("data:")) {
    updates.motherPhoto = await uploadParentPhoto(updates.motherPhoto, parentIdentifier, "mother");
    updatedParentPhotos = true;
  }

  // Recalculate parentId if fatherMobile or parentIdNumber is being updated
  if (updates.fatherMobile !== undefined || updates.parentIdNumber !== undefined) {
    const newFatherMobile = normalizePhoneNumber(readString(updates.fatherMobile) ?? null);
    const newParentIdNumber = typeof updates.parentIdNumber === "string" ? updates.parentIdNumber.trim() : "";
    
    if (newFatherMobile) {
      (updates as any).parentId = newFatherMobile;
    } else if (newParentIdNumber) {
      (updates as any).parentId = newParentIdNumber;
    }
  }


  if (reg !== id) {
    // Document ID needs to change (Registration Number was updated)
    const newDocRef = doc(db, STUDENTS_COLLECTION, reg);
    const oldDocRef = doc(db, STUDENTS_COLLECTION, id);
    
    const [newSnap, oldSnap] = await Promise.all([
      getDoc(newDocRef),
      getDoc(oldDocRef)
    ]);
    
    if (oldSnap.exists()) {
      if (newSnap.exists()) {
        const newData = newSnap.data() || {};
        const oldData = oldSnap.data() || {};
        const oldAdm = oldData.admissionNumber ? String(oldData.admissionNumber).trim() : null;
        const newAdm = newData.admissionNumber ? String(newData.admissionNumber).trim() : null;
        const oldAadhaar = oldData.aadhaarNumber ? String(oldData.aadhaarNumber).trim() : null;
        const newAadhaar = newData.aadhaarNumber ? String(newData.aadhaarNumber).trim() : null;
        const oldPhone = oldData.fatherMobile ? String(oldData.fatherMobile).trim() : null;
        const newPhone = newData.fatherMobile ? String(newData.fatherMobile).trim() : null;
        const oldName = oldData.studentFullName ? String(oldData.studentFullName).trim().toLowerCase() : null;
        const newName = newData.studentFullName ? String(newData.studentFullName).trim().toLowerCase() : null;

        const isSameStudent = 
          (newAdm && oldAdm && newAdm === oldAdm) ||
          (newAadhaar && oldAadhaar && newAadhaar === oldAadhaar) ||
          (oldName && newName && oldName === newName && oldPhone && newPhone && oldPhone === newPhone);

        if (!isSameStudent) {
          throw new Error(`Cannot update: Another student (Admission No: ${newData.admissionNumber || 'Unknown'}) already uses Registration Number ${reg}`);
        }
      }
      // Migrate all data to new ID
      const mergedData = { ...oldSnap.data(), ...updates };
      
      if (!mergedData.parentId) {
        mergedData.parentId = normalizePhoneNumber(mergedData.fatherMobile) || mergedData.parentIdNumber;
      } else if (updates.fatherMobile !== undefined) {
        mergedData.parentId = normalizePhoneNumber(updates.fatherMobile) || mergedData.parentIdNumber;
      }

      await setDoc(newDocRef, mergedData);
      await deleteDoc(oldDocRef);
    } else {
      // Old document was already deleted (stale UI state), just merge updates into the new ID
      await setDoc(newDocRef, updates, { merge: true });
    }
  } else {
    // ID hasn't changed, use setDoc with merge: true to prevent "No document to update" errors on stale UI
    await setDoc(doc(db, STUDENTS_COLLECTION, id), updates, { merge: true });
  }

  // If we uploaded new parent photos, ensure the parents collection is also updated with the new URLs
  // This ensures other students sharing this parent get the new cache-busted URL as well
  if (updatedParentPhotos && normalizedPhone) {
    await upsertParentPhotos(
      normalizedPhone,
      typeof updates.fatherPhoto === "string" ? updates.fatherPhoto : null,
      typeof updates.motherPhoto === "string" ? updates.motherPhoto : null,
      typeof updates.fatherEmail === "string" ? updates.fatherEmail : undefined,
      typeof updates.motherEmail === "string" ? updates.motherEmail : undefined,
      typeof updates.parentIdNumber === "string" ? updates.parentIdNumber : undefined,
      typeof updates.fatherName === "string" ? updates.fatherName : undefined
    );
  }

  // Migrate parent phone if fatherMobile changed.
  if (oldFatherMobile && normalizedPhone && oldFatherMobile !== normalizedPhone) {
    const studentDocId = reg !== id ? reg : id;
    const parentName = typeof updates.fatherName === "string" ? updates.fatherName : "";
    const parentIdNum = typeof updates.parentIdNumber === "string" ? updates.parentIdNumber : "";
    await migrateParentPhone(oldFatherMobile, normalizedPhone, studentDocId, parentName, parentIdNum);
  }
}

// Delete from Cloudinary
async function deleteFromCloudinary(publicId: string): Promise<void> {
  try {
    const deleteAsset = httpsCallable(cloudFunctions, "deleteCloudinaryAsset");
    const fullPublicId = publicId.includes("student") ? `schoolgate/students/${publicId}` : `schoolgate/parents/${publicId}`;
    console.log(`[Cloudinary Cleanup] Deleting: ${fullPublicId}`);
    await deleteAsset({ public_id: fullPublicId });
  } catch (err) {
    console.warn(`Failed to delete Cloudinary asset (${publicId}):`, err);
  }
}

// Delete a student record completely: removes from DB, Cloudinary, and cleans up parent records.
export async function deleteStudent(id: string): Promise<void> {
  try {
    // Fetch the student document by its ID
    const studentDocRef = doc(db, STUDENTS_COLLECTION, id);
    const studentDocSnap = await getDoc(studentDocRef);
    
    if (!studentDocSnap.exists()) {
      throw new Error(`Student ${id} not found`);
    }

    await cleanupRemovedStudent(id, studentDocSnap.data() as Partial<StudentFormData>);

    // Step 3: Delete the student document itself
    await deleteDoc(studentDocRef);

    console.log(`Student ${id} deleted successfully with all related data cleaned up`);
  } catch (err) {
    console.error(`Error deleting student ${id}:`, err);
    throw err;
  }
}

/** Students who finished school and wait for their TC (see academicYearService). */
const LEAVING_STUDENTS_COLLECTION = "leavingStudents";

/**
 * Clean up after a student record is removed for good (from the student list
 * or from the Ready to Leave list): delete the student's photo and drop the
 * student from the parent record, deleting the parent when no child is left
 * (children on the Ready to Leave list still count). Fee bills are kept.
 */
export async function cleanupRemovedStudent(id: string, data: Partial<StudentFormData>): Promise<void> {
    const student = { ...data, id } as StudentFormData & { id: string };

    // Step 1: Delete student photos from Cloudinary
    if (student.registrationNumber) {
      await deleteFromCloudinary(`${student.registrationNumber}_student`);
    }

    // Step 2: Maintain parent->studentIds and delete parent when no children remain
    const parentPhones = new Set<string>();
    const fatherPhone = normalizePhoneNumber(student.fatherMobile);
    const motherPhone = normalizePhoneNumber(student.motherMobile);
    if (fatherPhone) parentPhones.add(fatherPhone);
    if (motherPhone) parentPhones.add(motherPhone);

    for (const phone of parentPhones) {
      const parentDoc = await findParentByPhoneCandidates(phone);
      if (!parentDoc) continue;

      const parentData = parentDoc.data() as Record<string, unknown>;
      const rawStudentIds = Array.isArray(parentData.studentIds)
        ? parentData.studentIds.filter((value): value is string => typeof value === "string")
        : [];

      const remainingIds = rawStudentIds.filter((studentId) => studentId !== id);

      if (rawStudentIds.length > 0) {
        if (remainingIds.length === 0) {
          await deleteFromCloudinary(`${phone}_father`);
          await deleteFromCloudinary(`${phone}_mother`);
          await deleteDoc(parentDoc.ref);
        } else {
          await updateDoc(parentDoc.ref, {
            studentIds: remainingIds,
            updatedAt: serverTimestamp(),
          });
        }
        continue;
      }

      // Legacy parent docs without studentIds: derive children from the students
      // collection and the Ready to Leave list.
      const linked = await Promise.all(
        [STUDENTS_COLLECTION, LEAVING_STUDENTS_COLLECTION].flatMap((col) => [
          getDocs(query(collection(db, col), where("fatherMobile", "==", phone))),
          getDocs(query(collection(db, col), where("motherMobile", "==", phone))),
        ]),
      );

      const linkedStudentIds = new Set<string>();
      linked.forEach((snap) => snap.docs.forEach((docSnap) => {
        if (docSnap.id !== id) linkedStudentIds.add(docSnap.id);
      }));

      if (linkedStudentIds.size === 0) {
        await deleteFromCloudinary(`${phone}_father`);
        await deleteFromCloudinary(`${phone}_mother`);
        await deleteDoc(parentDoc.ref);
      } else {
        await updateDoc(parentDoc.ref, {
          studentIds: Array.from(linkedStudentIds),
          updatedAt: serverTimestamp(),
        });
      }
    }
}

// Legacy — kept for backward compat.
export async function getNextSerial(): Promise<number> {
  return getNextAdmissionNumber();
}


export async function checkAadhaarExists(aadhaarNumber: string, excludeStudentIds?: string | string[]): Promise<string | false> {
  if (!aadhaarNumber || aadhaarNumber.length !== 12) return false;
  try {
    const q = query(
      collection(db, STUDENTS_COLLECTION),
      where("aadhaarNumber", "==", aadhaarNumber)
    );
    const snap = await getDocs(q);
    if (snap.empty) return false;
    
    if (excludeStudentIds) {
      const excludes = Array.isArray(excludeStudentIds) ? excludeStudentIds : [excludeStudentIds];
      const match = snap.docs.find(doc => !excludes.includes(doc.id));
      return match ? match.id : false;
    }
    return snap.docs[0].id;
  } catch (err) {
    console.error("Error checking Aadhaar existence", err);
    return false;
  }
}

// ─── Pickup Operations ──────────────────────────────────────────────────────
const PICKUPS_COLLECTION = "pickups";

export interface PickupRecord {
  id: string;
  parentIdNumber: string;
  students: { id: string; name: string; registrationNumber: string }[];
  pickedUpBy: {
    name: string;
    relation: string;
    informedToParent: boolean;
  };
  createdAt: Date;
}

export async function recordPickup(
  parentIdNumber: string,
  students: { id: string; name: string; registrationNumber: string }[],
  pickedUpBy: { name: string; relation: string; informedToParent: boolean }
): Promise<void> {
  const payload = {
    parentIdNumber,
    students,
    pickedUpBy,
    createdAt: new Date(),
  };
  await addDoc(collection(db, PICKUPS_COLLECTION), payload);
}

export async function getRecentPickups(): Promise<PickupRecord[]> {
  const threeDaysAgo = new Date();
  threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

  const q = query(
    collection(db, PICKUPS_COLLECTION),
    where("createdAt", ">=", threeDaysAgo),
    orderBy("createdAt", "desc")
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map(d => {
    const data = d.data();
    return {
      id: d.id,
      parentIdNumber: data.parentIdNumber || "",
      students: data.students || [],
      pickedUpBy: data.pickedUpBy || { name: "", relation: "", informedToParent: false },
      createdAt: data.createdAt?.toDate?.() || new Date(data.createdAt),
    };
  });
}

export async function getTodayPickedStudentIds(): Promise<Set<string>> {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const q = query(
    collection(db, PICKUPS_COLLECTION),
    where("createdAt", ">=", todayStart)
  );
  const snapshot = await getDocs(q);
  const ids = new Set<string>();
  snapshot.docs.forEach(d => {
    const students = d.data().students || [];
    students.forEach((s: { id: string }) => ids.add(s.id));
  });
  return ids;
}
