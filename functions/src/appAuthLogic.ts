// Pure rules for app (parent / teacher / driver) and website sign-in.
// Shared by the Cloud Functions (appAuth.ts, adminAuth.ts) and the website tests.
//
// Security model:
//   - PINs are never stored readable. A PIN is HMAC'd with a server-only secret
//     (the "pepper", kept in Secret Manager) and then hashed with scrypt and a
//     random salt. A leaked hash is useless without the pepper, and even with it
//     each guess costs an scrypt run.
//   - Credentials live in a collection only Cloud Functions can read.
//   - Wrong PINs lock the account: 5 misses → 15 minutes; the 3rd lockout in a row
//     blocks the account until the school office resets the PIN.
//   - A PIN the office resets is a one-time code valid for 24 hours; the parent must
//     choose a new PIN right after signing in with it.

import * as crypto from "crypto";

export const APP_CREDENTIALS = "appCredentials"; // server only
export const APP_LOGIN_GUARD = "appLoginGuard"; // server only
export const LOGIN_IP_GUARD = "loginIpGuard"; // server only
export const PIN_RESET_AUDIT = "pinResetAudit"; // server only (website may read later)

/** Google Play review logins (dummy data). They keep their fixed PIN so every
 *  review can sign in: no forced PIN change, and no permanent lock. */
export const REVIEW_ACCOUNTS = new Set([
  "parents_PLAYSTORE_PARENT",
  "staff_PLAYSTORE_TEACHER",
  "staff_PLAYSTORE_DRIVER",
  "staff_PLAYSTORE_ADMIN",
]);

export const MAX_FAILS = 5;
export const LOCK_MS = 15 * 60 * 1000;
export const HARD_LOCK_AFTER_LOCKOUTS = 3;
export const RESET_CODE_TTL_MS = 24 * 60 * 60 * 1000;

/** Failed sign-ins allowed from one network address per window (any account). */
// High on purpose: Indian mobile networks put many phones behind one address (CGNAT),
// so this only stops bulk guessing; the per-account lock protects each account.
export const IP_MAX_FAILS = 300;
export const IP_WINDOW_MS = 60 * 60 * 1000;

export type AppRole = "parent" | "staff";
/** Collection the account lives in. */
export type AccountKind = "parents" | "staff" | "drivers";

export const PARENT_ID_FIELDS = ["id", "parentId", "parentID", "parentIdNumber", "userId", "phone"];
export const STAFF_ID_FIELDS = ["id", "staffId", "driverId", "driverID", "driverIdNumber", "userId", "phone"];
export const DRIVER_ID_FIELDS = ["id", "driverId", "driverID", "driverIdNumber", "userId", "phone"];

/** Old readable PIN fields the app used to compare on the phone. */
export const LEGACY_PARENT_PIN_FIELDS = ["pin", "parentPin", "mpin", "parentPIN"];
export const LEGACY_STAFF_PIN_FIELDS = ["pin", "staffPin", "teacherPin", "driverPin", "mpin", "driverPIN", "password"];
export const PHONE_FIELDS = ["phone", "phoneNumber", "mobile", "contactNumber", "parentPhone"];

export function isSixDigitPin(value: unknown): value is string {
  return typeof value === "string" && /^\d{6}$/.test(value);
}

/** Login IDs are phone numbers or short codes. Anything else is rejected before a read. */
export function cleanLoginId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!v || v.length > 64 || !/^[A-Za-z0-9@._+\- ]+$/.test(v) || v.includes("/")) return null;
  return v;
}

export function firstNonEmpty(data: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = data[k];
    if (v === undefined || v === null) continue;
    const s = String(v).trim();
    if (s) return s;
  }
  return null;
}

export function phoneLast6(data: Record<string, unknown>): string | null {
  const phone = firstNonEmpty(data, PHONE_FIELDS);
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 6 ? digits.slice(-6) : null;
}

/** The readable PIN an account had before server sign-in (only 6-digit values count). */
export function legacyPin(data: Record<string, unknown>, kind: AccountKind): string | null {
  const fields = kind === "parents" ? LEGACY_PARENT_PIN_FIELDS : LEGACY_STAFF_PIN_FIELDS;
  const pin = firstNonEmpty(data, fields);
  return pin && isSixDigitPin(pin) ? pin : null;
}

/** PINs that are too easy to guess. */
export function weakPinReason(pin: string, data?: Record<string, unknown>): string | null {
  if (!isSixDigitPin(pin)) return "PIN must be exactly 6 digits.";
  if (/^(\d)\1{5}$/.test(pin)) return "Don't use the same digit six times.";
  const d = pin.split("").map(Number);
  const step = d[1] - d[0];
  if ((step === 1 || step === -1) && d.every((x, i) => i === 0 || x - d[i - 1] === step)) {
    return "Don't use digits in order like 123456.";
  }
  if (/^(\d\d)\1\1$/.test(pin) || /^(\d{3})\1$/.test(pin)) return "Don't repeat a short pattern like 121212.";
  if (data && phoneLast6(data) === pin) return "Don't use the last digits of your phone number.";
  return null;
}

