/**
 * Plans what must change when a bus number is edited.
 *
 * A bus keeps the record ID created from its first number, and that ID is never
 * changed. Only the displayed number is copied to the records that store it.
 * Pure functions (no database access) so they can be tested.
 */

export interface RenameRecord {
  id: string;
  [field: string]: unknown;
}

export interface RenameBusRecord extends RenameRecord {
  busNumber?: unknown;
  previousNumbers?: unknown;
}

export interface BusRenameData {
  buses: RenameBusRecord[];
  students: RenameRecord[];
  assignments: RenameRecord[];
  routes: RenameRecord[];
  stops: RenameRecord[];
  staff: RenameRecord[];
}

export type RenameCollection = "students" | "busStopAssignments" | "routes" | "busStops" | "staff";

export interface RenameUpdate {
  collection: RenameCollection;
  id: string;
  field: "vanNumber" | "busNumber" | "assignedBusNumber";
  value: string;
}

export interface BusRenamePlan {
  updates: RenameUpdate[];
  counts: Record<RenameCollection, number>;
  /** Saved on the bus record so a later rename still finds older values. */
  previousNumbers: string[];
}

/** Compare numbers ignoring case, spaces and punctuation. */
export function busNumberKey(value: unknown): string {
  return String(value ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

const asList = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

const identityKeys = (bus: RenameBusRecord): string[] =>
  [bus.id, bus.busNumber, ...asList(bus.previousNumbers)].map(busNumberKey).filter(Boolean);

/** The other bus that already uses this number (now, before, or as its ID). */
export function findBusUsingNumber(
  buses: RenameBusRecord[],
  number: string,
  excludeBusId?: string,
): RenameBusRecord | undefined {
  const key = busNumberKey(number);
  if (!key) return undefined;
  return buses.find((bus) => bus.id !== excludeBusId && identityKeys(bus).includes(key));
}

export function planBusRename(busId: string, newNumber: string, data: BusRenameData): BusRenamePlan {
  const next = newNumber.trim();
  const nextKey = busNumberKey(next);
  if (!nextKey) throw new Error("Bus number is required");

  const bus = data.buses.find((b) => b.id === busId);
  if (!bus) throw new Error("Bus not found");

  const clash = findBusUsingNumber(data.buses, next, busId);
  if (clash) throw new Error(`${next} is already used by bus ${String(clash.busNumber || clash.id)}`);

  // Every value that has meant this bus, minus anything another bus also uses.
  const otherKeys = new Set(data.buses.filter((b) => b.id !== busId).flatMap(identityKeys));
  const ownKeys = new Set(identityKeys(bus).filter((key) => !otherKeys.has(key)));
  ownKeys.add(nextKey);

  const updates: RenameUpdate[] = [];
  const collect = (
    collection: RenameCollection,
    records: RenameRecord[],
    field: RenameUpdate["field"],
    belongs: (record: RenameRecord) => boolean,
  ) => {
    for (const record of records) {
      const current = String(record[field] ?? "");
      // Empty values stay empty; values already correct are not rewritten.
      if (!current.trim() || current === next || !belongs(record)) continue;
      updates.push({ collection, id: record.id, field, value: next });
    }
  };

  // When a record links to a bus by ID, the ID decides which bus it belongs to.
  const linkedBy = (idField: string, numberField: string) => (record: RenameRecord) => {
    const linkedId = String(record[idField] ?? "").trim();
    return linkedId ? linkedId === busId : ownKeys.has(busNumberKey(record[numberField]));
  };

  collect("students", data.students, "vanNumber", (r) => ownKeys.has(busNumberKey(r.vanNumber)));
  collect("busStopAssignments", data.assignments, "busNumber", linkedBy("busId", "busNumber"));
  collect("routes", data.routes, "busNumber", linkedBy("busId", "busNumber"));
  collect("busStops", data.stops, "busNumber", linkedBy("busId", "busNumber"));
  collect("staff", data.staff, "assignedBusNumber", linkedBy("assignedBusId", "assignedBusNumber"));

  const counts: Record<RenameCollection, number> = {
    students: 0, busStopAssignments: 0, routes: 0, busStops: 0, staff: 0,
  };
  for (const update of updates) counts[update.collection] += 1;

  const previous = new Map<string, string>();
  for (const value of [...asList(bus.previousNumbers), String(bus.busNumber ?? "")]) {
    const key = busNumberKey(value);
    if (key && key !== nextKey) previous.set(key, value.trim());
  }

  return { updates, counts, previousNumbers: [...previous.values()] };
}

export function describeBusRename(oldNumber: string, newNumber: string, plan: BusRenamePlan): string {
  const c = plan.counts;
  return [
    `Rename bus ${oldNumber} to ${newNumber}?`,
    "",
    "These records will also be updated:",
    `• Students: ${c.students}`,
    `• Stop assignments: ${c.busStopAssignments}`,
    `• Routes: ${c.routes}`,
    `• Bus stops: ${c.busStops}`,
    `• Staff: ${c.staff}`,
    "",
    "IMPORTANT: continue only if every driver has installed the latest app.",
    "Older versions will show a false Wrong Bus Alert for updated students.",
  ].join("\n");
}

/**
 * Confirmation text when a bus is saved without a number change but some
 * records still carry an older number for it (e.g. a rename made before
 * related records were updated automatically).
 */
export function describeBusSync(busNumber: string, plan: BusRenamePlan): string {
  const c = plan.counts;
  const lines = [
    `${plan.updates.length} record(s) still show an older number for bus ${busNumber}.`,
    "Update them to " + busNumber + "?",
    "",
  ];
  if (c.students) lines.push(`• Students: ${c.students}`);
  if (c.busStopAssignments) lines.push(`• Stop assignments: ${c.busStopAssignments}`);
  if (c.routes) lines.push(`• Routes: ${c.routes}`);
  if (c.busStops) lines.push(`• Bus stops: ${c.busStops}`);
  if (c.staff) lines.push(`• Staff: ${c.staff}`);
  return lines.join("\n");
}
