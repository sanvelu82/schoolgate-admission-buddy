import { describe, it, expect } from "vitest";
import {
  specialFeeWarning, usualAcademicFee,
  isValidYearLabel, yearLabelForDate, nextYearLabel, previousYearLabel, feeYearKey, yearLabelOf, currentYearKey,
  billsOfCurrentYear, billsOfEarlierYears, yearPending, nextClassOf, cleanFeeParts, planPromotion, planStopFeeChange,
  oldBalanceAfterClosedBillChange, type PromotionOptions, type PromotionStudent,
} from "../../functions/src/academicYearLogic";
import { studentFeeSplit as webSplit, sumPaid } from "@/lib/feeBillLogic";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";

// Made-up records (no real data).
const student: PromotionStudent = {
  id: "S1",
  registrationNumber: "2633001",
  admissionNumber: "501",
  studentFullName: "Test Child",
  classApplyingFor: "UKG",
  section: "A",
  transportRequired: "Yes",
  stopId: "STOP1",
  academicFee: 20000,
  additionalFees: [{ name: "Books", amount: 1500 }],
  vanFee: 6000,
  scholarshipAmount: 1000,
  rteAmount: 0,
  totalFee: 27500,
  finalFee: 26500,
  oldBalance: 2000,
};

const bills = [
  { regNo: "2633001", academicPaid: 10000, busPaid: 3000 }, // legacy year (no academicYear)
  { regNo: "501", academicPaid: 2500, busPaid: 0 }, // saved under admission number
  { regNo: "9999999", academicPaid: 99999, busPaid: 0 }, // another student
];

const options = (o: Partial<PromotionOptions> = {}): PromotionOptions => ({
  action: "promote",
  toClass: "I",
  toSection: "A",
  fromLabel: "2026-27",
  toYear: "2027-28",
  rate: { academicFee: 22000, additionalFees: [{ name: "Books", amount: 1800 }, { name: "Exam", amount: 500 }] },
  stopFee: 6500,
  keepScholarship: true,
  keepRte: true,
  batchId: "B1",
  nowIso: "2027-05-30T10:00:00.000Z",
  ...o,
});

describe("year labels", () => {
  it("validates labels", () => {
    expect(isValidYearLabel("2026-27")).toBe(true);
    expect(isValidYearLabel("2099-00")).toBe(true);
    expect(isValidYearLabel("2026-28")).toBe(false);
    expect(isValidYearLabel("2026")).toBe(false);
    expect(isValidYearLabel("")).toBe(false);
    expect(isValidYearLabel(undefined)).toBe(false);
  });

  it("works out the year of a date (June to May)", () => {
    expect(yearLabelForDate(new Date(2026, 11, 6))).toBe("2026-27");
    expect(yearLabelForDate(new Date(2027, 4, 31))).toBe("2026-27");
    expect(yearLabelForDate(new Date(2027, 5, 1))).toBe("2027-28");
    expect(nextYearLabel("2026-27")).toBe("2027-28");
    expect(nextYearLabel("2099-00")).toBe("2100-01");
    expect(previousYearLabel("2027-28")).toBe("2026-27");
  });

  it("labels the legacy year from the settings", () => {
    expect(feeYearKey({})).toBe("");
    expect(feeYearKey({ academicYear: " 2027-28 " })).toBe("2027-28");
    expect(yearLabelOf("", { legacyLabel: "2026-27" })).toBe("2026-27");
    expect(yearLabelOf("2027-28", { legacyLabel: "2026-27" })).toBe("2027-28");
    expect(yearLabelOf("", null)).toBe("Current year");
    expect(yearLabelOf("", { current: "2027-28" })).toBe("2026-27");
    expect(currentYearKey(null)).toBe("");
    expect(currentYearKey({ current: "bad" })).toBe("");
    expect(currentYearKey({ current: "2027-28" })).toBe("2027-28");
  });
});

describe("bills of the current year", () => {
  it("before any promotion every old bill counts, exactly like before", () => {
    const own = billsOfCurrentYear(student, bills);
    expect(own).toHaveLength(2);
    // Same figures as the existing website helpers.
    const p = yearPending(student, bills);
    const split = webSplit(student);
    const paid = sumPaid(own);
    expect(p.academicDue).toBe(split.academicFee);
    expect(p.busDue).toBe(split.busFee);
    expect(p.academicPaid).toBe(paid.academic);
    expect(p).toMatchObject({ academicDue: 22500, busDue: 6000, academicPaid: 12500, busPaid: 3000, academicPending: 10000, busPending: 3000, totalPending: 13000, overpaid: 0 });
  });

  it("after promotion last year's bills don't count against the new fee", () => {
    const promoted = { ...student, academicYear: "2027-28" };
    const all = [...bills, { regNo: "2633001", academicYear: "2027-28", academicPaid: 4000, busPaid: 0 }];
    expect(billsOfCurrentYear(promoted, all)).toHaveLength(1);
    expect(billsOfEarlierYears(promoted, all)).toHaveLength(2);
    expect(yearPending(promoted, all).academicPaid).toBe(4000);
  });

  it("reports paying more than the fee", () => {
    const p = yearPending(student, [{ regNo: "501", academicPaid: 30000, busPaid: 7000 }]);
    expect(p.totalPending).toBe(0);
    expect(p.overpaid).toBe(7500 + 1000);
  });
});