/** Turns "2015-06-09", "09-06-2015", "09/06/2015" or "9.6.2015" into "2015-06-09". */
export function normalizeDob(value: unknown): string | null {
  if (value && typeof value === "object" && typeof (value as { toDate?: unknown }).toDate === "function") {
    const d = (value as { toDate: () => Date }).toDate();
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
  }
  if (typeof value !== "string") return null;
  const s = value.trim();
  let y: number, m: number, day: number;
  let match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (match) {
    [y, m, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else {
    match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (!match) return null;
    [day, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
  }
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || day < 1 || day > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// ---------- hashing ----------

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function peppered(secret: string, pepper: string): Buffer {
  return crypto.createHmac("sha256", pepper).update(secret).digest();
}

/** "s1$<salt>$<hash>" */
export function hashSecret(secret: string, pepper: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(peppered(secret, pepper), salt, 32, SCRYPT);
  return `s1$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifySecret(secret: string, stored: unknown, pepper: string): boolean {
  if (typeof stored !== "string") return false;
  const [v, saltB64, hashB64] = stored.split("$");
  if (v !== "s1" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = crypto.scryptSync(peppered(secret, pepper), Buffer.from(saltB64, "base64"), expected.length, SCRYPT);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** Constant-time string compare (for website password and admin PIN). */
export function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function generateResetCode(): string {
  for (;;) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    if (!weakPinReason(code)) return code;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

// ---------- lockout ----------

export type GuardState = {
  fails: number;
  lockedUntilMs: number;
  lockouts: number;
  hardLocked: boolean;
};

export const EMPTY_GUARD: GuardState = { fails: 0, lockedUntilMs: 0, lockouts: 0, hardLocked: false };

export function readGuard(data: Record<string, unknown> | undefined): GuardState {
  if (!data) return { ...EMPTY_GUARD };
  return {
    fails: Number(data.fails) || 0,
    lockedUntilMs: Number(data.lockedUntilMs) || 0,
    lockouts: Number(data.lockouts) || 0,
    hardLocked: data.hardLocked === true,
  };
}

export type GuardCheck = { allowed: true } | { allowed: false; reason: "hard" | "timed"; retryAfterMs: number };

export function checkGuard(g: GuardState, nowMs: number): GuardCheck {
  if (g.hardLocked) return { allowed: false, reason: "hard", retryAfterMs: 0 };
  if (g.lockedUntilMs > nowMs) return { allowed: false, reason: "timed", retryAfterMs: g.lockedUntilMs - nowMs };
  return { allowed: true };
}

/** State after one more wrong PIN. */
export function afterFailure(g: GuardState, nowMs: number): GuardState {
  const fails = g.fails + 1;
  if (fails < MAX_FAILS) return { ...g, fails };
  const lockouts = g.lockouts + 1;
  return {
    fails: 0,
    lockouts,
    lockedUntilMs: nowMs + LOCK_MS,
    hardLocked: lockouts >= HARD_LOCK_AFTER_LOCKOUTS,
  };
}

export function lockMessage(check: Exclude<GuardCheck, { allowed: true }>): string {
  if (check.reason === "hard") {
    return "This account is locked after too many wrong PINs. Please contact the school office to reset your PIN.";
  }
  const minutes = Math.max(1, Math.ceil(check.retryAfterMs / 60000));
  return `Too many wrong PINs. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
}

/** Sliding one-window counter for failed attempts from one network address. */
export function ipAllowed(data: Record<string, unknown> | undefined, nowMs: number, max = IP_MAX_FAILS): boolean {
  if (!data) return true;
  const start = Number(data.windowStartMs) || 0;
  if (nowMs - start > IP_WINDOW_MS) return true;
  return (Number(data.count) || 0) < max;
}

export function ipAfterFailure(data: Record<string, unknown> | undefined, nowMs: number) {
  const start = Number(data?.windowStartMs) || 0;
  if (!data || nowMs - start > IP_WINDOW_MS) return { windowStartMs: nowMs, count: 1 };
  return { windowStartMs: start, count: (Number(data.count) || 0) + 1 };
}

// ---------- accounts ----------

/** Firebase Auth user id for an account. */
export function authUid(kind: AccountKind, docId: string): string {
  return `${kind}_${docId}`.slice(0, 128);
}

export function credentialDocId(kind: AccountKind, docId: string): string {
  return `${kind}_${docId}`;
}

/** App role the account signs in as (staff documents carry teacher / driver / transport admin). */
export function accountRole(kind: AccountKind, data: Record<string, unknown>): string {
  if (kind === "parents") return "parent";
  const r = String(data.role ?? "").trim().toLowerCase();
  return r || "driver";
}

export function displayName(data: Record<string, unknown>): string {
  return firstNonEmpty(data, ["name", "fullName", "parentName", "fatherName", "motherName", "driverName"]) ?? "";
}

export function maskPhone(data: Record<string, unknown>): string {
  const phone = firstNonEmpty(data, PHONE_FIELDS);
  if (!phone) return "";
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 4 ? `•••••${digits.slice(-4)}` : "";
}
