import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import type { StudentFormData } from "@/lib/admissionTypes";
import { db } from "@/lib/firebase";

const STOCK_ITEMS_COLLECTION = "stockItems";
const STOCK_TRANSACTIONS_COLLECTION = "stockTransactions";
const STUDENTS_COLLECTION = "students";

export type StockUnit = "pcs" | "sets" | "books" | "pairs" | "kg";

export interface StockItem {
  id: string;
  name: string;
  category: string;
  unit: StockUnit;
  currentStock: number;
  isActive: boolean;
}

export interface StockTransaction {
  id: string;
  itemId: string;
  itemName: string;
  type: "stock_in" | "distribution_bulk" | "distribution_individual";
  quantity: number;
  remarks: string;
  classApplyingFor?: string;
  studentId?: string;
  studentName?: string;
  studentCode?: string;
  recipientsCount?: number;
  createdAt?: unknown;
}

export interface StudentLookup {
  id: string;
  studentFullName: string;
  classApplyingFor: string;
  section: string;
  admissionNumber: string;
  registrationNumber: string;
}

interface CreateStockItemInput {
  name: string;
  category: string;
  unit: StockUnit;
  openingStock: number;
}

interface AddStockInput {
  itemId: string;
  quantity: number;
  remarks?: string;
}

interface DistributeBulkInput {
  itemId: string;
  classApplyingFor: string;
  quantityPerStudent: number;
  remarks?: string;
}

interface DistributeIndividualInput {
  itemId: string;
  quantity: number;
  student: StudentLookup;
  remarks?: string;
}

function sanitizeCount(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.floor(value));
}

function toStockItem(id: string, data: Record<string, unknown>): StockItem {
  return {
    id,
    name: String(data.name ?? ""),
    category: String(data.category ?? ""),
    unit: (data.unit as StockUnit) ?? "pcs",
    currentStock: Number(data.currentStock ?? 0),
    isActive: Boolean(data.isActive ?? true),
  };
}

function toStudentLookup(id: string, data: StudentFormData): StudentLookup {
  return {
    id,
    studentFullName: data.studentFullName || "",
    classApplyingFor: data.classApplyingFor || "",
    section: data.section || "",
    admissionNumber: data.admissionNumber || "",
    registrationNumber: data.registrationNumber || "",
  };
}