describe("classes", () => {
  it("knows the next class and the final class", () => {
    expect(nextClassOf("LKG", CLASS_OPTIONS)).toEqual({ kind: "promote", toClass: "UKG" });
    expect(nextClassOf("IV", CLASS_OPTIONS)).toEqual({ kind: "promote", toClass: "V" });
    expect(nextClassOf("V", CLASS_OPTIONS)).toEqual({ kind: "final" });
    expect(nextClassOf("VIII", CLASS_OPTIONS)).toEqual({ kind: "unknown" });
  });

  it("cleans fee parts", () => {
    expect(cleanFeeParts([{ name: " Books ", amount: 100 }, { name: "", amount: 0 }])).toEqual([{ name: "Books", amount: 100 }]);
    expect(() => cleanFeeParts([{ name: "", amount: 5 }])).toThrow(/name/);
    expect(() => cleanFeeParts([{ name: "Exam", amount: -5 }])).toThrow(/valid amount/);
    expect(() => cleanFeeParts([{ name: "Exam", amount: 5 }, { name: "exam", amount: 6 }])).toThrow(/twice/);
  });
});

describe("planPromotion", () => {
  it("carries the pending fee into old balance and applies the new year's rates", () => {
    const plan = planPromotion(student, bills, options());
    expect(plan.error).toBeNull();
    expect(plan.newFee).toEqual({
      academicFee: 22000,
      additionalFees: [{ name: "Books", amount: 1800 }, { name: "Exam", amount: 500 }],
      vanFee: 6500,
      scholarshipAmount: 1000,
      rteAmount: 0,
      totalFee: 30800,
      finalFee: 29800,
      oldBalance: 13000,
    });
    expect(plan.update).toMatchObject({
      classApplyingFor: "I",
      section: "A",
      academicYear: "2027-28",
      oldBalance: 13000,
      oldBalanceNote: "Pending from 2026-27 (school ₹10,000 + bus ₹3,000)",
      lastPromotionBatchId: "B1",
    });
    const history = plan.update.yearHistory as { label: string; pendingCarried: number; academicPaid: number; openingBalance: number; className: string }[];
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ yearKey: "", label: "2026-27", className: "UKG", section: "A", openingBalance: 2000, academicPaid: 12500, busPaid: 3000, pendingCarried: 13000, finalFee: 26500 });
    // Undo snapshot holds the old value of every written field.
    expect(Object.keys(plan.before).sort()).toEqual(Object.keys(plan.update).sort());
    expect(plan.before).toMatchObject({ classApplyingFor: "UKG", academicYear: null, oldBalance: 2000, yearHistory: null });
  });

  it("the new year's balance equals new fee + last year's pending, with no bills counted twice", () => {
    const plan = planPromotion(student, bills, options());
    const promoted = { ...student, ...plan.update };
    const p = yearPending(promoted, bills); // old bills are all legacy year
    expect(p.academicPaid + p.busPaid).toBe(0);
    expect(p.totalPending).toBe(29800 + 13000);
  });

  it("fully paid student starts the year with no old balance", () => {
    const paid = [{ regNo: "501", academicPaid: 22500, busPaid: 6000 }];
    const plan = planPromotion(student, paid, options());
    expect(plan.update.oldBalance).toBe(0);
    expect(plan.update.oldBalanceNote).toBe("");
  });

  it("repeat keeps the class and uses its rate", () => {
    const plan = planPromotion(student, bills, options({ action: "repeat", toClass: "I", toSection: "B" }));
    expect(plan.update).toMatchObject({ classApplyingFor: "UKG", section: "B", academicYear: "2027-28" });
  });

  it("refuses a student already in the new year and a class without a rate", () => {
    expect(planPromotion({ ...student, academicYear: "2027-28" }, bills, options()).error).toMatch(/Already in 2027-28/);
    expect(planPromotion(student, bills, options({ rate: null })).error).toMatch(/No fee set for class I/);
    expect(planPromotion(student, bills, options({ toYear: "2027" })).error).toMatch(/not valid/);
  });

  it("students without transport get no bus fee; unknown stop keeps the old fee", () => {
    const noBus = planPromotion({ ...student, transportRequired: "No", vanFee: 0, stopId: "" }, bills, options());
    expect(noBus.newFee?.vanFee).toBe(0);
    const lost = planPromotion(student, bills, options({ stopFee: null }));
    expect(lost.newFee?.vanFee).toBe(6000);
    expect(lost.warnings.join(" ")).toMatch(/stop not found/i);
  });

  it("concessions can be dropped, and are reduced when larger than the new fee", () => {
    const dropped = planPromotion(student, bills, options({ keepScholarship: false }));
    expect(dropped.newFee).toMatchObject({ scholarshipAmount: 0, finalFee: 30800 });
    const rte = planPromotion({ ...student, rteAmount: 50000, scholarshipAmount: 0 }, bills, options());
    expect(rte.newFee).toMatchObject({ rteAmount: 30800, finalFee: 0 });
    expect(rte.warnings.join(" ")).toMatch(/RTE amount reduced/);
  });

  it("leaving keeps the fee as it is and warns about pending fee", () => {
    const plan = planPromotion({ ...student, classApplyingFor: "V" }, bills, options({ action: "leave", rate: null }));
    expect(plan.error).toBeNull();
    expect(plan.newFee).toBeNull();
    expect(plan.update).toEqual({ lastPromotionBatchId: "B1" });
    expect(plan.warnings.join(" ")).toMatch(/₹13,000 fee still pending/);
  });

  it("a second promotion appends to the year history", () => {
    const first = planPromotion(student, bills, options());
    const year2 = { ...student, ...first.update } as PromotionStudent;
    const second = planPromotion(year2, bills, options({ toClass: "II", fromLabel: "2027-28", toYear: "2028-29", batchId: "B2" }));
    expect(second.error).toBeNull();
    expect((second.update.yearHistory as unknown[]).length).toBe(2);
    // Nothing paid in 2027-28 → whole 2027-28 due (fee + carried balance) moves on.
    expect(second.update.oldBalance).toBe(29800 + 13000);
  });
});

