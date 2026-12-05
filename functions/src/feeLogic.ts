// Pure helpers for fee bills, OTP hashing and balance recalculation.
// No Firebase imports here so this file can be unit-tested directly.
// src/lib/feeBillLogic.ts mirrors billNumberKey(); keep the two in sync
// (src/test/feeBills.test.ts checks they agree).

import * as crypto from "crypto";

export const PAYMENT_MODES = ["cash", "upi", "card", "bank-transfer"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

const MAX_AMOUNT = 10_000_000;

/** Coerce a stored amount to a finite, non-negative number (bad data → 0). */
export function toAmount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Normalised key for a bill number, used as the document id in
 * `feeBillNumbers` so two bills can never share a number.
 * "BL-0412", "bl412" and " 412 " all map to "n_412".
 */
export function billNumberKey(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim().toUpperCase();
  s = s.replace(/^BL[-\s]?/, "");
  s = s.replace(/^0+(?=\d)/, "");
  if (!s) return null;
  return "n_" + s.replace(/[^A-Z0-9-]/g, "_");
}

export interface StudentFeeSource {
  finalFee?: unknown;
  totalFee?: unknown;
  vanFee?: unknown;
  /** Unpaid fee carried over from earlier years; collected as part of academic. */
  oldBalance?: unknown;
}

export interface FeeSplit {
  academicFee: number;
  busFee: number;
}

/**
 * Same split the website and the mobile app use:
 * academic = finalFee/totalFee − vanFee + oldBalance (earlier years' dues), transport = vanFee.
 */
export function studentFeeSplit(student: StudentFeeSource): FeeSplit {
  const busFee = toAmount(student.vanFee);
  const total = toAmount(student.finalFee || student.totalFee);
  return { academicFee: Math.max(0, total - busFee) + toAmount(student.oldBalance), busFee };
}

export interface BillForBalance {
  id: string;
  createdAtMs: number;
  academicPaid?: unknown;
  busPaid?: unknown;
  academicDue?: unknown;
  busDue?: unknown;
  totalDue?: unknown;
  balanceAmount?: unknown;
}

export interface BillSnapshot {
  id: string;
  academicDue: number;
  busDue: number;
  totalDue: number;
  balanceAmount: number;
}

export function compareBills(a: { createdAtMs: number; id: string }, b: { createdAtMs: number; id: string }): number {
  return a.createdAtMs - b.createdAtMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export interface Dues {
  academicDue: number;
  busDue: number;
}

/**
 * "Due before payment" for `target`: the figures stored on it when it was
 * created. Bills always store them, but if they are missing, rebuild them
 * from the student's fee minus everything paid in earlier bills.
 */
export function duesBefore(target: BillForBalance, allBills: BillForBalance[], fees: FeeSplit | null): Dues {
  const ac = Number(target.academicDue);
  const bus = Number(target.busDue);
  if (Number.isFinite(ac) && Number.isFinite(bus) && target.academicDue !== null && target.busDue !== null && target.academicDue !== undefined && target.busDue !== undefined) {
    return { academicDue: Math.max(0, ac), busDue: Math.max(0, bus) };
  }
  if (!fees) return { academicDue: 0, busDue: 0 };
  let acPaid = 0;
  let busPaid = 0;
  for (const b of allBills) {
    if (compareBills(b, target) < 0) {
      acPaid += toAmount(b.academicPaid);
      busPaid += toAmount(b.busPaid);
    }
  }
  return { academicDue: Math.max(0, fees.academicFee - acPaid), busDue: Math.max(0, fees.busFee - busPaid) };
}

/**
 * Recompute the stored "due before payment" / "balance after" figures for
 * every bill from `start` onwards (in creation order), the same way the Pay
 * screen computes them: each bill's due = previous due − previous payment.
 * Bills before `start` are not affected by the change and are left alone.
 *
 * - Edit:   start = the edited bill, startDues = its own stored dues.
 * - Delete: start = the deleted bill's position, startDues = its stored dues
 *           (they become the next bill's dues).
 */
export function recalcBillsFrom(
  billsAfterChange: BillForBalance[],
  start: { createdAtMs: number; id: string },
  startDues: Dues,
): BillSnapshot[] {
  let academicDue = startDues.academicDue;
  let busDue = startDues.busDue;
  return [...billsAfterChange]
    .sort(compareBills)
    .filter((b) => compareBills(b, start) >= 0)
    .map((bill) => {
      const academicPaid = toAmount(bill.academicPaid);
      const busPaid = toAmount(bill.busPaid);
      const totalDue = academicDue + busDue;
      const snap: BillSnapshot = {
        id: bill.id,
        academicDue,
        busDue,
        totalDue,
        balanceAmount: Math.max(0, totalDue - (academicPaid + busPaid)),
      };
      academicDue = Math.max(0, academicDue - academicPaid);
      busDue = Math.max(0, busDue - busPaid);
      return snap;
    });
}

/** Only the snapshots whose stored values differ (saves Firestore writes). */
export function onlyChanged(snapshots: BillSnapshot[], bills: BillForBalance[]): BillSnapshot[] {
  const byId = new Map(bills.map((b) => [b.id, b]));
  return snapshots.filter((s) => {
    const b = byId.get(s.id);
    if (!b) return true;
    return (
      Number(b.academicDue) !== s.academicDue ||
      Number(b.busDue) !== s.busDue ||
      Number(b.totalDue) !== s.totalDue ||
      Number(b.balanceAmount) !== s.balanceAmount
    );
  });
}

export interface BillEdit {
  academicPaid: number;
  busPaid: number;
  totalPaid: number;
  billDate: string;
  paymentMode: PaymentMode;
  notes: string;
  billNumber: string;
}

/** Validate and normalise the fields staff may change. Throws Error with a user-facing message. */
export function validateBillEdit(input: unknown): BillEdit {
  if (!input || typeof input !== "object") throw new Error("Missing bill changes.");
  const raw = input as Record<string, unknown>;

  const amount = (name: string, label: string): number => {
    const v = raw[name];
    const n = typeof v === "number" ? v : Number(String(v ?? "").trim() || "0");
    if (!Number.isFinite(n) || n < 0 || n > MAX_AMOUNT) throw new Error(`${label} must be a number between 0 and ${MAX_AMOUNT}.`);
    return Math.round(n * 100) / 100;
  };
  const academicPaid = amount("academicPaid", "Academic paid");
  const busPaid = amount("busPaid", "Bus paid");
  if (academicPaid + busPaid <= 0) throw new Error("A bill must have a paid amount. Delete the bill instead.");

  const billDate = String(raw.billDate ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(billDate) || Number.isNaN(Date.parse(billDate + "T00:00:00Z"))) {
    throw new Error("Bill date must be a valid date (YYYY-MM-DD).");
  }

  const paymentMode = String(raw.paymentMode ?? "") as PaymentMode;
  if (!PAYMENT_MODES.includes(paymentMode)) throw new Error("Invalid payment mode.");

  const notes = String(raw.notes ?? "").trim();
  if (notes.length > 500) throw new Error("Notes must be 500 characters or fewer.");

  const billNumber = String(raw.billNumber ?? "").trim();
  if (!billNumber || billNumber.length > 30 || !billNumberKey(billNumber)) throw new Error("Bill number is required (max 30 characters).");

  return { academicPaid, busPaid, totalPaid: academicPaid + busPaid, billDate, paymentMode, notes, billNumber };
}

// ─── OTP helpers ───────────────────────────────────────────────────────────

export function generateOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashOtp(otp: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${otp}`).digest("hex");
}

export function otpMatches(otp: string, salt: string, expectedHash: string): boolean {
  if (!/^\d{6}$/.test(otp)) return false;
  const a = Buffer.from(hashOtp(otp, salt), "hex");
  const b = Buffer.from(expectedHash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const OTP_TTL_MS = 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 30_000;
export const OTP_MAX_SENDS_PER_WINDOW = 5;
export const OTP_SEND_WINDOW_MS = 15 * 60_000;

/** Rate limit for sending OTP emails. Returns the kept timestamps, or an error message. */
export function checkOtpSendRate(previousSendsMs: number[], nowMs: number): { ok: true; sends: number[] } | { ok: false; message: string } {
  const recent = previousSendsMs.filter((t) => nowMs - t < OTP_SEND_WINDOW_MS).sort((a, b) => a - b);
  const last = recent[recent.length - 1];
  if (last !== undefined && nowMs - last < OTP_RESEND_COOLDOWN_MS) {
    const wait = Math.ceil((OTP_RESEND_COOLDOWN_MS - (nowMs - last)) / 1000);
    return { ok: false, message: `Please wait ${wait}s before requesting another OTP.` };
  }
  if (recent.length >= OTP_MAX_SENDS_PER_WINDOW) {
    const wait = Math.ceil((OTP_SEND_WINDOW_MS - (nowMs - recent[0])) / 60_000);
    return { ok: false, message: `Too many OTP requests. Try again in about ${wait} minute(s).` };
  }
  return { ok: true, sends: [...recent, nowMs] };
}

// ─── Fee-paid notification to the parent ────────────────────────────────────

/** Android notification channel for fee messages: normal sound, never the bus-stop sound. */
export const FEE_NOTIFICATION_CHANNEL_ID = "fee_updates";

/**
 * Words the parent app (notification_service.dart) treats as a bus arrival,
 * which plays the bus-stop sound. Fee messages must never contain them.
 */
export const BUS_ALERT_WORDS = ["reached", "arriv"];

export interface FeeBillForNotice {
  billNumber?: unknown;
  billDate?: unknown;
  studentName?: unknown;
  academicPaid?: unknown;
  busPaid?: unknown;
  totalPaid?: unknown;
  balanceAmount?: unknown;
  paymentMode?: unknown;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const MODE_LABELS: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", "bank-transfer": "Bank Transfer" };

/** "2026-12-05" → "05-12-2026"; anything else is shown as it is. */
function displayDate(raw: unknown): string {
  const s = String(raw ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
}

/** Title, body and data for the "fee paid" push sent to the parent. */
export function buildFeePaidNotification(bill: FeeBillForNotice, studentNameFallback = "your child") {
  const academic = toAmount(bill.academicPaid);
  const bus = toAmount(bill.busPaid);
  const total = toAmount(bill.totalPaid) || academic + bus;
  const balance = toAmount(bill.balanceAmount);
  const name = String(bill.studentName ?? "").trim() || studentNameFallback;
  const billNo = String(bill.billNumber ?? "").trim();
  const date = displayDate(bill.billDate);
  const mode = MODE_LABELS[String(bill.paymentMode ?? "")] ?? "";

  const parts: string[] = [];
  if (academic > 0) parts.push(`School fee ${inr(academic)}`);
  if (bus > 0) parts.push(`Bus fee ${inr(bus)}`);

  const lines = [
    `${inr(total)} paid for ${name}${parts.length > 1 ? ` (${parts.join(", ")})` : parts.length === 1 ? ` (${parts[0]})` : ""}.`,
    [billNo && `Bill No: ${billNo}`, date && `Date: ${date}`, mode && `Mode: ${mode}`].filter(Boolean).join(" | "),
    balance > 0 ? `Balance to pay: ${inr(balance)}` : "No balance pending. Thank you!",
  ].filter(Boolean);

  return {
    title: "Fee Payment Successful",
    body: lines.join("\n"),
    data: {
      type: "fee_payment",
      billNumber: billNo,
      amount: String(total),
      balance: String(balance),
    },
  };
}
