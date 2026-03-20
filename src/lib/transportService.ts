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

export interface Route {
  id?: string;
  busId: string;
  busNumber: string;
  routeName: string; // e.g., "Morning Route", "Evening Route", "Trip 1", "Trip 2"
  stopIds: string[]; // Ordered array of stop IDs
  checkpoints?: RouteCheckpoint[]; // Optional waypoints placed between two stops to force expected road path
  legMetrics?: RouteLegMetric[]; // Computed per-stop metrics
  totalDistanceKm?: number; // Computed route distance
  totalDurationMin?: number; // Computed from stop time intervals
  encodedPolyline?: string; // Precomputed full route geometry (Google polyline format)
  geometryPointCount?: number;
  metricsUpdatedAt?: string;
  uTurnStopIds?: string[]; // Stops where bus makes a U-turn and continues to next stop
  loopToStart?: boolean; // Return from final stop back to first stop
  departureTime: string; // HH:mm format
  tripType: "morning" | "evening" | "custom";
  isActive: boolean;
  createdAt?: any;
}

export interface RouteCheckpoint {
  id: string;
  fromStopId: string;
  toStopId: string;
  lat: number;
  lng: number;
  note?: string;
}

export interface RouteLegMetric {
  fromStopId: string;
  toStopId: string;
  distanceKm: number;
  durationMin?: number;
}

export interface BusStopAssignment {
  id?: string;
  busId: string;
  busNumber: string;
  stopId: string;
  morningTime: string;
  eveningTime: string;
  busFee?: number;
  morningOrder?: number;
  eveningOrder?: number;
  createdAt?: any;
}

const BUSES = "buses";
const STOPS = "busStops";
const ROUTES = "routes";
const BUS_STOP_ASSIGNMENTS = "busStopAssignments";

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

// ── Bus Stop Assignment CRUD ─────────────────────────────────────────────────

export async function addBusStopAssignment(assignment: Omit<BusStopAssignment, "id">): Promise<string> {
  const ref = await addDoc(collection(db, BUS_STOP_ASSIGNMENTS), {
    ...assignment,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateBusStopAssignment(id: string, assignment: Partial<BusStopAssignment>): Promise<void> {
  await updateDoc(doc(db, BUS_STOP_ASSIGNMENTS, id), assignment);
}

export async function deleteBusStopAssignment(id: string): Promise<void> {
  await deleteDoc(doc(db, BUS_STOP_ASSIGNMENTS, id));
}

export function subscribeBusStopAssignments(callback: (assignments: BusStopAssignment[]) => void): Unsubscribe {
  const q = query(collection(db, BUS_STOP_ASSIGNMENTS), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusStopAssignment, "id">) })));
  });
}

// ── Route CRUD ──────────────────────────────────────────────────────────────────

export async function addRoute(route: Omit<Route, "id">): Promise<string> {
  const ref = await addDoc(collection(db, ROUTES), { ...route, createdAt: serverTimestamp() });
  return ref.id;
}

export async function updateRoute(id: string, route: Partial<Route>): Promise<void> {
  await updateDoc(doc(db, ROUTES, id), route);
}

export async function deleteRoute(id: string): Promise<void> {
  await deleteDoc(doc(db, ROUTES, id));
}

export function subscribeRoutes(callback: (routes: Route[]) => void): Unsubscribe {
  const q = query(collection(db, ROUTES), orderBy("createdAt", "asc"));
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Route, "id">) })));
  });
}

export async function fetchRoutes(): Promise<Route[]> {
  const snap = await getDocs(collection(db, ROUTES));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Route, "id">) }));
}

export async function fetchRoutesByBusId(busId: string): Promise<Route[]> {
  const q = query(collection(db, ROUTES), orderBy("createdAt", "asc"));
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Route, "id">) }))
    .filter((route) => route.busId === busId);
}
