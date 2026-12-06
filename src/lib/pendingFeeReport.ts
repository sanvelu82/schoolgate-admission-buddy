// Pending-fee report (class / section wise) and its CSV.
// Fees and paid amounts are worked out exactly like the Collect Fee screen:
// fee split from the student record (studentFeeSplit), paid = sum of the
// student's bills of the student's current academic year (matched by
// registration or admission number), balance = fee − paid, never below 0.

import { CLASS_OPTIONS } from "./admissionTypes";
import { studentFeeSplit, sumPaid, toAmount } from "./feeBillLogic";
import { feeYearKey } from "../../functions/src/academicYearLogic";

export interface ReportStudent {
  id?: string;
  registrationNumber?: string;
  admissionNumber?: string;
  studentFullName?: string;
  classApplyingFor?: string;
  section?: string;
  finalFee?: unknown;
  totalFee?: unknown;
  vanFee?: unknown;
  oldBalance?: unknown;
  /** Academic year of the fee (missing = before the first promotion). */
  academicYear?: unknown;
}

export interface ReportBill {
  id?: string;
  billNumber?: string | number;
  billDate?: string;
  regNo: string;
  academicPaid?: unknown;
  busPaid?: unknown;
  totalPaid?: unknown;
  paymentMode?: string;
  createdAt?: unknown;
  academicYear?: unknown;
}

export interface PendingFeeRow {
  className: string;
  section: string;
  regNo: string;
  studentName: string;
  /** This year's academic fee (without old balance). */
  academicFee: number;
  /** Unpaid fee from earlier years; collected as academic. */
  oldBalance: number;
  busFee: number;
  totalFee: number;
  academicPaid: number;
  busPaid: number;
  totalPaid: number;
  academicBalance: number;
  busBalance: number;
  totalBalance: number;
  /** The student's bills, oldest first. */
  bills: ReportBill[];
}

export interface PendingFeeFilter {
  /** Class name, or "all". */
  className: string;
  /** Section, or "all". */
  section: string;
  /** Leave out students with nothing pending. */
  onlyPending?: boolean;
}

export const ALL = "all";

