import { describe, it, expect } from "vitest";
import {
  ALL, buildPendingFeeCsv, buildPendingFeeRows, csvCell, groupByClassSection, pendingFeeFileName, sumRows,
  type ReportBill, type ReportStudent,
} from "@/lib/pendingFeeReport";

// Made-up students and bills (no real data).
const students: ReportStudent[] = [
  { registrationNumber: "R1", admissionNumber: "A1", studentFullName: "Zara Test", classApplyingFor: "I", section: "A", finalFee: 12000, vanFee: 2000 },
  { registrationNumber: "R2", admissionNumber: "A2", studentFullName: "Arun Test", classApplyingFor: "I", section: "A", totalFee: 8000 },
  { registrationNumber: "R3", studentFullName: "Mani, \"Jr\" Test", classApplyingFor: "I", section: "B", finalFee: 9000, vanFee: 1000 },
  { registrationNumber: "R4", studentFullName: "Kavi Test", classApplyingFor: "LKG", section: "A", finalFee: 5000 },
  { registrationNumber: "R5", studentFullName: "=Formula Test", classApplyingFor: "V", section: "A", finalFee: 3000 },
];

const bills: ReportBill[] = [
  // R1: two bills, one saved under the admission number; listed newest first on purpose.
  { regNo: "R1", billNumber: "10016", billDate: "2026-11-02", academicPaid: 3000, busPaid: 500, paymentMode: "upi" },
  { regNo: "A1", billNumber: "512", billDate: "2026-06-10", academicPaid: 2000, busPaid: 0, paymentMode: "cash" },
  // R2 paid in full.
  { regNo: "R2", billNumber: "10015", billDate: "2026-07-01", academicPaid: 8000, busPaid: 0, paymentMode: "bank-transfer" },
  // R4 overpaid academic: balance stays 0, like Collect Fee.
  { regNo: "R4", billNumber: "10017", billDate: "2026-08-01", academicPaid: 6000, busPaid: 0, paymentMode: "cash" },
  // Bill of a student not in the list is ignored.
  { regNo: "GONE", billNumber: "1", billDate: "2026-01-01", academicPaid: 999, busPaid: 0 },
];

const all = { className: ALL, section: ALL };

describe("pending fee rows (same sums as Collect Fee)", () => {
  it("splits the fee, adds every bill of the student and works out the balance", () => {
    const rows = buildPendingFeeRows(students, bills, all);
    const r1 = rows.find((r) => r.regNo === "R1")!;
    expect(r1).toMatchObject({
      academicFee: 10000, busFee: 2000, totalFee: 12000,
      academicPaid: 5000, busPaid: 500, totalPaid: 5500,
      academicBalance: 5000, busBalance: 1500, totalBalance: 6500,
    });
    expect(r1.bills.map((b) => b.billNumber)).toEqual(["512", "10016"]); // oldest first
    expect(rows.find((r) => r.regNo === "R2")!.totalBalance).toBe(0);
    expect(rows.find((r) => r.regNo === "R4")!).toMatchObject({ academicPaid: 6000, academicBalance: 0, totalBalance: 0 });
  });

  it("sorts by school class order, then section, then name", () => {
    const rows = buildPendingFeeRows(students, bills, all);
    expect(rows.map((r) => `${r.className}-${r.section}-${r.regNo}`)).toEqual(["LKG-A-R4", "I-A-R2", "I-A-R1", "I-B-R3", "V-A-R5"]);
  });

  it("filters by class and section, and can leave out students with nothing pending", () => {
    expect(buildPendingFeeRows(students, bills, { className: "I", section: ALL }).map((r) => r.regNo)).toEqual(["R2", "R1", "R3"]);
    expect(buildPendingFeeRows(students, bills, { className: "I", section: "B" }).map((r) => r.regNo)).toEqual(["R3"]);
    expect(buildPendingFeeRows(students, bills, { ...all, onlyPending: true }).map((r) => r.regNo)).toEqual(["R1", "R3", "R5"]);
  });
});

describe("old balance", () => {
  it("is added to the academic due and the totals, and shown in its own column", () => {
    const withOld: ReportStudent[] = [{ registrationNumber: "R9", studentFullName: "Old Dues Test", classApplyingFor: "II", section: "A", finalFee: 10000, vanFee: 2000, oldBalance: 1500 }];
    const oldBills: ReportBill[] = [{ regNo: "R9", billNumber: "10020", billDate: "2026-07-01", academicPaid: 9000, busPaid: 0 }];
    const [row] = buildPendingFeeRows(withOld, oldBills, all);
    expect(row).toMatchObject({
      academicFee: 8000, oldBalance: 1500, busFee: 2000, totalFee: 11500,
      academicPaid: 9000, academicBalance: 500, busBalance: 2000, totalBalance: 2500,
    });
    const [, line] = parse(buildPendingFeeCsv([row], { columns: "split", includeTotals: false, includeBills: false }));
    expect(line.slice(4)).toEqual(["8000", "1500", "2000", "11500", "9000", "0", "9000", "500", "2000", "2500"]);
  });
});

