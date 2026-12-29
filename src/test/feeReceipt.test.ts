import { describe, expect, it } from "vitest";
import {
  MAX_RECEIPT_ROWS, RECEIPT_CODE_ALPHABET, amountInWords, buildReceipt, cleanReceiptCode, inr, isVerifyPath, istDateTime,
  makeReceiptCode, receiptDateTime, receiptItems, receiptSchool, receiptSiteUrl, sealArt, showBillNo, showReceiptCode, verifyUrl,
  type ReceiptBill,
} from "../../functions/src/feeReceiptLogic";
import {
  getStoredReceiptLayout,
  receiptHtml,
  setStoredReceiptLayout,
} from "@/lib/feeReceiptPrint";
import { LEGACY_SVV_PROFILE } from "../../functions/src/schoolProfileLogic";

const CREATED = Date.UTC(2026, 11, 19, 5, 12, 17); // 10:42:17 AM in India
const bill: ReceiptBill = {
  billNumber: "10234", billDate: "2026-12-19", regNo: "1000001", studentName: "Sample Student One", className: "VII", section: "B",
  academicDue: 18000, academicPaid: 12500, busDue: 6500, busPaid: 3000, totalDue: 24500, totalPaid: 15500, balanceAmount: 9000,
  paymentMode: "cash", receivedBy: "Office Staff 1",
};
const make = (b: ReceiptBill, createdAtMs = CREATED, yearSettings: { current?: string; legacyLabel?: string } | null = null) =>
  buildReceipt({ billId: "bill1", bill: b, createdAtMs, code: "K7Q2M9XD", qr: { size: 33, path: "M0 0h1v1h-1z" }, school: receiptSchool(LEGACY_SVV_PROFILE), yearSettings });

describe("receipt codes and links", () => {
  it("makes codes staff can read back from paper", () => {
    let n = 0;
    const code = makeReceiptCode((max) => (n += 7) % max);
    expect(code).toHaveLength(8);
    expect([...code].every((c) => RECEIPT_CODE_ALPHABET.includes(c))).toBe(true);
    expect(RECEIPT_CODE_ALPHABET).not.toMatch(/[01ILO]/);
    expect(cleanReceiptCode(showReceiptCode(code))).toBe(code);
  });

  it("accepts a typed code and refuses anything else", () => {
    expect(cleanReceiptCode(" k7q2-m9xd ")).toBe("K7Q2M9XD");
    for (const bad of ["", "K7Q2M9X", "K7Q2M9XD2", "K7Q2M9X0", "../../x", null, 12345678, {}, "A".repeat(5000)]) expect(cleanReceiptCode(bad)).toBeNull();
  });

  it("login can only continue to a receipt page of this website", () => {
    expect(isVerifyPath("/v/K7Q2M9XD")).toBe(true);
    for (const bad of ["//evil.example/v/K7Q2M9XD", "https://evil.example", "/v/../students", "/v/a/b", "/\\evil.example", "javascript:alert(1)", "/v/", null]) {
      expect(isVerifyPath(bad)).toBe(false);
    }
  });

  it("uses the school's address, or its own Firebase address when none is set", () => {
    expect(verifyUrl(receiptSiteUrl("https://admin.svvhitech.in/", "p"), "K7Q2M9XD")).toBe("https://admin.svvhitech.in/v/K7Q2M9XD");
    for (const bad of ["", undefined, "http://admin.school.in", "admin.school.in", "https://a.in/path", "javascript:x"]) {
      expect(receiptSiteUrl(bad, "green-school")).toBe("https://green-school.web.app");
    }
  });
});

