// Pure helpers for the seller console: plan dates (in India time) and the
// dashboard summary. No network, so they are unit-tested in src/test/.
import { licenseStatus, type LicenseRecord, type LicenseState, type LicenseStatus } from "../../../functions/src/licenseLogic";

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** Calendar parts of a moment as seen in India. */
function istParts(ms: number) {
  const d = new Date(ms + IST_OFFSET_MS);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}

/** 23:59:59.999 India time on the given calendar day (month may overflow). */
function istEndOfDay(y: number, m: number, d: number): number {
  return Date.UTC(y, m, d, 23, 59, 59, 999) - IST_OFFSET_MS;
}

/** End of the India-time day that contains `ms`. */
export function endOfDayIst(ms: number): number {
  const p = istParts(ms);
  return istEndOfDay(p.y, p.m, p.d);
}

/** Trial of `days` days from today: ends at the end of day today + days. */
export function trialEndMs(nowMs: number, days: number): number {
  return endOfDayIst(nowMs + days * DAY_MS);
}

/** Same calendar day `months` later (31 Jan + 1 month → 28/29 Feb). */
export function addMonthsIst(ms: number, months: number): number {
  const p = istParts(ms);
  const lastDay = new Date(Date.UTC(p.y, p.m + months + 1, 0)).getUTCDate();
  return istEndOfDay(p.y, p.m + months, Math.min(p.d, lastDay));
}

/**
 * New end date for a paid plan of `months`: added to the current end date if it
 * is still in the future (renewing early loses nothing), otherwise from today.
 */
export function extendedEndMs(currentEndMs: number | null, nowMs: number, months: number): number {
  const base = currentEndMs !== null && currentEndMs > nowMs ? currentEndMs : nowMs;
  return addMonthsIst(base, months);
}

