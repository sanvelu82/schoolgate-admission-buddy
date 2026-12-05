import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/firebase", () => ({ db: {} }));

const { computeFeeTotals, prepareFeeUpdate, readFeeDetails, storedTotalsDiffer } = await import("@/lib/studentFeeEdit");

// Made-up student record (no real data).
const stored = {
  academicFee: 20000, vanFee: 5000, additionalFees: [{ name: "Books", amount: 1500 }, { name: "", amount: 0 }],
  scholarshipAmount: 1000, rteAmount: 0, totalFee: 26500, finalFee: 25500,
};

describe("student fee edit", () => {
  it("reads stored details and works out totals like the admission form", () => {
    const d = readFeeDetails(stored);
    expect(d).toMatchObject({ academicFee: 20000, vanFee: 5000, oldBalance: 0, oldBalanceNote: "" });
    expect(computeFeeTotals(d)).toEqual({ totalFee: 26500, finalFee: 25500 });
    expect(storedTotalsDiffer(stored)).toBe(false);
    expect(storedTotalsDiffer({ ...stored, finalFee: 30000 })).toBe(true);
  });

  it("entering only an old balance writes only the old balance fields", () => {
    const before = readFeeDetails(stored);
    const res = prepareFeeUpdate(before, { ...before, oldBalance: 4200, oldBalanceNote: " 2025-26 dues " });
    expect(res).toEqual({ update: { oldBalance: 4200, oldBalanceNote: "2025-26 dues" }, changedFields: ["oldBalance"] });
  });

  it("changing a fee part recalculates totalFee and finalFee and drops blank rows", () => {
    const before = readFeeDetails(stored);
    const res = prepareFeeUpdate(before, { ...before, academicFee: 22000 });
    expect(res).toMatchObject({
      update: { academicFee: 22000, totalFee: 28500, finalFee: 27500, additionalFees: [{ name: "Books", amount: 1500 }] },
      changedFields: ["fee"],
    });
  });

  it("rejects bad input and no-change saves", () => {
    const before = readFeeDetails(stored);
    expect(prepareFeeUpdate(before, before)).toEqual({ error: "Nothing has changed." });
    expect(prepareFeeUpdate(before, { ...before, oldBalance: -1 })).toEqual({ error: "Old balance can't be negative." });
    expect(prepareFeeUpdate(before, { ...before, oldBalance: NaN })).toEqual({ error: "Old balance must be a number." });
    expect(prepareFeeUpdate(before, { ...before, scholarshipAmount: 30000 })).toEqual({ error: "Scholarship and RTE amount can't be more than the total fee." });
    expect(prepareFeeUpdate(before, { ...before, additionalFees: [{ name: " ", amount: 100 }] })).toEqual({ error: "Give each additional fee a name." });
  });
});