describe("what a receipt shows", () => {
  it("shows the bill with Indian date and time", () => {
    const r = make(bill);
    expect(r).toMatchObject({
      billNo: "BL-10234", studentName: "Sample Student One", regNo: "1000001", classSection: "VII - B", year: "2026-27",
      mode: "Cash", receivedBy: "Office Staff 1", due: 24500, paid: 15500, balance: 9000,
    });
    expect(receiptDateTime(r)).toBe("19 Dec 2026, 10:42:17 AM");
    expect(r.school).toMatchObject({ name: "SRI VINAYAGA VIDYALAYA", tag: "SVV HI-TECH SCHOOL" });
  });

  it("late evening in UTC is already the next day in India", () => {
    expect(istDateTime(Date.UTC(2026, 11, 31, 18, 30, 0))).toEqual({ key: "2027-01-01", date: "01 Jan 2027", time: "12:00:00 AM" });
    expect(istDateTime(Date.UTC(2026, 11, 31, 6, 30, 5)).time).toBe("12:00:05 PM");
  });

  it("a bill entered later than its date shows the saved time, and keeps the real entry day for the office", () => {
    const r = make({ ...bill, billDate: "2026-12-01" });
    expect(receiptDateTime(r)).toBe("01 Dec 2026, 10:42:17 AM");
    expect(r.enteredOn).toBe("19 Dec 2026, 10:42:17 AM");
    expect(make(bill)).not.toHaveProperty("enteredOn");
  });

  it("year: the bill's own, then the school's label for old bills, then the date", () => {
    expect(make({ ...bill, academicYear: "2027-28" }).year).toBe("2027-28");
    expect(make(bill, CREATED, { current: "2027-28" }).year).toBe("2026-27");
    expect(make(bill, CREATED, { legacyLabel: "2025-26" }).year).toBe("2025-26");
    expect(make({ ...bill, billDate: "2027-05-31" }).year).toBe("2026-27");
    expect(make({ ...bill, billDate: "2027-06-01" }).year).toBe("2027-28");
  });

  it("works for old bills with missing details", () => {
    const r = make({ billNumber: 7, regNo: "12", studentName: "Sample", academicPaid: 500, totalPaid: 500 });
    expect(r).toMatchObject({ billNo: "BL-0007", receivedBy: "School office", classSection: "N/A", due: null, balance: null, paid: 500 });
    expect(r.items).toEqual([{ name: "Academic Fee", due: null, paid: 500 }]);
    expect(receiptHtml(r, "", "https://x.example")).not.toMatch(/NaN|undefined|null/);
    expect(make({}, 0)).toMatchObject({ billNo: "N/A", date: "N/A", time: "", items: [] });
  });

  it("leaves out a fee with nothing due and nothing paid", () => {
    expect(receiptItems({ ...bill, busDue: 0, busPaid: 0 }).map((x) => x.name)).toEqual(["Academic Fee"]);
  });

  it("shows any list of fee types a bill stores, and adds up what does not fit", () => {
    const items = Array.from({ length: 9 }, (_, i) => ({ name: `Fee ${i + 1}`, due: 100, paid: 10 * (i + 1) }));
    const r = make({ ...bill, items, totalPaid: 450 });
    expect(r.items).toHaveLength(MAX_RECEIPT_ROWS);
    expect(r.items[6]).toEqual({ name: "Other fees (3 items)", due: 300, paid: 240 });
    expect(r.due).toBe(900);
    expect(r.balance).toBe(450);
    expect(receiptItems({ ...bill, items: [null, "x", { paid: 5 }] }).map((x) => x.name)).toEqual(["Academic Fee", "Bus Fee"]);
  });

  it("bill numbers look the same as in the lists", () => {
    expect([412, "0412", "BL-412", " bl412 ", "", null].map(showBillNo)).toEqual(["BL-0412", "BL-0412", "BL-0412", "BL-0412", "N/A", "N/A"]);
  });
});

describe("numbers", () => {
  it("groups the Indian way", () => {
    expect([0, 5, 999, 1000, 100000, 1234567.5, 123456789].map((n) => inr(n))).toEqual(
      ["0.00", "5.00", "999.00", "1,000.00", "1,00,000.00", "12,34,567.50", "12,34,56,789.00"]);
    expect(inr(-1500)).toBe("-1,500.00");
    expect(inr(15500, 0)).toBe("15,500");
  });

  it("writes amounts in words", () => {
    expect(amountInWords(15500)).toBe("Rupees Fifteen Thousand Five Hundred Only");
    expect(amountInWords(100000)).toBe("Rupees One Lakh Only");
    expect(amountInWords(1234567.5)).toBe("Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Fifty Paise Only");
    expect(amountInWords(0)).toBe("Rupees Zero Only");
    expect(amountInWords(0.29)).toBe("Rupees Zero and Twenty Nine Paise Only");
    expect(amountInWords(1230000000)).toBe("Rupees One Hundred Twenty Three Crore Only");
  });
});

describe("office print", () => {
  it("prints what a bill says as text, never as page code", () => {
    const html = receiptHtml(make({ ...bill, studentName: '<img src=x onerror="alert(1)">', notes: "</small><script>alert(2)</script>" }), "", "https://x.example");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).toContain("Original");
  });

  it("is the same every time, and only black, grey and white", () => {
    const html = receiptHtml(make(bill), "data:image/png;base64,AA", "https://x.example");
    expect(receiptHtml(make(bill), "data:image/png;base64,AA", "https://x.example")).toBe(html);
    expect(html).not.toMatch(/duplicate|office copy/i);
    for (const [c] of html.replace(/&#\d+;/g, "").matchAll(/#[0-9a-f]{3,6}\b/gi)) expect(["#000", "#fff", "#8a8a8a"]).toContain(c.toLowerCase());
  });

  it("supports centered 90-degree rotated 1/3 cut-strip layout without breaking colors", () => {
    const stripHtml = receiptHtml(make(bill), "data:image/png;base64,AA", "https://x.example", "strip");
    expect(stripHtml).toContain('<body class="strip">');
    expect(stripHtml).toContain("left:55.5mm; top:0; transform-origin:top left; transform:translateX(99mm) rotate(90deg);");
    for (const [c] of stripHtml.replace(/&#\d+;/g, "").matchAll(/#[0-9a-f]{3,6}\b/gi)) expect(["#000", "#fff", "#8a8a8a"]).toContain(c.toLowerCase());

    localStorage.clear();
    expect(getStoredReceiptLayout()).toBe("a4");
    setStoredReceiptLayout("strip");
    expect(getStoredReceiptLayout()).toBe("strip");
    setStoredReceiptLayout("a4");
    expect(getStoredReceiptLayout()).toBe("a4");
  });

  it("has no round seal pattern (the school removed it from the office print)", () => {
    expect(receiptHtml(make(bill), "", "https://x.example")).not.toContain(sealArt("K7Q2M9XD")[0].d);
  });

  it("app receipt: a different seal for each code", () => {
    expect(sealArt("K7Q2M9XD")).toEqual(sealArt("K7Q2M9XD"));
    expect(sealArt("K7Q2M9XD")).not.toEqual(sealArt("K7Q2M9XE"));
  });
});
