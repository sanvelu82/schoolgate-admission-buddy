import { createSharedSubscription, createSharedQuery } from "./sharedSubscription";

import {
  collection, addDoc, getDocs, doc, updateDoc, deleteDoc,
  query, orderBy, serverTimestamp, onSnapshot, type Unsubscribe, setDoc,
  getDocsFromServer, writeBatch
} from "firebase/firestore";
import { onValue, ref } from "firebase/database";
import { db, rtdb } from "./firebase";
import { planBusRename, type BusRenameData, type BusRenamePlan } from "./busRename";

export interface Bus {
  id?: string;
  busNumber: string;
  /** @deprecated use Staff.assignedBusId – kept for backwards compat */
  driverName?: string;
  /** @deprecated use Staff.assignedBusId – kept for backwards compat */
  driverPhone?: string;
  capacity: number;
  isActive: boolean;
  /** Numbers this bus had before; its record ID never changes. */
  previousNumbers?: string[];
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

export interface BusLocation {
  busId: string;
  latitude: number;
  longitude: number;
  heading?: number;
  speed?: number;
  timestamp?: string;
}

export interface StopAlertGroup {
  id?: string;
  name: string;
  routeId: string;
  busId: string;
  triggerStopId: string;
  targetStopIds: string[];
  isActive: boolean;
  cooldownMinutes?: number;
  createdAt?: any;
  updatedAt?: any;
}

const BUSES = "buses";
const STOPS = "busStops";
const ROUTES = "routes";
const BUS_STOP_ASSIGNMENTS = "busStopAssignments";
const STOP_ALERT_GROUPS = "stopAlertGroups";

function generateSlug(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-');
}

// ── Bus CRUD ─────────────────────────────────────────────────────────────────

export async function addBus(bus: Omit<Bus, "id">): Promise<string> {
  const slug = generateSlug(bus.busNumber);
  await setDoc(doc(db, BUSES, slug), { ...bus, createdAt: serverTimestamp() }, { merge: true });
  return slug;
}

export async function updateBus(id: string, bus: Partial<Bus>): Promise<void> {
  await updateDoc(doc(db, BUSES, id), bus);
}

async function readBusRenameData(): Promise<BusRenameData> {
  // Read from the server so the plan is never based on a stale local cache.
  const read = async (name: string) =>
    (await getDocsFromServer(collection(db, name))).docs.map((d) => ({ ...d.data(), id: d.id }));
  const [buses, students, assignments, routes, stops, staff] = await Promise.all(
    [BUSES, "students", BUS_STOP_ASSIGNMENTS, ROUTES, STOPS, "staff"].map(read),
  );
  return { buses, students, assignments, routes, stops, staff };
}

/** Works out what a rename would change. Reads only. */
export async function previewBusRename(id: string, newNumber: string): Promise<BusRenamePlan> {
  return planBusRename(id, newNumber, await readBusRenameData());
}

/** Saves the bus and the new number on every record in the plan. */
export async function applyBusRename(id: string, bus: Partial<Bus>, plan: BusRenamePlan): Promise<void> {
  // A batch holds at most 500 writes. The bus record goes in the last one, so
  // if an earlier batch fails the bus keeps its old number and Save can be retried.
  const BATCH_LIMIT = 450;
  let batch = writeBatch(db);
  let size = 0;
  for (const update of plan.updates) {
    batch.update(doc(db, update.collection, update.id), { [update.field]: update.value });
    size += 1;
    if (size === BATCH_LIMIT) {
      await batch.commit();
      batch = writeBatch(db);
      size = 0;
    }
  }
  batch.update(doc(db, BUSES, id), { ...bus, previousNumbers: plan.previousNumbers });
  await batch.commit();
}

export async function deleteBus(id: string): Promise<void> {
  await deleteDoc(doc(db, BUSES, id));
}

// One listener shared by every page that shows this list (see sharedSubscription.ts).
const sharedBusesQuery = createSharedQuery(() => query(collection(db, BUSES), orderBy("createdAt", "asc")));

export function subscribeBuses(callback: (buses: Bus[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return sharedBusesQuery.listen(
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Bus, "id">) })));
    },
    (error) => {
      console.error("[subscribeBuses] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

// ── Stop CRUD ─────────────────────────────────────────────────────────────────

export async function addStop(stop: Omit<BusStop, "id">): Promise<string> {
  // Generate sequential ID like SVVSP001, SVVSP002, …
  const snap = await getDocs(collection(db, STOPS));
  let maxNum = 0;
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    if (typeof data.serialNumber === 'number') {
      if (data.serialNumber > maxNum) maxNum = data.serialNumber;
    } else {
      const match = docSnap.id.match(/^SVVSP(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
  });
  const nextNum = maxNum + 1;
  const docId = `SVVSP${String(nextNum).padStart(3, '0')}`;
  await setDoc(doc(db, STOPS, docId), { ...stop, serialNumber: nextNum, createdAt: serverTimestamp() });
  return docId;
}

export async function updateStop(id: string, stop: Partial<BusStop>): Promise<void> {
  await updateDoc(doc(db, STOPS, id), stop);
}

export async function deleteStop(id: string): Promise<void> {
  await deleteDoc(doc(db, STOPS, id));
}

// One listener shared by every page that shows this list (see sharedSubscription.ts).
const sharedStopsQuery = createSharedQuery(() => query(collection(db, STOPS), orderBy("createdAt", "asc")));

export function subscribeStops(callback: (stops: BusStop[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return sharedStopsQuery.listen(
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusStop, "id">) })));
    },
    (error) => {
      console.error("[subscribeStops] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

export async function fetchStops(): Promise<BusStop[]> {
  const snap = await getDocs(collection(db, STOPS));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusStop, "id">) }));
}

