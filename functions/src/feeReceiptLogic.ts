// Fee receipts: pure rules shared by the Cloud Functions (feeReceipts.ts, feeReceiptPdf.ts)
// and the website (office print, verify page). No Firebase imports here.
//
// How a receipt is protected:
//   • Each bill gets ONE random code, made on the server and kept in `feeReceipts/{billId}`,
//     a collection no website, app or script can read or write (firestore.rules).
//   • The QR on the receipt opens <school site>/v/<code>. Signed-in office staff see the
//     bill as it is in the school record now, and compare it with the paper.
//   • A copied QR therefore only ever shows the real bill it was copied from.

import { feeYearKey, yearLabelForDate, yearLabelOf, type AcademicYearSettings } from "./academicYearLogic.js";

export const FEE_RECEIPTS_COLLECTION = "feeReceipts";

// ─── Codes and links ────────────────────────────────────────────────────────

/** No 0/O, 1/I/L: staff may have to type a code from paper. */
export const RECEIPT_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const RECEIPT_CODE_LENGTH = 8;

/** `randomInt(max)` must be cryptographically random (crypto.randomInt on the server). */
export function makeReceiptCode(randomInt: (max: number) => number): string {
  let s = "";
  for (let i = 0; i < RECEIPT_CODE_LENGTH; i++) s += RECEIPT_CODE_ALPHABET[randomInt(RECEIPT_CODE_ALPHABET.length)];
  return s;
}

/** "k7q2-m9xd " → "K7Q2M9XD"; null when it can't be a receipt code. */
export function cleanReceiptCode(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 40) return null;
  const s = raw.toUpperCase().replace(/[\s-]/g, "");
  return s.length === RECEIPT_CODE_LENGTH && [...s].every((c) => RECEIPT_CODE_ALPHABET.includes(c)) ? s : null;
}

/** "K7Q2M9XD" → "K7Q2-M9XD", as printed. */
export function showReceiptCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export const VERIFY_PATH = "/v";

/** Only this shape may follow /login?next=, so the login page can never send staff to another site. */
export function isVerifyPath(path: unknown): path is string {
  return typeof path === "string" && /^\/v\/[A-Za-z0-9-]{1,40}$/.test(path);
}

/**
 * The address printed in the QR: the school's own site from the functions settings,
 * or the school project's free Firebase Hosting address when none is set.
 */
export function receiptSiteUrl(configured: unknown, projectId: string): string {
  const s = String(configured ?? "").trim().replace(/\/+$/, "");
  if (/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(s)) return s.toLowerCase();
  return `https://${projectId}.web.app`;
}

export function verifyUrl(site: string, code: string): string {
  return `${site}${VERIFY_PATH}/${code}`;
}

// ─── What a receipt shows ───────────────────────────────────────────────────

export interface ReceiptItem {
  name: string;
  /** null on very old bills that did not store what was due. */
  due: number | null;
  paid: number;
}

export interface ReceiptSchool {
  name: string;
  tag: string;
  contact: string[];
  logoUrl: string;
}

export interface FeeReceipt {
  billId: string;
  /** As printed: "BL-10234". */
  billNo: string;
  date: string;
  /** When the bill was saved. Empty only when the bill has no saved time. */
  time: string;
  /** Set when the bill was saved on another day than its bill date: that day and time (office check page). */
  enteredOn?: string;
  year: string;
  studentName: string;
  regNo: string;
  classSection: string;
  mode: string;
  receivedBy: string;
  items: ReceiptItem[];
  due: number | null;
  paid: number;
  balance: number | null;
  notes: string;
  code: string;
  qr: ReceiptQr;
  school: ReceiptSchool;
}

export interface ReceiptQr {
  /** Modules per side. */
  size: number;
  /** SVG path (1 unit = 1 module) of the dark modules. */
  path: string;
}

export interface ReceiptBill {
  billNumber?: unknown;
  billDate?: unknown;
  regNo?: unknown;
  studentName?: unknown;
  className?: unknown;
  section?: unknown;
  academicDue?: unknown;
  busDue?: unknown;
  academicPaid?: unknown;
  busPaid?: unknown;
  totalPaid?: unknown;
  totalDue?: unknown;
  balanceAmount?: unknown;
  paymentMode?: unknown;
  notes?: unknown;
  academicYear?: unknown;
  receivedBy?: unknown;
  /** Other fee types, once bills store them: [{ name, due, paid }]. Replaces academic / bus when present. */
  items?: unknown;
}