describe("bus fee of a stop changed", () => {
  const current = { ...student, academicYear: "2027-28" };
  it("updates bus fee and totals for students in the current year", () => {
    const plan = planStopFeeChange(current, 6000, 7000, "2027-28");
    expect(plan).toEqual({ ok: true, studentId: "S1", skip: null, custom: false, oldVanFee: 6000, update: { vanFee: 7000, totalFee: 28500, finalFee: 27500 } });
  });
  it("marks students who had their own bus fee", () => {
    const plan = planStopFeeChange({ ...current, vanFee: 4000 }, 6000, 7000, "2027-28");
    expect(plan.ok && plan.custom).toBe(true);
  });
  it("leaves students of an earlier year, without transport, or already at the fee", () => {
    expect(planStopFeeChange(student, 6000, 7000, "2027-28").skip).toMatch(/Not promoted/);
    expect(planStopFeeChange({ ...current, transportRequired: "No" }, 6000, 7000, "2027-28").skip).toMatch(/Transport/);
    expect(planStopFeeChange(current, 6000, 6000, "2027-28").skip).toMatch(/Already/);
    expect(planStopFeeChange({ ...current, scholarshipAmount: 30000 }, 6000, 0, "2027-28").skip).toMatch(/more than the fee/);
  });
  it("before the first promotion every student is in the legacy year", () => {
    expect(planStopFeeChange(student, 6000, 6500, "").skip).toBeNull();
  });
});

describe("bill of the closed year changed after promotion", () => {
  const promoted = { oldBalance: 13000, academicYear: "2027-28", yearHistory: [{ yearKey: "" }] };
  it("deleting a ₹2,500 bill adds ₹2,500 to the old balance", () => {
    expect(oldBalanceAfterClosedBillChange(promoted, "", 2500, 0)).toEqual({ ok: true, delta: 2500, oldBalance: 15500 });
  });
  it("raising a paid amount lowers the old balance, never below zero", () => {
    expect(oldBalanceAfterClosedBillChange(promoted, "", 1000, 3000)).toEqual({ ok: true, delta: -2000, oldBalance: 11000 });
    expect(oldBalanceAfterClosedBillChange(promoted, "", 0, 20000)).toMatchObject({ ok: true, oldBalance: 0 });
  });
  it("refuses bills older than the last closed year", () => {
    const r = oldBalanceAfterClosedBillChange(promoted, "2025-26", 100, 0);
    expect(r.ok).toBe(false);
  });
});

describe("special fee warning", () => {
  const fees = (...n: number[]) => n.map((academicFee) => ({ academicFee }));

  it("finds the fee most of the section pays", () => {
    expect(usualAcademicFee(fees(24000, 24000, 0, 24000, 20000))).toBe(24000);
    expect(usualAcademicFee(fees(24000, 24000))).toBeNull(); // too few to tell
    expect(usualAcademicFee(fees(1, 2, 3, 4))).toBeNull(); // no majority
  });

  it("warns only for a student whose own fee differs from the usual one", () => {
    expect(specialFeeWarning({ academicFee: 24000 }, 24000, 25000)).toBeNull();
    expect(specialFeeWarning({ academicFee: 0 }, null, 25000)).toBeNull();
    const w = specialFeeWarning({ academicFee: 0 }, 24000, 25000);
    expect(w).toContain("₹0");
    expect(w).toContain("₹25,000");
  });
});
