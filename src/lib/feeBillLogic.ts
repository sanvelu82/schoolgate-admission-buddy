// Pure fee-bill helpers shared by the fee page and feeService.
// billNumberKey() must match functions/src/feeLogic.ts (checked in src/test/feeBills.test.ts).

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

/** Values a bill number may have been stored as (older bills used numbers). */
export function billNumberQueryValues(raw: string): (string | number)[] {
  const trimmed = raw.trim();
  const values: (string | number)[] = [trimmed];
  const n = Number(trimmed);
  if (trimmed && Number.isFinite(n) && String(n) === trimmed) values.push(n);
  return values;
}

export interface StudentFeeSource {
  finalFee?: unknown;
  totalFee?: unknown;
  vanFee?: unknown;
  /** Unpaid fee carried over from earlier years; collected as part of academic. */
  oldBalance?: unknown;
}

/**
 * Same split as the mobile app: academic = finalFee/totalFee − vanFee + oldBalance,
 * transport = vanFee. Old balance (earlier years' dues) is collected as academic.
 */
export function studentFeeSplit(student: StudentFeeSource): { academicFee: number; busFee: number } {
  const busFee = toAmount(student.vanFee);
  const total = toAmount(student.finalFee || student.totalFee);
  return { academicFee: Math.max(0, total - busFee) + toAmount(student.oldBalance), busFee };
}

/** Total academic / bus amounts paid across a student's bills. */
export function sumPaid(bills: { academicPaid?: unknown; busPaid?: unknown }[]): { academic: number; bus: number } {
  return bills.reduce(
    (acc, b) => ({ academic: acc.academic + toAmount(b.academicPaid), bus: acc.bus + toAmount(b.busPaid) }),
    { academic: 0, bus: 0 },
  );
}

export interface FeePaymentValidationInput {
  academicPaid: number;
  busPaid: number;
  academicBalance: number;
  busBalance: number;
  allowZeroTotal?: boolean;
}

export type FeePaymentValidationResult =
  | { ok: true }
  | { ok: false; error: string; academicError?: string; busError?: string };

/**
 * Validates that fee payments are non-negative and never exceed each
 * head's remaining balance (e.g. entering ₹6,000 for ₹5,000 academic due).
 */
export function validateFeePayment(input: FeePaymentValidationInput): FeePaymentValidationResult {
  const ac = Number(input.academicPaid);
  const bus = Number(input.busPaid);
  let academicError: string | undefined;
  let busError: string | undefined;

  if (!Number.isFinite(ac) || ac < 0) {
    academicError = "Academic fee payment must be ₹0 or more.";
  } else if (ac > input.academicBalance) {
    academicError = `Academic fee payment (₹${ac.toLocaleString("en-IN")}) cannot exceed the balance (₹${input.academicBalance.toLocaleString("en-IN")}).`;
  }

  if (!Number.isFinite(bus) || bus < 0) {
    busError = "Bus fee payment must be ₹0 or more.";
  } else if (bus > input.busBalance) {
    busError = `Bus fee payment (₹${bus.toLocaleString("en-IN")}) cannot exceed the balance (₹${input.busBalance.toLocaleString("en-IN")}).`;
  }

  if (academicError || busError) {
    return {
      ok: false,
      error: academicError || busError!,
      academicError,
      busError,
    };
  }

  if (!input.allowZeroTotal && ac + bus <= 0) {
    return { ok: false, error: "Please enter an amount to pay." };
  }

  return { ok: true };
}

/** A new random key for one Pay attempt; retries of the same attempt reuse it. */
export function newPaymentAttemptKey(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c?.randomUUID) return "pay_" + c.randomUUID().replace(/-/g, "");
  return "pay_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

// ─── Automatic bill numbers ─────────────────────────────────────────────────

/** First automatic bill number. Auto numbers never go below this. */
export const AUTO_BILL_NUMBER_START = 10015;

/** How many used numbers in a row the auto number will skip before giving up. */
export const AUTO_BILL_NUMBER_MAX_SKIP = 200;

/** Where auto numbering continues from: the stored counter, but never below the start. */
export function autoBillNumberFloor(counterNext: unknown): number {
  const n = Math.floor(Number(counterNext));
  return Number.isFinite(n) && n > AUTO_BILL_NUMBER_START ? n : AUTO_BILL_NUMBER_START;
}

/**
 * First number at or above `from` that no bill uses yet (by billNumberKey).
 * Throws if too many numbers in a row are taken.
 */
export function nextFreeBillNumber(from: number, usedKeys: ReadonlySet<string>): number {
  for (let n = from, i = 0; i <= AUTO_BILL_NUMBER_MAX_SKIP; n++, i++) {
    if (!usedKeys.has(billNumberKey(n)!)) return n;
  }
  throw new Error(`No free bill number found after ${from}.`);
}

/** Bill-number keys of all the given bills. */
export function usedBillNumberKeys(bills: { billNumber?: unknown }[]): Set<string> {
  const keys = new Set<string>();
  for (const b of bills) {
    const k = billNumberKey(b.billNumber);
    if (k) keys.add(k);
  }
  return keys;
}

/**
 * Search match on bill number. "10015", "BL-10015", "bl10015" and "010015" all
 * find bill 10015; a part of the number ("1001") lists every bill containing it.
 */
export function billNumberMatches(billNumber: unknown, search: string): boolean {
  const q = billNumberKey(search);
  const k = billNumberKey(billNumber);
  if (!q || !k) return false;
  return k.slice(2).includes(q.slice(2));
}
