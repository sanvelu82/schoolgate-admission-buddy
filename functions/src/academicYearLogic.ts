// Academic years, promotion and the "ready to leave" list.
// Pure helpers with no imports, shared by the website (src/lib/academicYearService.ts)
// and the Cloud Functions (feeBills.ts). Unit tests: src/test/academicYear.test.ts.
//
// How years keep fees apart
// ─────────────────────────
// • Every student has a fee year: `students/{id}.academicYear` ("2027-28").
//   Students saved before the first promotion have none; their year is the
//   "legacy" year (shown with the label stored in the settings doc).
// • Every new bill copies the student's fee year into `feeBills/{id}.academicYear`.
//   Bills saved before this feature have none and belong to the legacy year.
// • A student's paid amount = only the bills of the student's current fee year.
//   So after a promotion last year's bills no longer count against this
//   year's fee; what was still pending is carried into `oldBalance`.
// • Promoting writes the closed year's figures to `students/{id}.yearHistory`.

export const ACADEMIC_YEAR_SETTINGS_COLLECTION = "app_settings";
export const ACADEMIC_YEAR_SETTINGS_DOC = "academicYear";
/** One doc per started year (id = label, e.g. "2027-28"): the fee rates it was started with. */
export const ACADEMIC_YEARS_COLLECTION = "academicYears";
/** Students who finished the last class (or left), kept until their TC is issued. */
export const LEAVING_STUDENTS_COLLECTION = "leavingStudents";
/** One doc per promotion (class + section), with what is needed to undo it. */
export const PROMOTION_BATCHES_COLLECTION = "promotionBatches";

/** Months are 1–12. The school year starts in June. */
export const ACADEMIC_YEAR_START_MONTH = 6;

const toAmount = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const str = (value: unknown): string => (value === null || value === undefined ? "" : String(value)).trim();

// ─── Year labels ────────────────────────────────────────────────────────────

/** "2026-27": four-digit start year, dash, the next year's last two digits. */
export function isValidYearLabel(label: unknown): label is string {
  const m = /^(\d{4})-(\d{2})$/.exec(str(label));
  if (!m) return false;
  const start = Number(m[1]);
  return start >= 2000 && start <= 2200 && (start + 1) % 100 === Number(m[2]);
}