describe("totals", () => {
  it("subtotals each class and section and the grand total adds up", () => {
    const rows = buildPendingFeeRows(students, bills, all);
    const groups = groupByClassSection(rows);
    expect(groups.map((g) => `${g.className}-${g.section}`)).toEqual(["LKG-A", "I-A", "I-B", "V-A"]);
    const ia = groups[1].totals;
    expect(ia).toMatchObject({
      students: 2, academicFee: 18000, busFee: 2000, totalFee: 20000,
      academicPaid: 13000, busPaid: 500, totalPaid: 13500,
      academicBalance: 5000, busBalance: 1500, totalBalance: 6500,
    });
    const grand = sumRows(rows);
    expect(grand.totalFee).toBe(12000 + 8000 + 9000 + 5000 + 3000);
    expect(grand.totalBalance).toBe(6500 + 0 + 9000 + 0 + 3000);
    expect(grand.totalBalance).toBe(groups.reduce((a, g) => a + g.totals.totalBalance, 0));
    expect(grand.academicBalance + grand.busBalance).toBe(grand.totalBalance);
  });
});

const parse = (csv: string) =>
  csv.replace(/^﻿/, "").trimEnd().split("\r\n").map((line) =>
    [...line.matchAll(/"((?:[^"]|"")*)"/g)].map((m) => m[1].replace(/""/g, '"')),
  );

describe("CSV", () => {
  it("starts with a BOM, quotes every cell and keeps names with commas and quotes intact", () => {
    const csv = buildPendingFeeCsv(buildPendingFeeRows(students, bills, { className: "I", section: "B" }), { columns: "split", includeTotals: false, includeBills: false });
    expect(csv.startsWith("﻿\"Class\"")).toBe(true);
    const [header, row] = parse(csv);
    expect(header).toEqual([
      "Class", "Section", "Reg No", "Student Name", "Academic Fee", "Old Balance", "Bus Fee", "Total Fee",
      "Academic Paid", "Bus Paid", "Total Paid", "Academic Balance (incl. old balance)", "Bus Balance", "Total Balance",
    ]);
    expect(row).toEqual(["I", "B", "R3", 'Mani, "Jr" Test', "8000", "0", "1000", "9000", "0", "0", "0", "8000", "1000", "9000"]);
  });

  it("text that Excel would treat as a formula is made plain text", () => {
    expect(csvCell("=Formula Test")).toBe('"\'=Formula Test"');
    expect(csvCell(-5)).toBe('"-5"');
  });

  it("total-only columns, with subtotal rows and a grand total", () => {
    const rows = buildPendingFeeRows(students, bills, { className: "I", section: ALL });
    const lines = parse(buildPendingFeeCsv(rows, { columns: "total", includeTotals: true, includeBills: false }));
    expect(lines[0]).toEqual(["Class", "Section", "Reg No", "Student Name", "Total Fee", "Total Paid", "Total Balance"]);
    expect(lines.slice(1).map((l) => l[3])).toEqual([
      "Arun Test", "Zara Test", "Subtotal I - A (2 students)", "Mani, \"Jr\" Test", "Subtotal I - B (1 students)", "Grand Total (3 students)",
    ]);
    expect(lines[3].slice(4)).toEqual(["20000", "13500", "6500"]);
    expect(lines[6].slice(4)).toEqual(["29000", "13500", "15500"]);
  });

  it("bill-wise: every bill on the student's row, oldest first, as many columns as the most bills", () => {
    const rows = buildPendingFeeRows(students, bills, { className: "I", section: "A" });
    const lines = parse(buildPendingFeeCsv(rows, { columns: "total", includeTotals: false, includeBills: true }));
    expect(lines[0].slice(7)).toEqual([
      "Bills",
      "Bill 1 No", "Bill 1 Date", "Bill 1 Academic Paid", "Bill 1 Bus Paid", "Bill 1 Total", "Bill 1 Mode",
      "Bill 2 No", "Bill 2 Date", "Bill 2 Academic Paid", "Bill 2 Bus Paid", "Bill 2 Total", "Bill 2 Mode",
    ]);
    const zara = lines.find((l) => l[3] === "Zara Test")!;
    expect(zara.slice(7)).toEqual([
      "2",
      "BL-0512", "2026-06-10", "2000", "0", "2000", "Cash",
      "BL-10016", "2026-11-02", "3000", "500", "3500", "UPI",
    ]);
    const arun = lines.find((l) => l[3] === "Arun Test")!;
    expect(arun).toHaveLength(lines[0].length); // shorter rows are padded
    expect(arun.slice(7, 14)).toEqual(["1", "BL-10015", "2026-07-01", "8000", "0", "8000", "Bank Transfer"]);
  });

  it("file name names the class and section", () => {
    const d = new Date(2026, 11, 4);
    expect(pendingFeeFileName({ className: "I", section: "A" }, d)).toBe("Pending_Fees_Class-I_Section-A_04-12-2026.csv");
    expect(pendingFeeFileName({ className: ALL, section: ALL }, d)).toBe("Pending_Fees_All-Classes_All-Sections_04-12-2026.csv");
  });
});

describe("pending fee report across academic years", () => {
  it("counts only bills of the student's current academic year", () => {
    const promoted = [{ registrationNumber: "R1", studentFullName: "Promoted", classApplyingFor: "I", section: "A", finalFee: 20000, vanFee: 0, oldBalance: 3000, academicYear: "2027-28" }];
    const yearBills = [
      { regNo: "R1", academicPaid: 17000, busPaid: 0, billDate: "2027-01-10" }, // 2026-27 (legacy): already settled into the old balance
      { regNo: "R1", academicPaid: 5000, busPaid: 0, billDate: "2027-06-10", academicYear: "2027-28" },
    ];
    const [row] = buildPendingFeeRows(promoted, yearBills, { className: ALL, section: ALL });
    expect(row).toMatchObject({ academicFee: 20000, oldBalance: 3000, academicPaid: 5000, totalBalance: 18000 });
    expect(row.bills).toHaveLength(1);
  });
});