const MODES: Record<string, string> = { cash: "Cash", upi: "UPI", card: "Card", "bank-transfer": "Bank transfer" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const IST_OFFSET_MS = 330 * 60_000;

/** More fee lines than this do not fit; the rest is added up in one line. */
export const MAX_RECEIPT_ROWS = 7;

/** Same as feeLogic.ts, which can't be loaded in the browser (it uses Node's crypto). */
const toAmount = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const text = (v: unknown, max = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const two = (n: number) => String(n).padStart(2, "0");
const amountOrNull = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.max(0, Number(v)));
const paise = (n: number) => Math.round(n * 100) / 100;

/** 412 → "BL-0412" (same as the website lists); a typed "BL-412" is not prefixed twice. */
export function showBillNo(n: unknown): string {
  const s = text(n, 30).replace(/^BL[-\s]*/i, "");
  return s ? `BL-${s.padStart(4, "0")}` : "N/A";
}

/** Indian time, whatever clock the server or computer uses. */
export function istDateTime(ms: number): { key: string; date: string; time: string } {
  const d = new Date(ms + IST_OFFSET_MS);
  const h = d.getUTCHours();
  return {
    key: `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`,
    date: `${two(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    time: `${two(h % 12 || 12)}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${h < 12 ? "AM" : "PM"}`,
  };
}

function billDateParts(raw: unknown): { key: string; date: string } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(raw));
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? { key: m[0], date: `${m[3]} ${month} ${m[1]}` } : null;
}

/** Fee lines of a bill. Today: academic and bus. Later: whatever list the bill stores. */
export function receiptItems(bill: ReceiptBill): ReceiptItem[] {
  let items: ReceiptItem[];
  const stored = Array.isArray(bill.items) ? bill.items : [];
  const listed = stored
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object")
    .map((x) => ({ name: text(x.name, 60), due: amountOrNull(x.due), paid: toAmount(x.paid) }))
    .filter((x) => x.name);
  if (listed.length) {
    items = listed;
  } else {
    items = [
      { name: "Academic Fee", due: amountOrNull(bill.academicDue), paid: toAmount(bill.academicPaid) },
      { name: "Bus Fee", due: amountOrNull(bill.busDue), paid: toAmount(bill.busPaid) },
    ];
  }
  const used = items.filter((x) => x.paid > 0 || (x.due ?? 0) > 0);
  if (used.length <= MAX_RECEIPT_ROWS) return used;
  const keep = used.slice(0, MAX_RECEIPT_ROWS - 1);
  const rest = used.slice(MAX_RECEIPT_ROWS - 1);
  return [
    ...keep,
    {
      name: `Other fees (${rest.length} items)`,
      due: rest.some((x) => x.due === null) ? null : paise(rest.reduce((s, x) => s + (x.due ?? 0), 0)),
      paid: paise(rest.reduce((s, x) => s + x.paid, 0)),
    },
  ];
}

export interface ReceiptSchoolSource {
  name: string;
  shortName: string;
  tagline: string;
  contactPhone: string;
  contactEmail: string;
  logoUrl: string;
}

/** School name and the line under it, in capitals as the school asked. */
export function receiptSchool(p: ReceiptSchoolSource): ReceiptSchool {
  const name = p.name.trim().toUpperCase();
  const short = p.shortName.trim().toUpperCase();
  const tag = short && short !== name ? (/SCHOOL/.test(short) ? short : `${short} SCHOOL`) : p.tagline.trim().toUpperCase();
  return { name, tag, contact: [p.contactPhone.trim(), p.contactEmail.trim()].filter(Boolean), logoUrl: p.logoUrl };
}

export function buildReceipt(input: {
  billId: string;
  bill: ReceiptBill;
  createdAtMs: number;
  code: string;
  qr: ReceiptQr;
  school: ReceiptSchool;
  yearSettings?: AcademicYearSettings | null;
}): FeeReceipt {
  const { bill, createdAtMs } = input;
  const entered = createdAtMs > 0 ? istDateTime(createdAtMs) : null;
  const billed = billDateParts(bill.billDate);
  const items = receiptItems(bill);
  const paid = toAmount(bill.totalPaid) || paise(items.reduce((s, x) => s + x.paid, 0));
  const storedBalance = amountOrNull(bill.balanceAmount);
  const due = items.length === 0 || items.some((x) => x.due === null) ? amountOrNull(bill.totalDue) : paise(items.reduce((s, x) => s + (x.due ?? 0), 0));
  const cls = text(bill.className, 40);
  const sec = text(bill.section, 20);
  const yearKey = feeYearKey(bill);
  // "Current year" (no academic year was ever started): the year the bill date falls in.
  let year = yearLabelOf(yearKey, input.yearSettings);
  const dateKey = billed?.key ?? entered?.key;
  if (!/^\d{4}/.test(year) && dateKey) year = yearLabelForDate(new Date(`${dateKey}T12:00:00`));
  return {
    billId: input.billId,
    billNo: showBillNo(bill.billNumber),
    date: billed?.date ?? entered?.date ?? "N/A",
    time: entered?.time ?? "",
    ...(entered && billed && billed.key !== entered.key ? { enteredOn: `${entered.date}, ${entered.time}` } : {}),
    year,
    studentName: text(bill.studentName) || "N/A",
    regNo: text(bill.regNo, 40) || "N/A",
    classSection: [cls, sec].filter(Boolean).join(" - ") || "N/A",
    mode: MODES[text(bill.paymentMode)] ?? (text(bill.paymentMode, 30) || "N/A"),
    // Bills saved before this field existed.
    receivedBy: text(bill.receivedBy, 60) || "School office",
    items,
    due,
    paid,
    balance: due !== null ? paise(Math.max(0, due - paid)) : storedBalance,
    notes: text(bill.notes, 500),
    code: input.code,
    qr: input.qr,
    school: input.school,
  };
}

/** "Date and time" cell. */
export function receiptDateTime(r: Pick<FeeReceipt, "date" | "time">): string {
  return r.time ? `${r.date}, ${r.time}` : r.date;
}

// ─── Numbers ────────────────────────────────────────────────────────────────

/** 12500 → "12,500.00" (Indian grouping). Written out so the server and every browser agree. */
export function inr(n: number, decimals = 2): string {
  const [whole, frac] = Math.abs(n).toFixed(decimals).split(".");
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${n < 0 ? "-" : ""}${head ? `${head},` : ""}${whole.slice(-3)}${frac ? `.${frac}` : ""}`;
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen",
  "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const twoDigits = (x: number) => (x < 20 ? ONES[x] : `${TENS[Math.floor(x / 10)]} ${ONES[x % 10]}`.trim());

function wholeWords(n: number): string {
  const crore = Math.floor(n / 1e7);
  const parts: Array<[string, string]> = [
    [crore > 99 ? wholeWords(crore) : twoDigits(crore), "Crore"],
    [twoDigits(Math.floor(n / 1e5) % 100), "Lakh"],
    [twoDigits(Math.floor(n / 1e3) % 100), "Thousand"],
    [twoDigits(Math.floor(n / 100) % 10), "Hundred"],
    [twoDigits(n % 100), ""],
  ];
  return parts.filter(([w]) => w).map(([w, unit]) => `${w} ${unit}`.trim()).join(" ");
}

/** 15500.5 → "Rupees Fifteen Thousand Five Hundred and Fifty Paise Only". */
export function amountInWords(amount: number): string {
  const total = Math.round(Math.max(0, amount) * 100);
  const rupees = Math.floor(total / 100);
  const p = total % 100;
  return `Rupees ${wholeWords(rupees) || "Zero"}${p ? ` and ${twoDigits(p)} Paise` : ""} Only`;
}

// ─── Security pattern (drawn from the bill's own code) ──────────────────────

/** Same code → same pattern, on the server and in every browser. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (const c of seed) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Closed ring of interlaced petals, as SVG paths. */
export function ringPaths(c: number, radius: number, amp: number, petals: number, lines: number, steps = 16): string[] {
  const n = petals * steps;
  return Array.from({ length: lines }, (_, k) => {
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const th = (i / n) * Math.PI * 2;
      const r = radius + amp * Math.sin(petals * th + (k * Math.PI * 2) / lines);
      return `${(c + r * Math.cos(th)).toFixed(2)} ${(c + r * Math.sin(th)).toFixed(2)}`;
    });
    return `M${pts.join("L")}`;
  });
}

export type ArtColour = "navy" | "gold";
export interface ArtPath {
  d: string;
  colour: ArtColour;
}

/** Round seal, 100 × 100 units, line width 0.6. */
export function sealArt(code: string): ArtPath[] {
  const r = seededRandom(`${code}seal`);
  const pick = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  return [
    ...ringPaths(50, 40, 8, pick(12, 24), 4).map((d) => ({ d, colour: "navy" as const })),
    ...ringPaths(50, 26, 9, pick(6, 13), 6).map((d) => ({ d, colour: "gold" as const })),
    ...ringPaths(50, 11, 7, pick(3, 8), 5).map((d) => ({ d, colour: "navy" as const })),
  ];
}

/** Large rings behind the side panel of the digital copy, 100 × 100 units. */
export function panelArt(code: string): string[] {
  const r = seededRandom(`${code}side`);
  const pick = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  return [...ringPaths(50, 38, 9, pick(14, 22), 5, 24), ...ringPaths(50, 22, 8, pick(8, 13), 5, 24)];
}

/** Tiny line along the edges: unreadable on a photocopy. */
export function microText(r: FeeReceipt): string {
  return `${r.school.name} ${r.billNo} REG ${r.regNo} PAID RS ${inr(r.paid)} ${r.date} ${showReceiptCode(r.code)} / `;
}

/** Row height (mm) and text size (pt) for the number of fee lines. */
export function rowSize(n: number): { rowMm: number; fontPt: number } {
  return {
    rowMm: n <= 3 ? 5.4 : n === 4 ? 4.6 : n === 5 ? 3.9 : n === 6 ? 3.5 : 3.15,
    fontPt: n <= 4 ? 8.6 : n === 5 ? 8.2 : 7.8,
  };
}

// ─── Verify page ────────────────────────────────────────────────────────────

/** One edit or delete of the bill, from the audit log. */
export interface ReceiptChange {
  action: "edit" | "delete";
  when: string;
  by: string;
  reason: string;
  /** What the bill (and any receipt printed before this change) said. */
  oldBillNo: string;
  oldDate: string;
  oldPaid: number;
  oldMode: string;
}

export type VerifyResult =
  | { status: "unknown" }
  | { status: "deleted"; receipt: FeeReceipt | null; changes: ReceiptChange[] }
  | { status: "valid"; receipt: FeeReceipt; changes: ReceiptChange[] };