export function yearLabelFromStart(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

export function yearStartOf(label: string): number {
  return Number(label.slice(0, 4));
}

/** The academic year a date falls in (June → May). */
export function yearLabelForDate(date: Date, startMonth = ACADEMIC_YEAR_START_MONTH): string {
  const y = date.getFullYear();
  return yearLabelFromStart(date.getMonth() + 1 >= startMonth ? y : y - 1);
}

export function nextYearLabel(label: string): string {
  return yearLabelFromStart(yearStartOf(label) + 1);
}

export function previousYearLabel(label: string): string {
  return yearLabelFromStart(yearStartOf(label) - 1);
}

export interface AcademicYearSettings {
  /** The year new admissions and new bills go into. Empty before the first promotion. */
  current?: string;
  /** Label for students and bills saved before the first promotion (no academicYear). */
  legacyLabel?: string;
}

/** The fee-year key everything is matched on ("" = legacy year). */
export function feeYearKey(record: { academicYear?: unknown } | null | undefined): string {
  return str(record?.academicYear);
}

export function sameFeeYear(a: { academicYear?: unknown } | null | undefined, b: { academicYear?: unknown } | null | undefined): boolean {
  return feeYearKey(a) === feeYearKey(b);
}

/** Readable label for a fee-year key. */
export function yearLabelOf(key: string, settings?: AcademicYearSettings | null): string {
  if (key) return key;
  if (settings?.legacyLabel) return settings.legacyLabel;
  // No year started yet: the records simply belong to the current year.
  return isValidYearLabel(settings?.current) ? previousYearLabel(settings!.current!) : "Current year";
}

/** The current year key (what new students / bills get). */
export function currentYearKey(settings?: AcademicYearSettings | null): string {
  return isValidYearLabel(settings?.current) ? settings!.current! : "";
}

// ─── Bills of a student's current year ──────────────────────────────────────

export interface YearStudent {
  registrationNumber?: unknown;
  admissionNumber?: unknown;
  academicYear?: unknown;
  finalFee?: unknown;
  totalFee?: unknown;
  vanFee?: unknown;
  oldBalance?: unknown;
}

export interface YearBill {
  regNo?: unknown;
  academicYear?: unknown;
  academicPaid?: unknown;
  busPaid?: unknown;
}

/** Numbers a student's bills may be saved under (registration or admission number). */
export function studentRegKeys(student: YearStudent): string[] {
  return [...new Set([str(student.registrationNumber), str(student.admissionNumber)].filter(Boolean))];
}

/** The student's bills that belong to the student's current fee year. */
export function billsOfCurrentYear<T extends YearBill>(student: YearStudent, bills: readonly T[]): T[] {
  const keys = studentRegKeys(student);
  const year = feeYearKey(student);
  return bills.filter((b) => keys.includes(str(b.regNo)) && feeYearKey(b) === year);
}

/** Bills of the student from earlier years (newest year first is up to the caller). */
export function billsOfEarlierYears<T extends YearBill>(student: YearStudent, bills: readonly T[]): T[] {
  const keys = studentRegKeys(student);
  const year = feeYearKey(student);
  return bills.filter((b) => keys.includes(str(b.regNo)) && feeYearKey(b) !== year);
}

export interface YearPending {
  /** School fee due this year, including the old balance carried in. */
  academicDue: number;
  busDue: number;
  academicPaid: number;
  busPaid: number;
  academicPending: number;
  busPending: number;
  totalPending: number;
  /** Paid more than due (not carried into the next year). */
  overpaid: number;
}

/** Fee, paid and pending for the student's current year (same rules as Collect Fee). */
export function yearPending(student: YearStudent, allBills: readonly YearBill[]): YearPending {
  const busDue = toAmount(student.vanFee);
  const total = toAmount(student.finalFee || student.totalFee);
  const academicDue = Math.max(0, total - busDue) + toAmount(student.oldBalance);
  let academicPaid = 0;
  let busPaid = 0;
  for (const b of billsOfCurrentYear(student, allBills)) {
    academicPaid += toAmount(b.academicPaid);
    busPaid += toAmount(b.busPaid);
  }
  const academicPending = Math.max(0, academicDue - academicPaid);
  const busPending = Math.max(0, busDue - busPaid);
  return {
    academicDue,
    busDue,
    academicPaid,
    busPaid,
    academicPending,
    busPending,
    totalPending: academicPending + busPending,
    overpaid: Math.max(0, academicPaid - academicDue) + Math.max(0, busPaid - busDue),
  };
}

// ─── Classes ────────────────────────────────────────────────────────────────

export type NextClass = { kind: "promote"; toClass: string } | { kind: "final" } | { kind: "unknown" };

/** Where a class goes next. The last class in `classOrder` leaves the school. */
export function nextClassOf(className: string, classOrder: readonly string[]): NextClass {
  const i = classOrder.indexOf(str(className));
  if (i === -1) return { kind: "unknown" };
  if (i === classOrder.length - 1) return { kind: "final" };
  return { kind: "promote", toClass: classOrder[i + 1] };
}

// ─── Fee rates for a year ───────────────────────────────────────────────────

export interface FeePart {
  name: string;
  amount: number;
}

export interface ClassRate {
  academicFee: number;
  /** Extra fee parts for the class (books, uniform, exam …). */
  additionalFees: FeePart[];
}

export const MAX_RATE = 10_000_000;

/** Fee parts without blank rows, names trimmed. Throws on bad input. */
export function cleanFeeParts(parts: readonly FeePart[] | undefined): FeePart[] {
  const out: FeePart[] = [];
  for (const p of parts ?? []) {
    const name = str(p?.name);
    const amount = Number(p?.amount);
    if (!name && (!Number.isFinite(amount) || amount === 0)) continue;
    if (!name) throw new Error("Give every fee part a name.");
    if (!Number.isFinite(amount) || amount < 0 || amount > MAX_RATE) throw new Error(`${name}: enter a valid amount.`);
    out.push({ name, amount });
  }
  const names = out.map((p) => p.name.toLowerCase());
  const dup = names.find((n, i) => names.indexOf(n) !== i);
  if (dup) throw new Error(`Fee part "${dup}" is listed twice.`);
  return out;
}

// ─── Promotion ──────────────────────────────────────────────────────────────

export type PromotionAction = "promote" | "repeat" | "leave" | "remove";

export const PROMOTION_ACTION_LABELS: Record<PromotionAction, string> = {
  promote: "Promote",
  repeat: "Repeat class",
  leave: "Ready to leave",
  remove: "Remove now (TC issued)",
};

export interface PromotionStudent extends YearStudent {
  id: string;
  studentFullName?: unknown;
  classApplyingFor?: unknown;
  section?: unknown;
  transportRequired?: unknown;
  stopId?: unknown;
  academicFee?: unknown;
  additionalFees?: unknown;
  scholarshipAmount?: unknown;
  rteAmount?: unknown;
  oldBalanceNote?: unknown;
  yearHistory?: unknown;
}

export interface YearHistoryEntry {
  /** Fee-year key of the closed year ("" = legacy year). */
  yearKey: string;
  label: string;
  className: string;
  section: string;
  academicFee: number;
  additionalFees: FeePart[];
  vanFee: number;
  scholarshipAmount: number;
  rteAmount: number;
  totalFee: number;
  finalFee: number;
  /** Old balance the year started with. */
  openingBalance: number;
  academicPaid: number;
  busPaid: number;
  /** Carried into the next year as old balance. */
  pendingCarried: number;
  overpaid: number;
  action: PromotionAction;
  batchId: string;
  closedAt: string;
}

/** The student fields a promotion may change; their old values are kept for undo. */
export const PROMOTION_FIELDS = [
  "classApplyingFor", "section", "academicYear",
  "academicFee", "additionalFees", "vanFee", "scholarshipAmount", "rteAmount", "totalFee", "finalFee",
  "oldBalance", "oldBalanceNote", "yearHistory", "lastPromotionBatchId",
] as const;

export interface PromotionOptions {
  action: PromotionAction;
  toClass: string;
  toSection: string;
  /** Label of the year being closed for this student. */
  fromLabel: string;
  /** The new year ("2027-28"). */
  toYear: string;
  /** Rates of the class the student goes to (promote / repeat). */
  rate: ClassRate | null;
  /** New yearly bus fee of the student's stop, or null if the stop is unknown. */
  stopFee: number | null;
  keepScholarship: boolean;
  keepRte: boolean;
  batchId: string;
  nowIso: string;
}

export interface PromotionPlan {
  studentId: string;
  action: PromotionAction;
  /** Ready to write, or the reason it can't be. */
  error: string | null;
  warnings: string[];
  pending: YearPending;
  /** New fee figures (promote / repeat). */
  newFee: {
    academicFee: number;
    additionalFees: FeePart[];
    vanFee: number;
    scholarshipAmount: number;
    rteAmount: number;
    totalFee: number;
    finalFee: number;
    oldBalance: number;
  } | null;
  /** Fields to write on the student (promote / repeat / leave). */
  update: Record<string, unknown>;
  /** Old values of every field in `update` (null = the field was missing). */
  before: Record<string, unknown>;
  history: YearHistoryEntry;
}

const readParts = (raw: unknown): FeePart[] =>
  Array.isArray(raw)
    ? raw.map((p) => ({ name: str((p as FeePart | undefined)?.name), amount: toAmount((p as FeePart | undefined)?.amount) })).filter((p) => p.name || p.amount > 0)
    : [];

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * Work out what promoting / keeping back / sending off one student writes.
 * Pending fee of the closing year becomes the new old balance; the new year's
 * fee comes from the class rate and the stop's bus fee.
 */
export function planPromotion(student: PromotionStudent, allBills: readonly YearBill[], o: PromotionOptions): PromotionPlan {
  const warnings: string[] = [];
  let error: string | null = null;
  const pending = yearPending(student, allBills);
  const fromClass = str(student.classApplyingFor);
  const fromSection = str(student.section);

  const prevHistory = Array.isArray(student.yearHistory) ? (student.yearHistory as YearHistoryEntry[]) : [];
  const history: YearHistoryEntry = {
    yearKey: feeYearKey(student),
    label: o.fromLabel,
    className: fromClass,
    section: fromSection,
    academicFee: toAmount(student.academicFee),
    additionalFees: readParts(student.additionalFees),
    vanFee: toAmount(student.vanFee),
    scholarshipAmount: toAmount(student.scholarshipAmount),
    rteAmount: toAmount(student.rteAmount),
    totalFee: toAmount(student.totalFee),
    finalFee: toAmount(student.finalFee || student.totalFee),
    openingBalance: toAmount(student.oldBalance),
    academicPaid: pending.academicPaid,
    busPaid: pending.busPaid,
    pendingCarried: pending.totalPending,
    overpaid: pending.overpaid,
    action: o.action,
    batchId: o.batchId,
    closedAt: o.nowIso,
  };

  if (!isValidYearLabel(o.toYear)) error = "The new academic year is not valid.";
  else if (feeYearKey(student) === o.toYear) error = `Already in ${o.toYear}.`;

  if (pending.overpaid > 0) warnings.push(`Paid ${inr(pending.overpaid)} more than the fee; this is not carried forward.`);

  const update: Record<string, unknown> = {};
  let newFee: PromotionPlan["newFee"] = null;

  if (o.action === "promote" || o.action === "repeat") {
    const toClass = o.action === "repeat" ? fromClass : str(o.toClass);
    const toSection = str(o.toSection);
    if (!toClass) error = error ?? "Choose the class to promote to.";
    if (!o.rate) error = error ?? `No fee set for class ${toClass || "?"} in ${o.toYear}.`;

    const rate = o.rate ?? { academicFee: 0, additionalFees: [] };
    const additionalFees = rate.additionalFees.map((p) => ({ name: p.name, amount: toAmount(p.amount) }));
    const academicFee = toAmount(rate.academicFee);

    let vanFee = 0;
    const usesBus = str(student.transportRequired).toLowerCase() !== "no" && (toAmount(student.vanFee) > 0 || !!str(student.stopId));
    if (usesBus) {
      if (o.stopFee !== null) vanFee = toAmount(o.stopFee);
      else {
        vanFee = toAmount(student.vanFee);
        warnings.push(`Bus stop not found; bus fee kept at ${inr(vanFee)}.`);
      }
    }

    const totalFee = academicFee + vanFee + additionalFees.reduce((s, p) => s + p.amount, 0);
    let scholarshipAmount = o.keepScholarship ? toAmount(student.scholarshipAmount) : 0;
    let rteAmount = o.keepRte ? toAmount(student.rteAmount) : 0;
    if (rteAmount > totalFee) {
      warnings.push(`RTE amount reduced from ${inr(rteAmount)} to the new fee ${inr(totalFee)}.`);
      rteAmount = totalFee;
    }
    if (scholarshipAmount > totalFee - rteAmount) {
      warnings.push(`Scholarship reduced from ${inr(scholarshipAmount)} to ${inr(totalFee - rteAmount)} (more than the fee).`);
      scholarshipAmount = totalFee - rteAmount;
    }
    const finalFee = totalFee - rteAmount - scholarshipAmount;
    const oldBalance = pending.totalPending;
    const parts = [
      pending.academicPending > 0 ? `school ${inr(pending.academicPending)}` : "",
      pending.busPending > 0 ? `bus ${inr(pending.busPending)}` : "",
    ].filter(Boolean);

    newFee = { academicFee, additionalFees, vanFee, scholarshipAmount, rteAmount, totalFee, finalFee, oldBalance };
    Object.assign(update, {
      classApplyingFor: toClass,
      section: toSection,
      academicYear: o.toYear,
      academicFee,
      additionalFees,
      vanFee,
      scholarshipAmount,
      rteAmount,
      totalFee,
      finalFee,
      oldBalance,
      oldBalanceNote: oldBalance > 0 ? `Pending from ${o.fromLabel} (${parts.join(" + ")})`.slice(0, 200) : "",
      yearHistory: [...prevHistory, history],
      lastPromotionBatchId: o.batchId,
    });
  } else {
    // leave / remove: the student keeps their class and fee; they move to the leaving list.
    Object.assign(update, { lastPromotionBatchId: o.batchId });
    if (pending.totalPending > 0) warnings.push(`${inr(pending.totalPending)} fee still pending.`);
  }

  const before: Record<string, unknown> = {};
  for (const key of Object.keys(update)) {
    const v = (student as unknown as Record<string, unknown>)[key];
    before[key] = v === undefined ? null : v;
  }

  return { studentId: student.id, action: o.action, error, warnings, pending, newFee, update, before, history };
}

// ─── Leaving list ───────────────────────────────────────────────────────────

/** Extra fields stored on a `leavingStudents` doc (the rest is the student record as it was). */
export interface LeavingInfo {
  leavingYearLabel: string;
  leftFromClass: string;
  leftFromSection: string;
  /** "Completed V" or "Left school". */
  leavingReason: string;
  lastPromotionBatchId: string;
}

// ─── Bus fee of a stop changed ──────────────────────────────────────────────

export interface StopFeeStudent extends PromotionStudent {
  pickupLocation?: unknown;
}

export type StopFeePlan =
  | { ok: false; studentId: string; skip: string }
  | { ok: true; studentId: string; skip: null; custom: boolean; oldVanFee: number; update: { vanFee: number; totalFee: number; finalFee: number } };

/**
 * New bus fee for a student whose stop's fee changed. Only students in the
 * current fee year are changed (students not promoted yet keep last year's fee).
 * `custom` = the student's bus fee differed from the stop's old fee.
 */
/**
 * The academic fee most students of a class-section pay this year, or null
 * when there is no clear majority (fewer than 3 students, or under half).
 */
export function usualAcademicFee(students: readonly { academicFee?: unknown }[]): number | null {
  if (students.length < 3) return null;
  const counts = new Map<number, number>();
  for (const s of students) {
    const fee = toAmount(s.academicFee);
    counts.set(fee, (counts.get(fee) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  for (const [fee, count] of counts) if (count > bestCount) { best = fee; bestCount = count; }
  return bestCount * 2 >= students.length ? best : null;
}

/**
 * Warning for a student whose own academic fee differs from the usual one of
 * the class (a fee set by hand, not through scholarship / RTE): promotion
 * gives them the class fee, so the office must look at it.
 */
export function specialFeeWarning(student: { academicFee?: unknown }, usualFee: number | null, newAcademicFee: number): string | null {
  if (usualFee === null) return null;
  const own = toAmount(student.academicFee);
  if (own === usualFee) return null;
  return `Own fee this year: academic ${inr(own)} (class: ${inr(usualFee)}). The new fee uses the class fee ${inr(newAcademicFee)}; if the special fee continues, change it in Edit Student Fee after promoting.`;
}

export function planStopFeeChange(student: StopFeeStudent, oldStopFee: number, newStopFee: number, yearKey: string): StopFeePlan {
  const id = student.id;
  if (str(student.transportRequired).toLowerCase() === "no") return { ok: false, studentId: id, skip: "Transport not required" };
  if (feeYearKey(student) !== yearKey) return { ok: false, studentId: id, skip: "Not promoted to the current year yet" };
  const oldVanFee = toAmount(student.vanFee);
  const vanFee = toAmount(newStopFee);
  if (oldVanFee === vanFee) return { ok: false, studentId: id, skip: "Already this fee" };
  const additional = readParts(student.additionalFees).reduce((s, p) => s + p.amount, 0);
  const totalFee = toAmount(student.academicFee) + vanFee + additional;
  const finalFee = totalFee - toAmount(student.rteAmount) - toAmount(student.scholarshipAmount);
  if (finalFee < 0) return { ok: false, studentId: id, skip: "Scholarship / RTE would be more than the fee" };
  return { ok: true, studentId: id, skip: null, custom: oldVanFee !== toAmount(oldStopFee), oldVanFee, update: { vanFee, totalFee, finalFee } };
}

// ─── Closed-year bill changed (Cloud Function) ──────────────────────────────

/**
 * A bill of the year just closed was edited or deleted after the promotion.
 * The pending carried into this year changes by the same amount the paid
 * amount went down (delete: by the whole bill). Returns the new old balance,
 * or an error when the bill is older than the last closed year.
 */
export function oldBalanceAfterClosedBillChange(
  student: { oldBalance?: unknown; yearHistory?: unknown; academicYear?: unknown },
  billYearKey: string,
  paidBefore: number,
  paidAfter: number,
): { ok: true; oldBalance: number; delta: number } | { ok: false; message: string } {
  const history = Array.isArray(student.yearHistory) ? (student.yearHistory as YearHistoryEntry[]) : [];
  const last = history[history.length - 1];
  if (!last || str(last.yearKey) !== billYearKey) {
    return { ok: false, message: "This bill is from an older academic year. Correct the student's old balance in Edit Student Fee instead." };
  }
  const delta = toAmount(paidBefore) - toAmount(paidAfter);
  return { ok: true, delta, oldBalance: Math.max(0, toAmount(student.oldBalance) + delta) };
}