export function subscribeStockItems(callback: (items: StockItem[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, STOCK_ITEMS_COLLECTION), orderBy("name", "asc"));
  return onSnapshot(
    q,
    (snapshot) => {
      callback(snapshot.docs.map((row) => toStockItem(row.id, row.data() as Record<string, unknown>)));
    },
    (error) => {
      console.error("[subscribeStockItems] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

export function subscribeStockTransactions(callback: (rows: StockTransaction[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  const q = query(collection(db, STOCK_TRANSACTIONS_COLLECTION), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snapshot) => {
      callback(snapshot.docs.map((row) => ({ id: row.id, ...(row.data() as Omit<StockTransaction, "id">) })));
    },
    (error) => {
      console.error("[subscribeStockTransactions] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

export async function createStockItem(input: CreateStockItemInput): Promise<string> {
  const openingStock = sanitizeCount(input.openingStock);

  const ref = await addDoc(collection(db, STOCK_ITEMS_COLLECTION), {
    name: input.name.trim(),
    category: input.category.trim(),
    unit: input.unit,
    currentStock: openingStock,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (openingStock > 0) {
    await addDoc(collection(db, STOCK_TRANSACTIONS_COLLECTION), {
      itemId: ref.id,
      itemName: input.name.trim(),
      type: "stock_in",
      quantity: openingStock,
      remarks: "Opening stock",
      createdAt: serverTimestamp(),
    });
  }

  return ref.id;
}

export async function addStock(input: AddStockInput): Promise<void> {
  const quantity = sanitizeCount(input.quantity);
  if (quantity <= 0) throw new Error("Stock quantity must be greater than zero");

  const itemRef = doc(db, STOCK_ITEMS_COLLECTION, input.itemId);

  await runTransaction(db, async (tx) => {
    const itemSnap = await tx.get(itemRef);
    if (!itemSnap.exists()) throw new Error("Stock item not found");

    const item = toStockItem(itemSnap.id, itemSnap.data() as Record<string, unknown>);
    tx.update(itemRef, {
      currentStock: item.currentStock + quantity,
      updatedAt: serverTimestamp(),
    });

    const movementRef = doc(collection(db, STOCK_TRANSACTIONS_COLLECTION));
    tx.set(movementRef, {
      itemId: item.id,
      itemName: item.name,
      type: "stock_in",
      quantity,
      remarks: input.remarks?.trim() || "Stock added",
      createdAt: serverTimestamp(),
    });
  });
}

export async function fetchStudentCountByClass(classApplyingFor: string): Promise<number> {
  const q = query(
    collection(db, STUDENTS_COLLECTION),
    where("classApplyingFor", "==", classApplyingFor.trim()),
  );
  const snapshot = await getDocs(q);
  return snapshot.size;
}

export async function distributeStockToClass(input: DistributeBulkInput): Promise<{ recipientsCount: number; totalIssued: number }> {
  const classApplyingFor = input.classApplyingFor.trim();
  const quantityPerStudent = sanitizeCount(input.quantityPerStudent);

  if (!classApplyingFor) throw new Error("Class is required");
  if (quantityPerStudent <= 0) throw new Error("Quantity per student must be greater than zero");

  const studentsQ = query(
    collection(db, STUDENTS_COLLECTION),
    where("classApplyingFor", "==", classApplyingFor),
  );
  const studentSnapshot = await getDocs(studentsQ);
  const recipientsCount = studentSnapshot.size;

  if (recipientsCount === 0) {
    throw new Error("No students found in selected class");
  }

  const totalIssued = recipientsCount * quantityPerStudent;
  const itemRef = doc(db, STOCK_ITEMS_COLLECTION, input.itemId);

  await runTransaction(db, async (tx) => {
    const itemSnap = await tx.get(itemRef);
    if (!itemSnap.exists()) throw new Error("Stock item not found");

    const item = toStockItem(itemSnap.id, itemSnap.data() as Record<string, unknown>);
    if (item.currentStock < totalIssued) {
      throw new Error(`Insufficient stock. Available ${item.currentStock}, required ${totalIssued}`);
    }

    tx.update(itemRef, {
      currentStock: item.currentStock - totalIssued,
      updatedAt: serverTimestamp(),
    });

    const movementRef = doc(collection(db, STOCK_TRANSACTIONS_COLLECTION));
    tx.set(movementRef, {
      itemId: item.id,
      itemName: item.name,
      type: "distribution_bulk",
      quantity: totalIssued,
      classApplyingFor,
      recipientsCount,
      remarks: input.remarks?.trim() || `Distributed to class ${classApplyingFor}`,
      createdAt: serverTimestamp(),
    });
  });

  return { recipientsCount, totalIssued };
}

async function findStudentByExactField(field: "admissionNumber" | "registrationNumber", code: string): Promise<StudentLookup | null> {
  const q = query(
    collection(db, STUDENTS_COLLECTION),
    where(field, "==", code),
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return null;

  const row = snapshot.docs[0];
  return toStudentLookup(row.id, row.data() as StudentFormData);
}

export async function findStudentByBarcode(rawCode: string): Promise<StudentLookup | null> {
  const code = rawCode.trim();
  if (!code) return null;

  let candidate = code;
  try {
    const parsed = JSON.parse(code) as Record<string, unknown>;
    if (typeof parsed.registrationNumber === "string") candidate = parsed.registrationNumber;
    else if (typeof parsed.admissionNumber === "string") candidate = parsed.admissionNumber;
    else if (typeof parsed.code === "string") candidate = parsed.code;
  } catch {
    // Keep candidate as plain text.
  }

  const [byRegistration, byAdmission] = await Promise.all([
    findStudentByExactField("registrationNumber", candidate),
    findStudentByExactField("admissionNumber", candidate),
  ]);

  return byRegistration || byAdmission;
}

export async function distributeStockToStudent(input: DistributeIndividualInput): Promise<void> {
  const quantity = sanitizeCount(input.quantity);
  if (quantity <= 0) throw new Error("Quantity must be greater than zero");

  const itemRef = doc(db, STOCK_ITEMS_COLLECTION, input.itemId);
  const studentRef = doc(db, STUDENTS_COLLECTION, input.student.id);

  await runTransaction(db, async (tx) => {
    const [itemSnap, studentSnap] = await Promise.all([tx.get(itemRef), tx.get(studentRef)]);
    if (!itemSnap.exists()) throw new Error("Stock item not found");
    if (!studentSnap.exists()) throw new Error("Student not found");

    const item = toStockItem(itemSnap.id, itemSnap.data() as Record<string, unknown>);
    if (item.currentStock < quantity) {
      throw new Error(`Insufficient stock. Available ${item.currentStock}, required ${quantity}`);
    }

    tx.update(itemRef, {
      currentStock: item.currentStock - quantity,
      updatedAt: serverTimestamp(),
    });

    const movementRef = doc(collection(db, STOCK_TRANSACTIONS_COLLECTION));
    tx.set(movementRef, {
      itemId: item.id,
      itemName: item.name,
      type: "distribution_individual",
      quantity,
      studentId: input.student.id,
      studentName: input.student.studentFullName,
      studentCode: input.student.registrationNumber || input.student.admissionNumber,
      classApplyingFor: input.student.classApplyingFor,
      remarks: input.remarks?.trim() || "Distributed to individual student",
      createdAt: serverTimestamp(),
    });
  });
}

export async function getStockItemById(itemId: string): Promise<StockItem | null> {
  const itemRef = doc(db, STOCK_ITEMS_COLLECTION, itemId);
  const snap = await getDoc(itemRef);
  if (!snap.exists()) return null;
  return toStockItem(snap.id, snap.data() as Record<string, unknown>);
}