const createdMillis = (b: ReportBill): number =>
  (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ??
  ((b.createdAt as { seconds?: number } | undefined)?.seconds ?? 0) * 1000;

/** Bill date as YYYY-MM-DD (billDate, or the day it was saved). */
export function billDay(b: ReportBill): string {
  if (b.billDate) return b.billDate;
  const ms = createdMillis(b);
  if (!ms) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Oldest bill first: by bill date, then by the time it was saved. */
export function compareBillsOldestFirst(a: ReportBill, b: ReportBill): number {
  const byDay = billDay(a).localeCompare(billDay(b));
  return byDay !== 0 ? byDay : createdMillis(a) - createdMillis(b);
}

/** Class order as in the school (LKG, UKG, I … V), unknown classes after, A→Z. */
export function compareClasses(a: string, b: string): number {
  const ia = CLASS_OPTIONS.indexOf(a);
  const ib = CLASS_OPTIONS.indexOf(b);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, undefined, { numeric: true });
}

/** One row per student, sorted by class, section and name. */
export function buildPendingFeeRows(students: ReportStudent[], bills: ReportBill[], filter: PendingFeeFilter): PendingFeeRow[] {
  const billsByRegNo = new Map<string, ReportBill[]>();
  for (const bill of bills) {
    const key = (bill.regNo ?? "").trim();
    if (!key) continue;
    const list = billsByRegNo.get(key) ?? [];
    list.push(bill);
    billsByRegNo.set(key, list);
  }

  const rows: PendingFeeRow[] = [];
  for (const s of students) {
    const className = (s.classApplyingFor ?? "").trim();
    const section = (s.section ?? "").trim();
    if (filter.className !== ALL && className !== filter.className) continue;
    if (filter.section !== ALL && section !== filter.section) continue;

    // Same matching as Collect Fee: bills saved under either number.
    const keys = [...new Set([s.registrationNumber, s.admissionNumber].map((k) => (k ?? "").trim()).filter(Boolean))];
    // Only bills of the student's current academic year (earlier years' dues are in the old balance).
    const year = feeYearKey(s);
    const studentBills = keys
      .flatMap((k) => billsByRegNo.get(k) ?? [])
      .filter((b) => feeYearKey(b) === year)
      .sort(compareBillsOldestFirst);

    // academicDue includes old balance, exactly as on Collect Fee.
    const { academicFee: academicDue, busFee } = studentFeeSplit(s);
    const oldBalance = toAmount(s.oldBalance);
    const paid = sumPaid(studentBills);
    const academicBalance = Math.max(0, academicDue - paid.academic);
    const busBalance = Math.max(0, busFee - paid.bus);
    const row: PendingFeeRow = {
      className,
      section,
      regNo: (s.registrationNumber || s.admissionNumber || "").trim(),
      studentName: (s.studentFullName ?? "").trim(),
      academicFee: academicDue - oldBalance,
      oldBalance,
      busFee,
      totalFee: academicDue + busFee,
      academicPaid: paid.academic,
      busPaid: paid.bus,
      totalPaid: paid.academic + paid.bus,
      academicBalance,
      busBalance,
      totalBalance: academicBalance + busBalance,
      bills: studentBills,
    };
    if (filter.onlyPending && row.totalBalance <= 0) continue;
    rows.push(row);
  }

  rows.sort(
    (a, b) =>
      compareClasses(a.className, b.className) ||
      a.section.localeCompare(b.section, undefined, { numeric: true }) ||
      a.studentName.localeCompare(b.studentName),
  );
  return rows;
}

export type AmountKey =
  | "academicFee" | "oldBalance" | "busFee" | "totalFee"
  | "academicPaid" | "busPaid" | "totalPaid"
  | "academicBalance" | "busBalance" | "totalBalance";

export const AMOUNT_KEYS: AmountKey[] = [
  "academicFee", "oldBalance", "busFee", "totalFee",
  "academicPaid", "busPaid", "totalPaid",
  "academicBalance", "busBalance", "totalBalance",
];

export type PendingFeeTotals = Record<AmountKey, number> & { students: number };

export function sumRows(rows: PendingFeeRow[]): PendingFeeTotals {
  const totals = { students: rows.length } as PendingFeeTotals;
  for (const k of AMOUNT_KEYS) totals[k] = rows.reduce((acc, r) => acc + r[k], 0);
  return totals;
}

export interface PendingFeeGroup {
  className: string;
  section: string;
  rows: PendingFeeRow[];
  totals: PendingFeeTotals;
}

/** Rows grouped by class + section (rows must already be sorted). */
export function groupByClassSection(rows: PendingFeeRow[]): PendingFeeGroup[] {
  const groups: PendingFeeGroup[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.className === row.className && last.section === row.section) last.rows.push(row);
    else groups.push({ className: row.className, section: row.section, rows: [row], totals: sumRows([]) });
  }
  for (const g of groups) g.totals = sumRows(g.rows);
  return groups;
}

// ─── CSV ────────────────────────────────────────────────────────────────────

export interface PendingFeeCsvOptions {
  /** "split": academic, bus and total columns. "total": total fee / paid / balance only. */
  columns: "split" | "total";
  /** Add a subtotal row after each class + section and a grand total at the end. */
  includeTotals: boolean;
  /** Add every bill of the student on the same row, oldest first. */
  includeBills: boolean;
}

const AMOUNT_HEADERS: Record<AmountKey, string> = {
  academicFee: "Academic Fee",
  oldBalance: "Old Balance",
  busFee: "Bus Fee",
  totalFee: "Total Fee",
  academicPaid: "Academic Paid",
  busPaid: "Bus Paid",
  totalPaid: "Total Paid",
  academicBalance: "Academic Balance (incl. old balance)",
  busBalance: "Bus Balance",
  totalBalance: "Total Balance",
};

