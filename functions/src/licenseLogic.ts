// School license: trial → paid → grace → paused.
//
// One Firestore document per school project: license/current. Only the
// seller console (Admin SDK) writes it; firestore.rules make it read-only for
// everyone else. The website, the phone app and the Cloud Functions all read
// it and decide with licenseStatus() whether the service is on.
//
// Shared by the website (src/lib/licenseService.ts), the functions
// (functions/src/license.ts) and, later, the seller console.

import { LEGACY_PROJECT_ID } from "./schoolProfileLogic.js";

export const LICENSE_COLLECTION = "license";
export const LICENSE_DOC_ID = "current";

/** Admin sees "ends on …" this many days before the end date. */
export const LICENSE_WARN_DAYS = 30;
/** Days the service keeps working after the end date (with a red banner). */
export const DEFAULT_GRACE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export type LicensePlan = "trial" | "paid" | "unlimited" | "none";

export interface SellerContact {
  name: string;
  phone: string;
  email: string;
}

export interface LicenseRecord {
  plan: LicensePlan;
  /** End of the trial / paid period (ms since epoch). null = no end date. */
  validUntilMs: number | null;
  graceDays: number;
  /** Manual switch from the seller console: true stops everything at once. */
  paused: boolean;
  pauseReason: string;
  /** Shown on the "service paused" screen of the admin portal. */
  support: SellerContact;
}

export type LicenseState = "active" | "expiring" | "grace" | "paused";
export type PauseReason = "manual" | "expired" | "not_activated";

export interface LicenseStatus {
  state: LicenseState;
  /** Why it is paused; null while running. */
  reason: PauseReason | null;
  plan: LicensePlan;
  endsAtMs: number | null;
  graceEndsAtMs: number | null;
  /**
   * Whole days left: until the end date (active/expiring) or until the pause
   * (grace). null when there is no end date or when paused.
   */
  daysLeft: number | null;
}

const NO_SUPPORT: SellerContact = { name: "", phone: "", email: "" };

/** SVV's own project has no license document and never pauses. */
export const UNLIMITED_LICENSE: LicenseRecord = Object.freeze({
  plan: "unlimited",
  validUntilMs: null,
  graceDays: DEFAULT_GRACE_DAYS,
  paused: false,
  pauseReason: "",
  support: NO_SUPPORT,
}) as LicenseRecord;

/** A new school before the seller console activates it: paused. */
export const NOT_ACTIVATED_LICENSE: LicenseRecord = Object.freeze({
  plan: "none",
  validUntilMs: null,
  graceDays: DEFAULT_GRACE_DAYS,
  paused: false,
  pauseReason: "",
  support: NO_SUPPORT,
}) as LicenseRecord;

/** Firestore Timestamp, Date, epoch ms or ISO text → ms; anything else → null. */
export function toMillis(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value === "string") {
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === "object") {
    const v = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof v.toMillis === "function") return v.toMillis();
    const secs = v.seconds ?? v._seconds;
    if (typeof secs === "number") return secs * 1000;
  }
  return null;
}

const PLANS: LicensePlan[] = ["trial", "paid", "unlimited", "none"];

function str(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Stored document (or missing) → complete record. */
export function normalizeLicense(raw: unknown, projectId: string | null | undefined): LicenseRecord {
  if (!raw || typeof raw !== "object") {
    return projectId === LEGACY_PROJECT_ID ? { ...UNLIMITED_LICENSE } : { ...NOT_ACTIVATED_LICENSE };
  }
  const r = raw as Record<string, unknown>;
  const plan = PLANS.includes(r.plan as LicensePlan) ? (r.plan as LicensePlan) : "paid";
  const grace = Number(r.graceDays);
  const support = (r.support && typeof r.support === "object" ? r.support : {}) as Record<string, unknown>;
  return {
    plan,
    validUntilMs: toMillis(r.validUntil),
    graceDays: Number.isFinite(grace) && grace >= 0 && grace <= 60 ? Math.round(grace) : DEFAULT_GRACE_DAYS,
    paused: r.paused === true,
    pauseReason: str(r.pauseReason, 300),
    support: { name: str(support.name, 80), phone: str(support.phone, 40), email: str(support.email, 120) },
  };
}

/** Is the school allowed to use the system right now, and how close to the end? */
export function licenseStatus(license: LicenseRecord, nowMs: number): LicenseStatus {
  const base = { plan: license.plan, endsAtMs: license.validUntilMs, graceEndsAtMs: null as number | null };
  if (license.paused) return { ...base, state: "paused", reason: "manual", daysLeft: null };
  if (license.plan === "none") return { ...base, state: "paused", reason: "not_activated", daysLeft: null };
  if (license.validUntilMs === null) return { ...base, state: "active", reason: null, daysLeft: null };

  const graceEndsAtMs = license.validUntilMs + license.graceDays * DAY_MS;
  const withGrace = { ...base, graceEndsAtMs };
  if (nowMs < license.validUntilMs) {
    const daysLeft = Math.ceil((license.validUntilMs - nowMs) / DAY_MS);
    return { ...withGrace, state: daysLeft <= LICENSE_WARN_DAYS ? "expiring" : "active", reason: null, daysLeft };
  }
  if (nowMs < graceEndsAtMs) {
    return { ...withGrace, state: "grace", reason: null, daysLeft: Math.ceil((graceEndsAtMs - nowMs) / DAY_MS) };
  }
  return { ...withGrace, state: "paused", reason: "expired", daysLeft: null };
}

export const isServiceOn = (s: LicenseStatus) => s.state !== "paused";

/** Message every callable returns while paused (shown on the login screens). */
export const SERVICE_PAUSED_MESSAGE =
  "This school's service is paused. Please contact the school office.";

const fmtDate = (ms: number) =>
  new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

const planWord = (p: LicensePlan) => (p === "trial" ? "free trial" : "subscription");

/** Banner for the school office (admin portal only). null = no banner. */
export function adminBanner(s: LicenseStatus): { tone: "warning" | "danger"; text: string } | null {
  if (s.state === "expiring" && s.endsAtMs !== null) {
    const days = s.daysLeft === 1 ? "1 day" : `${s.daysLeft} days`;
    return {
      tone: "warning",
      text: `Your ${planWord(s.plan)} ends on ${fmtDate(s.endsAtMs)} (${days} left). Please renew to keep the apps running.`,
    };
  }
  if (s.state === "grace" && s.graceEndsAtMs !== null) {
    return {
      tone: "danger",
      text: `Your ${planWord(s.plan)} has ended. The website and phone apps will pause on ${fmtDate(s.graceEndsAtMs)} unless it is renewed.`,
    };
  }
  return null;
}

/** Heading + text for the full-screen pause page of the admin portal. */
export function pausedCopy(s: LicenseStatus): { title: string; text: string } {
  switch (s.reason) {
    case "expired":
      return {
        title: "Subscription ended",
        text: "The subscription for this school has ended, so the website and phone apps are paused. All your data is safe. Renew to continue right where you left off.",
      };
    case "not_activated":
      return {
        title: "Not activated yet",
        text: "This school's account has not been activated yet. Please contact us to start your trial.",
      };
    default:
      return {
        title: "Service paused",
        text: "This school's service has been paused. All your data is safe. Please contact us to resume.",
      };
  }
}
