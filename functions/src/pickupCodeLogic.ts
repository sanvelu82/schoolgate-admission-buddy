// One-time pickup passcodes: the rules and the office's messages.
// Shared by the Cloud Functions (pickupCodes.ts) and the website (src/lib/pickupCodeService.ts).
//
// A parent creates a 6-digit passcode in the app for a named relative who is collecting the
// children without the parent's card or phone. It works once, for PICKUP_CODE_TTL_MS, and only
// for the children the parent chose. The server checks it; website and app only show the result.

/** Server only: no rule in firestore.rules, so no website or app can read them. */
export const PICKUP_CODES = "pickupCodes";
export const PICKUP_CODE_GUARD = "pickupCodeGuard";

export const PICKUP_CODE_TTL_MS = 3 * 60 * 60 * 1000;
export const PICKUP_CODE_KEEP_MS = 24 * 60 * 60 * 1000; // then removed by the nightly purge
export const PICKUP_MAX_WRONG = 5;
export const PICKUP_LOCK_MS = 15 * 60 * 1000;
export const PICKUP_MAX_STUDENTS = 10;
/** New passcodes one parent can make in an hour. */
export const PICKUP_MAX_CREATES = 10;
export const PICKUP_CREATE_WINDOW_MS = 60 * 60 * 1000;

/** Same list in the app: schoolgate_app/lib/services/pickup_code_service.dart. */
export const PICKUP_RELATIONS = ["Father", "Mother", "Guardian", "Uncle", "Aunt", "Grandparent", "Sibling", "Driver", "Other"];

export type PickupVerifiedBy = "card" | "passcode";

export function isPickupCode(value: unknown): value is string {
  return typeof value === "string" && /^\d{6}$/.test(value);
}

export function cleanVisitorName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= 60 && /\p{L}/u.test(name) ? name : null;
}

export function cleanStudentIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > PICKUP_MAX_STUDENTS) return null;
  if (!value.every((v) => typeof v === "string" && /^[^/]{1,128}$/.test(v) && v !== "." && v !== "..")) return null;
  return [...new Set(value as string[])];
}

// ---------- state of one passcode ----------

export type PickupCodeState = "active" | "used" | "expired" | "cancelled";

export function pickupCodeState(d: Record<string, unknown>, nowMs: number): PickupCodeState {
  if (Number(d.usedAtMs) > 0) return "used";
  if (d.cancelled === true) return "cancelled";
  return Number(d.expiresAtMs) > nowMs ? "active" : "expired";
}

// ---------- wrong tries, counted per family ----------

export type PickupGuard = { fails: number; firstFailMs: number; lockedUntilMs: number };

export function readPickupGuard(d: Record<string, unknown> | undefined, nowMs: number): PickupGuard {
  const g = { fails: Number(d?.fails) || 0, firstFailMs: Number(d?.firstFailMs) || 0, lockedUntilMs: Number(d?.lockedUntilMs) || 0 };
  // Old misses are forgotten after the same time a lock lasts.
  return g.lockedUntilMs <= nowMs && nowMs - g.firstFailMs > PICKUP_LOCK_MS ? { fails: 0, firstFailMs: 0, lockedUntilMs: 0 } : g;
}

export function afterWrongCode(g: PickupGuard, nowMs: number): PickupGuard {
  const fails = g.fails + 1;
  if (fails >= PICKUP_MAX_WRONG) return { fails: 0, firstFailMs: 0, lockedUntilMs: nowMs + PICKUP_LOCK_MS };
  return { fails, firstFailMs: g.fails === 0 ? nowMs : g.firstFailMs, lockedUntilMs: 0 };
}

/** How many more passcodes this parent may make now, and the counter to save. */
export function nextCreateCount(d: Record<string, unknown> | undefined, nowMs: number) {
  const start = Number(d?.createWindowStartMs) || 0;
  const fresh = !d || nowMs - start > PICKUP_CREATE_WINDOW_MS;
  const count = fresh ? 1 : (Number(d.createCount) || 0) + 1;
  return { allowed: count <= PICKUP_MAX_CREATES, createCount: count, createWindowStartMs: fresh ? nowMs : start };
}

// ---------- answer to the office ----------

export type PickupCodeAccepted = {
  ok: true;
  visitorName: string;
  relation: string;
  createdAtMs: number;
  /** Children the passcode also covers but who were not scanned. */
  notScanned: string[];
};
export type PickupCodeRefused =
  | { ok: false; reason: "none" }
  | { ok: false; reason: "wrong"; triesLeft: number }
  | { ok: false; reason: "locked"; retryAfterMs: number }
  | { ok: false; reason: "expired"; atMs: number }
  | { ok: false; reason: "used"; atMs: number }
  | { ok: false; reason: "other-child"; coveredNames: string[]; studentIds: string[]; names: string[] };
export type PickupCodeAnswer = PickupCodeAccepted | PickupCodeRefused;

export function pickupTime(ms: number): string {
  return new Date(ms).toLocaleTimeString("en-US", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
}

/** "Asha", "Asha and Ravi", "Asha, Ravi and Divya" */
export function joinNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function pickupRefusalMessage(a: PickupCodeRefused): string {
  switch (a.reason) {
    case "none":
      return "No passcode for this family yet. The parent makes one in the app: Home, then Parent ID.";
    case "wrong":
      return `Wrong passcode. ${a.triesLeft} ${a.triesLeft === 1 ? "try" : "tries"} left.`;
    case "locked": {
      const min = Math.max(1, Math.ceil(a.retryAfterMs / 60_000));
      return `Too many wrong tries. Wait ${min} minute${min === 1 ? "" : "s"}, or scan the parent ID card.`;
    }
    case "expired":
      return `This passcode ended at ${pickupTime(a.atMs)}. Ask the parent to make a new one in the app.`;
    case "used":
      return `This passcode was already used at ${pickupTime(a.atMs)}. Ask the parent to make a new one.`;
    case "other-child": {
      const need = `${joinNames(a.names)} ${a.names.length === 1 ? "needs" : "need"} a separate parent card or passcode.`;
      return a.coveredNames.length ? `This passcode is only for ${joinNames(a.coveredNames)}. ${need}` : need;
    }
  }
}
