import {
  collection, addDoc, getDocs, doc, updateDoc, deleteDoc,
  query, orderBy, serverTimestamp, onSnapshot, type Unsubscribe,
} from "firebase/firestore";
import { db } from "./firebase";

export interface Bus {
  id?: string;
  busNumber: string;
  /** @deprecated use Staff.assignedBusId – kept for backwards compat */
  driverName?: string;
  /** @deprecated use Staff.assignedBusId – kept for backwards compat */
  driverPhone?: string;
  capacity: number;
  isActive: boolean;
}

export interface BusStop {
  id?: string;
  name: string;
  lat: number;
  lng: number;
  morningTime: string;
  eveningTime: string;
  landmark: string;
  busId: string;
  busNumber: string;
  morningOrder?: number;
  eveningOrder?: number;
  busFee: number;
}

const BUSES = "buses";
const STOPS = "busStops";

// ── Bus CRUD ─────────────────────────────────────────────────────────────────

export async function addBus(bus: Omit<Bus, "id">): Promise<string> {
  const ref = await addDoc(collection(db, BUSES), { ...bus, createdAt: serverTimestamp() });
  return ref.id;
}

export async function updateBus(id: string, bus: Partial<Bus>): Promise<void> {
  await updateDoc(doc(db, BUSES, id), bus);
}

export async function deleteBus(id: string): Promise<void> {
  await deleteDoc(doc(db, BUSES, id));
}

export function subscribeBuses(callback: (buses: Bus[]) => void): Unsubscribe {
  const q = query(collection(db, BUSES), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Bus, "id">) })));
  });
}

// ── Stop CRUD ─────────────────────────────────────────────────────────────────

export async function addStop(stop: Omit<BusStop, "id">): Promise<string> {
  const ref = await addDoc(collection(db, STOPS), { ...stop, createdAt: serverTimestamp() });
  return ref.id;
}

export async function updateStop(id: string, stop: Partial<BusStop>): Promise<void> {
  await updateDoc(doc(db, STOPS, id), stop);
}

export async function deleteStop(id: string): Promise<void> {
  await deleteDoc(doc(db, STOPS, id));
}

export function subscribeStops(callback: (stops: BusStop[]) => void): Unsubscribe {
  const q = query(collection(db, STOPS), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusStop, "id">) })));
  });
}

export async function fetchStops(): Promise<BusStop[]> {
  const snap = await getDocs(collection(db, STOPS));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusStop, "id">) }));
}