// ── Bus Stop Assignment CRUD ─────────────────────────────────────────────────

export async function addBusStopAssignment(assignment: Omit<BusStopAssignment, "id">): Promise<string> {
  const slug = generateSlug(`${assignment.busNumber}-${assignment.stopId}`);
  await setDoc(doc(db, BUS_STOP_ASSIGNMENTS, slug), {
    ...assignment,
    createdAt: serverTimestamp(),
  }, { merge: true });
  return slug;
}

export async function updateBusStopAssignment(id: string, assignment: Partial<BusStopAssignment>): Promise<void> {
  await updateDoc(doc(db, BUS_STOP_ASSIGNMENTS, id), assignment);
}

export async function deleteBusStopAssignment(id: string): Promise<void> {
  await deleteDoc(doc(db, BUS_STOP_ASSIGNMENTS, id));
}

// One listener shared by every page that shows this list (see sharedSubscription.ts).
const sharedAssignmentsQuery = createSharedQuery(() => query(collection(db, BUS_STOP_ASSIGNMENTS), orderBy("createdAt", "asc")));

export function subscribeBusStopAssignments(callback: (assignments: BusStopAssignment[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return sharedAssignmentsQuery.listen(
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BusStopAssignment, "id">) })));
    },
    (error) => {
      console.error("[subscribeBusStopAssignments] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

// ── Route CRUD ──────────────────────────────────────────────────────────────────

export async function addRoute(route: Omit<Route, "id">): Promise<string> {
  // Generate sequential ID like SVVR001, SVVR002, …
  const snap = await getDocs(collection(db, ROUTES));
  let maxNum = 0;
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    if (typeof data.serialNumber === 'number') {
      if (data.serialNumber > maxNum) maxNum = data.serialNumber;
    } else {
      const match = docSnap.id.match(/^SVVR(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
  });
  const nextNum = maxNum + 1;
  const docId = `SVVR${String(nextNum).padStart(3, '0')}`;
  await setDoc(doc(db, ROUTES, docId), { ...route, serialNumber: nextNum, createdAt: serverTimestamp() });
  return docId;
}

export async function updateRoute(id: string, route: Partial<Route>): Promise<void> {
  await updateDoc(doc(db, ROUTES, id), route);
}

export async function deleteRoute(id: string): Promise<void> {
  await deleteDoc(doc(db, ROUTES, id));
}

// One listener shared by every page that shows this list (see sharedSubscription.ts).
const sharedRoutesQuery = createSharedQuery(() => query(collection(db, ROUTES), orderBy("createdAt", "asc")));

export function subscribeRoutes(callback: (routes: Route[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return sharedRoutesQuery.listen(
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Route, "id">) })));
    },
    (error) => {
      console.error("[subscribeRoutes] snapshot failed", error);
      if (onError) onError(error);
    },
  );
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

// ── Stop Alert Groups CRUD ───────────────────────────────────────────────────

export async function addStopAlertGroup(group: Omit<StopAlertGroup, "id">): Promise<string> {
  const ref = await addDoc(collection(db, STOP_ALERT_GROUPS), {
    ...group,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateStopAlertGroup(id: string, group: Partial<StopAlertGroup>): Promise<void> {
  await updateDoc(doc(db, STOP_ALERT_GROUPS, id), {
    ...group,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteStopAlertGroup(id: string): Promise<void> {
  await deleteDoc(doc(db, STOP_ALERT_GROUPS, id));
}

// One listener shared by every page that shows this list (see sharedSubscription.ts).
const sharedStopAlertGroupsQuery = createSharedQuery(() => query(collection(db, STOP_ALERT_GROUPS), orderBy("createdAt", "asc")));

export function subscribeStopAlertGroups(callback: (groups: StopAlertGroup[]) => void, onError?: (error: unknown) => void): Unsubscribe {
  return sharedStopAlertGroupsQuery.listen(
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StopAlertGroup, "id">) })));
    },
    (error) => {
      console.error("[subscribeStopAlertGroups] snapshot failed", error);
      if (onError) onError(error);
    },
  );
}

// ── Live Location (Realtime Database) ───────────────────────────────────────

function parseBusLocation(busId: string, raw: unknown): BusLocation | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const rawLat = data.latitude ?? data.lat;
  const rawLng = data.longitude ?? data.lng ?? data.lon;
  const latitude = typeof rawLat === "number" ? rawLat : Number(rawLat);
  const longitude = typeof rawLng === "number" ? rawLng : Number(rawLng);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return {
    busId: typeof data.busId === "string" && data.busId.trim().length > 0 ? data.busId : busId,
    latitude,
    longitude,
    heading: typeof data.heading === "number" ? data.heading : Number(data.heading || 0),
    speed: typeof data.speed === "number" ? data.speed : Number(data.speed || 0),
    timestamp: typeof data.timestamp === "string" ? data.timestamp : undefined,
  };
}

export function subscribeBusLocations(
  callback: (locations: Record<string, BusLocation>) => void,
  onErrorCallback?: (message: string) => void,
): () => void {
  const locationsRef = ref(rtdb, "busLocations");
  const unsubscribe = onValue(
    locationsRef,
    (snapshot) => {
      const value = snapshot.val();
      const next: Record<string, BusLocation> = {};

      if (value && typeof value === "object") {
        Object.entries(value as Record<string, unknown>).forEach(([key, raw]) => {
          const parsed = parseBusLocation(key, raw);
          if (parsed) {
            next[key] = parsed;
          }
        });
      }

      callback(next);
    },
    (error) => {
      console.error("Live tracking RTDB read error:", error);
      if (onErrorCallback) {
        onErrorCallback(error instanceof Error ? error.message : String(error));
      }
      callback({});
    },
  );

  return unsubscribe;
}
