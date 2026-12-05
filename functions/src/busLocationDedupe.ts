// The driver app writes each GPS position in one update under the bus ID
// (`busLocations/{busId}`) and again under each of the bus's other numbers
// (bus number, registration number, ...). Every copy starts its own run of
// onBusLocationUpdated. The run for the bus ID handles the position; the runs
// for the other copies only repeat the same work (and cost several reads each
// to work out which bus they belong to).

/** Characters Realtime Database does not allow in a key, plus the path separator. */
const INVALID_KEY_CHARS = /[.#$[\]/]/;

/**
 * For a copy written under one of the bus's other numbers, returns the bus-ID
 * key that holds the main copy. Returns null when this write is the main copy
 * itself, or when the payload doesn't name a usable bus ID.
 */
export function mainCopyKeyFor(busKey: string, payload: Record<string, unknown>): string | null {
  const key = busKey.trim();
  const payloadBusId = typeof payload.busId === "string" ? payload.busId.trim() : "";
  if (!payloadBusId || payloadBusId === key) return null;
  if (INVALID_KEY_CHARS.test(payloadBusId)) return null;
  return payloadBusId;
}

/**
 * True when `mainCopy` (the current value under the bus-ID key) is the same
 * position as `payload`: same bus ID, coordinates and timestamp. Then the run
 * for the bus-ID key handles this position and this run can stop.
 * When anything differs, the run carries on exactly as before.
 */
export function isSamePositionAsMainCopy(payload: Record<string, unknown>, mainCopy: unknown): boolean {
  if (!mainCopy || typeof mainCopy !== "object") return false;
  const main = mainCopy as Record<string, unknown>;
  const timestamp = payload.timestamp;
  if (typeof timestamp !== "string" || timestamp.length === 0) return false;
  return (
    typeof payload.busId === "string" &&
    main.busId === payload.busId &&
    main.timestamp === timestamp &&
    Number.isFinite(main.latitude) &&
    Number.isFinite(main.longitude) &&
    main.latitude === payload.latitude &&
    main.longitude === payload.longitude
  );
}