const TOTAL_ONLY_KEYS: AmountKey[] = ["totalFee", "totalPaid", "totalBalance"];
const BILL_HEADERS = ["No", "Date", "Academic Paid", "Bus Paid", "Total", "Mode"];

/** One CSV cell: always quoted; text that Excel would run as a formula is made plain text. */
export function csvCell(value: string | number): string {
  if (typeof value === "number") return `"${value}"`;
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
}

const billNumberText = (raw: unknown): string =>
  raw === undefined || raw === null || String(raw).trim() === "" ? "" : `BL-${String(raw).trim().padStart(4, "0")}`;

const MODE_LABELS: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", "bank-transfer": "Bank Transfer" };
const modeText = (mode?: string): string => (mode ? MODE_LABELS[mode] ?? mode : "");

const groupLabel = (g: { className: string; section: string }) =>
  `${g.className || "No class"}${g.section ? ` - ${g.section}` : ""}`;

/** The report as CSV text, with a BOM so Excel reads names correctly. */
export function buildPendingFeeCsv(rows: PendingFeeRow[], options: PendingFeeCsvOptions): string {
  const amountKeys = options.columns === "total" ? TOTAL_ONLY_KEYS : AMOUNT_KEYS;
  const maxBills = options.includeBills ? Math.max(0, ...rows.map((r) => r.bills.length)) : 0;

  const header = ["Class", "Section", "Reg No", "Student Name", ...amountKeys.map((k) => AMOUNT_HEADERS[k])];
  if (options.includeBills) header.push("Bills");
  for (let i = 1; i <= maxBills; i++) header.push(...BILL_HEADERS.map((h) => `Bill ${i} ${h}`));
  const width = header.length;

  const lines: (string | number)[][] = [header];
  const studentLine = (r: PendingFeeRow) => {
    const line: (string | number)[] = [r.className, r.section, r.regNo, r.studentName, ...amountKeys.map((k) => r[k])];
    if (options.includeBills) {
      line.push(r.bills.length);
      for (const b of r.bills) {
        const ac = toAmount(b.academicPaid);
        const bs = toAmount(b.busPaid);
        line.push(billNumberText(b.billNumber), billDay(b), ac, bs, ac + bs, modeText(b.paymentMode));
      }
    }
    return line;
  };
  const totalLine = (label: string, className: string, section: string, totals: PendingFeeTotals) => {
    return [className, section, "", `${label} (${totals.students} students)`, ...amountKeys.map((k) => totals[k])];
  };

  if (options.includeTotals) {
    for (const g of groupByClassSection(rows)) {
      lines.push(...g.rows.map(studentLine));
      lines.push(totalLine(`Subtotal ${groupLabel(g)}`, g.className, g.section, g.totals));
    }
    lines.push(totalLine("Grand Total", "", "", sumRows(rows)));
  } else {
    lines.push(...rows.map(studentLine));
  }

  const body = lines
    .map((line) => {
      const padded = [...line];
      while (padded.length < width) padded.push("");
      return padded.map(csvCell).join(",");
    })
    .join("\r\n");
  return "﻿" + body + "\r\n";
}

/** File name like Pending_Fees_Class-I_Section-A_04-12-2026.csv */
export function pendingFeeFileName(filter: PendingFeeFilter, today = new Date()): string {
  const part = (label: string, plural: string, v: string) => (v === ALL ? `All-${plural}` : `${label}-${v}`).replace(/[^A-Za-z0-9-]+/g, "_");
  const date = `${String(today.getDate()).padStart(2, "0")}-${String(today.getMonth() + 1).padStart(2, "0")}-${today.getFullYear()}`;
  return `Pending_Fees_${part("Class", "Classes", filter.className)}_${part("Section", "Sections", filter.section)}_${date}.csv`;
}