/** "2027-03-31" → end of that day in India; null if not a real date. */
export function dateInputToEndMs(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const check = new Date(Date.UTC(y, mo, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo || check.getUTCDate() !== d) return null;
  return istEndOfDay(y, mo, d);
}

/** ms → "2027-03-31" (India date), for <input type="date">. */
export function msToDateInput(ms: number): string {
  const p = istParts(ms);
  return `${p.y}-${String(p.m + 1).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

export function formatDate(ms: number | null | undefined): string {
  if (ms == null) return "—";
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

export function formatDateTime(ms: number | null | undefined): string {
  if (ms == null) return "—";
  return new Date(ms).toLocaleString("en-IN", {
    day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
  });
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(amount);
}

// ── Dashboard ────────────────────────────────────────────────────────────────

export interface SchoolRowInput {
  projectId: string;
  license: LicenseRecord;
}

export interface DashboardCounts {
  total: number;
  running: number;
  trials: number;
  endingSoon: number;
  paused: number;
}

/** Order on the dashboard: needs attention first. */
const STATE_ORDER: Record<LicenseState, number> = { grace: 0, expiring: 1, paused: 2, active: 3 };

export function statusFor(license: LicenseRecord, nowMs: number): LicenseStatus {
  return licenseStatus(license, nowMs);
}

export function dashboardCounts(rows: SchoolRowInput[], nowMs: number): DashboardCounts {
  const c: DashboardCounts = { total: rows.length, running: 0, trials: 0, endingSoon: 0, paused: 0 };
  for (const r of rows) {
    const s = licenseStatus(r.license, nowMs);
    if (s.state === "paused") c.paused++;
    else {
      c.running++;
      if (r.license.plan === "trial") c.trials++;
      if (s.state === "expiring" || s.state === "grace") c.endingSoon++;
    }
  }
  return c;
}

/** Attention first (grace, expiring, paused, active), then the soonest end date. */
export function sortForDashboard<T extends SchoolRowInput>(rows: T[], nowMs: number): T[] {
  return [...rows].sort((a, b) => {
    const sa = licenseStatus(a.license, nowMs);
    const sb = licenseStatus(b.license, nowMs);
    const byState = STATE_ORDER[sa.state] - STATE_ORDER[sb.state];
    if (byState) return byState;
    return (a.license.validUntilMs ?? Infinity) - (b.license.validUntilMs ?? Infinity);
  });
}

export type StatusTone = "green" | "amber" | "red" | "gray" | "blue";

/** Short label + colour for a status pill. */
export function statusLabel(s: LicenseStatus): { label: string; tone: StatusTone } {
  if (s.state === "paused") {
    if (s.reason === "not_activated") return { label: "Not activated", tone: "gray" };
    if (s.reason === "expired") return { label: "Expired", tone: "red" };
    return { label: "Paused", tone: "red" };
  }
  if (s.state === "grace") return { label: "Grace period", tone: "red" };
  if (s.state === "expiring") return { label: "Ending soon", tone: "amber" };
  if (s.plan === "unlimited") return { label: "Own school", tone: "blue" };
  return { label: s.plan === "trial" ? "Trial" : "Active", tone: "green" };
}

// ── License changes ──────────────────────────────────────────────────────────

export interface PaymentInput {
  amount: number;
  reference: string;
  paidOnMs: number;
  note: string;
}

export type LicenseAction =
  | { kind: "trial"; days: number }
  | { kind: "extend"; months: number | null; endDateMs: number | null; payment: PaymentInput | null }
  | { kind: "payment"; payment: PaymentInput }
  | { kind: "pause"; reason: string }
  | { kind: "resume" }
  | { kind: "graceDays"; days: number };

export type LicenseEventType = "trial_started" | "plan_extended" | "payment" | "paused" | "resumed" | "grace_changed";

export interface LicenseEventInput {
  type: LicenseEventType;
  note: string;
  amount: number | null;
  reference: string;
  paidOnMs: number | null;
  months: number | null;
  endBeforeMs: number | null;
  endAfterMs: number | null;
}

export interface LicenseChange {
  /** New license fields (support contact and audit fields are added by the caller). */
  fields: Pick<LicenseRecord, "plan" | "validUntilMs" | "paused" | "pauseReason" | "graceDays">;
  /** Entries for the school's timeline (a paid extension with a payment makes two). */
  events: LicenseEventInput[];
}

const noEvent = (type: LicenseEventType, note = ""): LicenseEventInput => ({
  type, note, amount: null, reference: "", paidOnMs: null, months: null, endBeforeMs: null, endAfterMs: null,
});

const paymentEvent = (p: PaymentInput): LicenseEventInput => ({
  ...noEvent("payment", p.note.trim()),
  amount: p.amount,
  reference: p.reference.trim(),
  paidOnMs: p.paidOnMs,
});

/** What a console button does to the license. Throws with a readable message on bad input. */
export function planLicenseChange(current: LicenseRecord, action: LicenseAction, nowMs: number): LicenseChange {
  const fields = {
    plan: current.plan,
    validUntilMs: current.validUntilMs,
    paused: current.paused,
    pauseReason: current.pauseReason,
    graceDays: current.graceDays,
  };
  switch (action.kind) {
    case "trial": {
      if (!(action.days >= 1 && action.days <= 90)) throw new Error("Trial must be 1 to 90 days.");
      const end = trialEndMs(nowMs, action.days);
      return {
        fields: { ...fields, plan: "trial", validUntilMs: end, paused: false, pauseReason: "" },
        events: [{ ...noEvent("trial_started", `${action.days}-day free trial`), endBeforeMs: current.validUntilMs, endAfterMs: end }],
      };
    }
    case "extend": {
      let end: number;
      if (action.endDateMs !== null) {
        if (action.endDateMs <= nowMs) throw new Error("The new end date must be in the future.");
        end = action.endDateMs;
      } else {
        if (!action.months || action.months < 1 || action.months > 36) throw new Error("Choose 1 to 36 months.");
        // A trial ends when the paid plan starts: count from today, not from the trial end.
        const from = current.plan === "trial" ? null : current.validUntilMs;
        end = extendedEndMs(from, nowMs, action.months);
      }
      const events: LicenseEventInput[] = [];
      if (action.payment) events.push(paymentEvent(action.payment));
      events.push({
        ...noEvent("plan_extended", action.months ? `${action.months} month${action.months > 1 ? "s" : ""}` : "New end date"),
        months: action.months,
        endBeforeMs: current.validUntilMs,
        endAfterMs: end,
      });
      // Extending doesn't undo a manual pause on its own: resume is a separate, explicit step.
      return { fields: { ...fields, plan: "paid", validUntilMs: end }, events };
    }
    case "payment": {
      if (!(action.payment.amount > 0)) throw new Error("Enter the amount received.");
      return { fields, events: [paymentEvent(action.payment)] };
    }
    case "pause": {
      const reason = action.reason.trim();
      if (!reason) throw new Error("Write a reason for the pause.");
      return { fields: { ...fields, paused: true, pauseReason: reason }, events: [noEvent("paused", reason)] };
    }
    case "resume":
      return { fields: { ...fields, paused: false, pauseReason: "" }, events: [noEvent("resumed")] };
    case "graceDays": {
      if (!(Number.isInteger(action.days) && action.days >= 0 && action.days <= 60)) throw new Error("Grace days must be 0 to 60.");
      return { fields: { ...fields, graceDays: action.days }, events: [noEvent("grace_changed", `${action.days} grace days`)] };
    }
  }
}
