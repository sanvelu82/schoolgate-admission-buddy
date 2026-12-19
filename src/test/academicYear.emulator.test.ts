// Runs the real academic-year transactions against the Firestore emulator.
// Skipped in the normal test run. Run it with:
//   node functions/node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --only firestore --project demo-svv \
//     "node node_modules/vitest/vitest.mjs run src/test/academicYear.emulator.test.ts"
// (project "demo-svv" never touches a real Firebase project; firestore.rules are applied.)
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { PromotionStudent, YearBill } from "../../functions/src/academicYearLogic";

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = "demo-svv";

vi.mock("@/lib/firebase", async () => {
  const { initializeApp } = await import("firebase/app");
  const { initializeFirestore, connectFirestoreEmulator } = await import("firebase/firestore");
  const app = initializeApp({ projectId: PROJECT, apiKey: "demo-key" }, "emulator-test");
  const db = initializeFirestore(app, { experimentalForceLongPolling: true });
  if (EMULATOR) {
    const [host, port] = EMULATOR.split(":");
    // Signed in as the school office: only the office may add bills (firestore.rules).
    connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: "office", role: "admin" } as never });
  }
  return { db, cloudFunctions: {} };
});
vi.mock("@/lib/authService", () => ({ authService: { getUser: () => ({ displayName: "Test Office", email: "office@example.test" }) } }));

const fs = await import("firebase/firestore");
const { db } = await import("@/lib/firebase");
const svc = await import("@/lib/academicYearService");
const { saveFeeBill, StudentYearChangedError } = await import("@/lib/feeService");

const { doc, getDoc, setDoc, getDocs, collection, query, where } = fs;

async function clearEmulator() {
  await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
}

const get = async (col: string, id: string) => {
  const s = await getDoc(doc(db, col, id));
  return s.exists() ? (s.data() as Record<string, unknown>) : null;
};

const student = (id: string, o: Record<string, unknown>) => ({
  registrationNumber: id,
  admissionNumber: `A${id}`,
  studentFullName: `Child ${id}`,
  classApplyingFor: "UKG",
  section: "A",
  transportRequired: "No",
  stopId: "",
  academicFee: 20000,
  additionalFees: [],
  vanFee: 0,
  scholarshipAmount: 0,
  rteAmount: 0,
  totalFee: 20000,
  finalFee: 20000,
  fatherMobile: "",
  status: "Active",
  ...o,
});

let billSeq = 0;
async function addBill(regNo: string, academicPaid: number, busPaid: number, extra: Record<string, unknown> = {}) {
  billSeq++;
  return saveFeeBill(
    {
      billNumber: String(90000 + billSeq), billDate: "2026-12-01", regNo, studentName: regNo, className: "UKG", section: "A",
      academicDue: 0, busDue: 0, academicPaid, busPaid, totalPaid: academicPaid + busPaid, totalDue: 0, balanceAmount: 0,
      paymentMode: "cash", notes: "", ...extra,
    },
    `pay_test_${billSeq}_${Date.now()}`,
  );
}

async function allBills() {
  return (await getDocs(collection(db, "feeBills"))).docs.map((d) => ({ id: d.id, ...d.data() }) as YearBill & { id: string });
}

async function seed() {
  await setDoc(doc(db, "busStops", "STOP1"), { name: "Temple Street", busFee: 6000, busNumber: "TN01" });
  await setDoc(doc(db, "feeStructure", "FS_UKG"), { grade: "UKG", academicFee: 20000, stopFees: [] });
  await setDoc(doc(db, "feeStructure", "FS_I"), { grade: "I", academicFee: 21000, stopFees: [] });
  await setDoc(doc(db, "feeStructure", "FS_V"), { grade: "V", academicFee: 30000, stopFees: [] });
  // S1: UKG-A by bus, part paid. S2: UKG-A, paid in full. S5: UKG-B by bus (not promoted in these tests).
  await setDoc(doc(db, "students", "S1"), student("S1", { transportRequired: "Yes", stopId: "STOP1", vanFee: 6000, totalFee: 26000, finalFee: 25000, scholarshipAmount: 1000, oldBalance: 2000, oldBalanceNote: "2025-26 dues" }));
  await setDoc(doc(db, "students", "S2"), student("S2", {}));
  await setDoc(doc(db, "students", "S5"), student("S5", { section: "B", transportRequired: "Yes", stopId: "STOP1", vanFee: 6000, totalFee: 26000, finalFee: 26000 }));
  // Final class: S3 leaves with dues, S4 paid and removed now (only child of parent 9000000004).
  await setDoc(doc(db, "students", "S3"), student("S3", { classApplyingFor: "V", academicFee: 30000, totalFee: 30000, finalFee: 30000 }));
  await setDoc(doc(db, "students", "S4"), student("S4", { classApplyingFor: "V", academicFee: 30000, totalFee: 30000, finalFee: 30000, fatherMobile: "9000000004" }));
  await setDoc(doc(db, "parents", "9000000004"), { phone: "9000000004", studentIds: ["S4"] });
  // Bills of the legacy year (no academicYear), one under the admission number.
  await addBill("S1", 10000, 3000);
  await addBill("AS1", 2500, 0);
  await addBill("S2", 20000, 0);
  await addBill("S3", 10000, 0);
  await addBill("S4", 30000, 0);
}

async function startYear() {
  await svc.startAcademicYear({
    fromLabel: "2026-27",
    toYear: "2027-28",
    classRates: {
      UKG: { academicFee: 21000, additionalFees: [] },
      I: { academicFee: 22000, additionalFees: [{ name: "Exam", amount: 500 }] },
      V: { academicFee: 31000, additionalFees: [] },
    },
    stopFees: { STOP1: 6500 },
    structureIdsByClass: { UKG: ["FS_UKG"], I: ["FS_I"], V: ["FS_V"] },
  });
}

const rateI = { academicFee: 22000, additionalFees: [{ name: "Exam", amount: 500 }] };

async function promoteUkgA(expected?: Record<string, number>) {
  const bills = await allBills();
  const choices = [];
  for (const id of ["S1", "S2"]) {
    const s = { id, ...(await get("students", id))! } as PromotionStudent;
    choices.push({
      studentId: id, action: "promote" as const, toClass: "I", toSection: "A", fromLabel: "2026-27", rate: rateI,
      stopFee: id === "S1" ? 6500 : null,
      expectedOldBalance: expected?.[id] ?? svc.yearPending(s, bills).totalPending,
    });
  }
  return svc.promoteStudents({ fromClass: "UKG", fromSection: "A", toYear: "2027-28", keepScholarship: true, keepRte: true, choices });
}

describe.skipIf(!EMULATOR)("academic year on the Firestore emulator", () => {
  beforeEach(async () => {
    await clearEmulator();
    await seed();
  }, 30000);

  it("starting a year saves rates and the current year but leaves students alone", async () => {
    await startYear();
    expect(await get("app_settings", "academicYear")).toMatchObject({ current: "2027-28", legacyLabel: "2026-27" });
    expect(await get("feeStructure", "FS_I")).toMatchObject({ grade: "I", academicFee: 22000, additionalFees: [{ name: "Exam", amount: 500 }] });
    expect(await get("busStops", "STOP1")).toMatchObject({ busFee: 6500 });
    expect(await get("academicYears", "2027-28")).toMatchObject({ label: "2027-28", fromLabel: "2026-27" });
    const s1 = await get("students", "S1");
    expect(s1).toMatchObject({ classApplyingFor: "UKG", vanFee: 6000, oldBalance: 2000 });
    expect(s1!.academicYear).toBeUndefined();
    // Starting it again for the same year only updates rates; legacy label stays.
    await startYear();
    expect(await get("app_settings", "academicYear")).toMatchObject({ current: "2027-28", legacyLabel: "2026-27" });
  }, 30000);

  it("promotes a section: pending becomes old balance, new fees applied, nothing counted twice", async () => {
    await startYear();
    const res = await promoteUkgA();
    expect(res).toMatchObject({ promoted: 2, repeated: 0, leaving: 0, removed: 0 });

    const s1 = (await get("students", "S1"))!;
    // 2026-27: due 21000 academic (25000 − 6000 bus + 2000 old) + 6000 bus; paid 12500 + 3000 → pending 8500 + 3000.
    expect(s1).toMatchObject({
      classApplyingFor: "I", section: "A", academicYear: "2027-28",
      academicFee: 22000, additionalFees: [{ name: "Exam", amount: 500 }], vanFee: 6500,
      scholarshipAmount: 1000, totalFee: 29000, finalFee: 28000, oldBalance: 11500,
      lastPromotionBatchId: res.batchId,
    });
    expect((s1.yearHistory as unknown[]).length).toBe(1);
    expect((s1.yearHistory as Record<string, unknown>[])[0]).toMatchObject({ yearKey: "", label: "2026-27", className: "UKG", academicPaid: 12500, busPaid: 3000, pendingCarried: 11500, openingBalance: 2000 });
    const s2 = (await get("students", "S2"))!;
    expect(s2).toMatchObject({ classApplyingFor: "I", oldBalance: 0, oldBalanceNote: "", finalFee: 22500 });

    // New year: the old bills no longer count; due = new fee + carried balance.
    const p = svc.yearPending({ id: "S1", ...s1 } as PromotionStudent, await allBills());
    expect(p.academicPaid + p.busPaid).toBe(0);
    expect(p.totalPending).toBe(28000 + 11500);
    expect(s1.oldBalanceNote).toBe("Pending from 2026-27 (school ₹8,500 + bus ₹3,000)");

    const batch = (await get("promotionBatches", res.batchId))!;
    expect(batch).toMatchObject({ fromClass: "UKG", fromSection: "A", toYear: "2027-28", undone: false });
    // Promoting the same students again is refused.
    await expect(promoteUkgA()).rejects.toThrow(/Already in 2027-28/);
  }, 30000);

  it("refuses to save anything when fees changed during review", async () => {
    await startYear();
    await expect(promoteUkgA({ S1: 999 })).rejects.toBeInstanceOf(svc.PromotionChangedError);
    expect((await get("students", "S1"))!.classApplyingFor).toBe("UKG");
    expect((await get("students", "S2"))!.classApplyingFor).toBe("UKG");
    expect((await getDocs(collection(db, "promotionBatches"))).size).toBe(0);
  }, 30000);

  it("undo restores every field exactly, then is refused once a new-year fee is paid", async () => {
    const before = await get("students", "S1");
    await startYear();
    const res = await promoteUkgA();
    const { skipped } = await svc.undoPromotion(res.batchId);
    expect(skipped).toEqual([]);
    const after = await get("students", "S1");
    expect(after).toEqual(before); // identical, including fields that did not exist before
    expect((await get("promotionBatches", res.batchId))!.undone).toBe(true);
    await expect(svc.undoPromotion(res.batchId)).rejects.toThrow(/already undone/);

    // Promote again, take a 2027-28 payment, undo must refuse.
    const res2 = await promoteUkgA();
    await saveFeeBill(
      { billNumber: "70001", billDate: "2027-06-10", regNo: "S1", studentName: "S1", className: "I", section: "A", academicDue: 0, busDue: 0, academicPaid: 5000, busPaid: 0, totalPaid: 5000, totalDue: 0, balanceAmount: 0, paymentMode: "cash" },
      "pay_newyear_1",
      { student: { collection: "students", id: "S1", expectedYearKey: "2027-28" } },
    );
    await expect(svc.undoPromotion(res2.batchId)).rejects.toThrow(/fee already collected in 2027-28/);
  }, 30000);

  it("a payment is tagged with the student's year and refused if the student was promoted meanwhile", async () => {
    await startYear();
    await promoteUkgA();
    await expect(
      saveFeeBill(
        { billNumber: "70002", billDate: "2027-06-10", regNo: "S1", studentName: "S1", className: "UKG", section: "A", academicDue: 0, busDue: 0, academicPaid: 100, busPaid: 0, totalPaid: 100, totalDue: 0, balanceAmount: 0, paymentMode: "cash" },
        "pay_stale_1",
        { student: { collection: "students", id: "S1", expectedYearKey: "" } },
      ),
    ).rejects.toBeInstanceOf(StudentYearChangedError);
    expect(await get("feeBills", "pay_stale_1")).toBeNull();

    await saveFeeBill(
      { billNumber: "70003", billDate: "2027-06-10", regNo: "S1", studentName: "S1", className: "I", section: "A", academicDue: 0, busDue: 0, academicPaid: 100, busPaid: 0, totalPaid: 100, totalDue: 0, balanceAmount: 0, paymentMode: "cash" },
      "pay_ok_1",
      { student: { collection: "students", id: "S1", expectedYearKey: "2027-28" } },
    );
    expect(await get("feeBills", "pay_ok_1")).toMatchObject({ academicYear: "2027-28" });
    expect((await get("students", "S1"))!.lastPaymentAt).toBeTruthy();
  }, 30000);

  it("a payment racing with the promotion is never lost", async () => {
    await startYear();
    const pay = saveFeeBill(
      { billNumber: "70004", billDate: "2027-05-30", regNo: "S1", studentName: "S1", className: "UKG", section: "A", academicDue: 0, busDue: 0, academicPaid: 4000, busPaid: 0, totalPaid: 4000, totalDue: 0, balanceAmount: 0, paymentMode: "cash" },
      "pay_race_1",
      { student: { collection: "students", id: "S1", expectedYearKey: "" } },
    ).then(() => "saved", (e) => (e instanceof StudentYearChangedError ? "refused" : Promise.reject(e)));
    const promote = promoteUkgA({ S1: 11500, S2: 0 }).then(() => "promoted", (e) => (e instanceof svc.PromotionChangedError ? "changed" : Promise.reject(e)));
    const [payResult, promoteResult] = await Promise.all([pay, promote]);

    const s1 = (await get("students", "S1"))!;
    const bill = await get("feeBills", "pay_race_1");
    if (promoteResult === "promoted") {
      if (bill) {
        // Paid first in the old year → it reduced the carried balance.
        expect(bill.academicYear).toBeUndefined();
        expect(s1.oldBalance).toBe(11500 - 4000);
        expect(payResult).toBe("saved");
      } else {
        expect(payResult).toBe("refused");
        expect(s1.oldBalance).toBe(11500);
      }
    } else {
      // Payment landed first and the review figure (11500) was then stale → promotion refused, student untouched.
      expect(payResult).toBe("saved");
      expect(s1.classApplyingFor).toBe("UKG");
      expect(bill!.academicYear).toBeUndefined();
    }
  }, 30000);

  it("last class: Ready to leave keeps the record (fee collectable), Remove now deletes it but keeps bills", async () => {
    await startYear();
    const bills = await allBills();
    const s3 = { id: "S3", ...(await get("students", "S3"))! } as PromotionStudent;
    const res = await svc.promoteStudents({
      fromClass: "V", fromSection: "A", toYear: "2027-28", keepScholarship: true, keepRte: true,
      choices: [
        { studentId: "S3", action: "leave", toClass: "", toSection: "A", fromLabel: "2026-27", rate: null, stopFee: null, expectedOldBalance: svc.yearPending(s3, bills).totalPending, leavingReason: "Completed V" },
        { studentId: "S4", action: "remove", toClass: "", toSection: "A", fromLabel: "2026-27", rate: null, stopFee: null, expectedOldBalance: 0, leavingReason: "Completed V" },
      ],
    });
    expect(res).toMatchObject({ leaving: 1, removed: 1, removeFailed: [] });
    expect(await get("students", "S3")).toBeNull();
    expect(await get("students", "S4")).toBeNull();
    expect(await get("leavingStudents", "S4")).toBeNull();
    expect(await get("parents", "9000000004")).toBeNull(); // only child → parent login removed
    expect((await getDocs(query(collection(db, "feeBills"), where("regNo", "==", "S4")))).size).toBe(1); // bills kept

    const leaver = (await get("leavingStudents", "S3"))!;
    expect(leaver).toMatchObject({ classApplyingFor: "V", leavingYearLabel: "2026-27", leftFromClass: "V", leavingReason: "Completed V", finalFee: 30000 });
    expect(leaver.academicYear).toBeUndefined();
    expect(svc.yearPending({ id: "S3", ...leaver } as PromotionStudent, await allBills()).totalPending).toBe(20000);

    // Fee can still be collected from the leaving list.
    await saveFeeBill(
      { billNumber: "70005", billDate: "2027-06-01", regNo: "S3", studentName: "S3", className: "V", section: "A", academicDue: 0, busDue: 0, academicPaid: 20000, busPaid: 0, totalPaid: 20000, totalDue: 0, balanceAmount: 0, paymentMode: "cash" },
      "pay_leaver_1",
      { student: { collection: "leavingStudents", id: "S3", expectedYearKey: "" } },
    );
    expect(svc.yearPending({ id: "S3", ...(await get("leavingStudents", "S3"))! } as PromotionStudent, await allBills()).totalPending).toBe(0);

    // Back to the student list (e.g. moved by mistake): leaving fields removed.
    await svc.restoreLeavingStudent("S3");
    const back = (await get("students", "S3"))!;
    expect(back.leavingYearLabel).toBeUndefined();
    expect(back).toMatchObject({ classApplyingFor: "V", finalFee: 30000 });
    expect(await get("leavingStudents", "S3")).toBeNull();

    // Undoing that promotion now skips both (one restored by hand, one removed for good).
    const undo = await svc.undoPromotion(res.batchId);
    expect(undo.skipped.sort()).toEqual(["Child S3", "Child S4"]);
  }, 30000);

  it("removing a leaver keeps the parent when a sibling is still on the leaving list", async () => {
    await setDoc(doc(db, "parents", "9000000007"), { phone: "9000000007", studentIds: ["L1", "L2"] });
    await setDoc(doc(db, "leavingStudents", "L1"), student("L1", { classApplyingFor: "V", fatherMobile: "9000000007" }));
    await setDoc(doc(db, "leavingStudents", "L2"), student("L2", { classApplyingFor: "V", fatherMobile: "9000000007" }));
    await svc.removeLeavingStudent("L1");
    expect(await get("leavingStudents", "L1")).toBeNull();
    expect(await get("parents", "9000000007")).toMatchObject({ studentIds: ["L2"] });
    await svc.removeLeavingStudent("L2");
    expect(await get("parents", "9000000007")).toBeNull();
  }, 30000);

  it("changing a stop's bus fee updates students of the current year only, with an audit entry", async () => {
    await startYear();
    await promoteUkgA();
    const { rows, yearKey } = await svc.previewStopFeeChanges([{ stopId: "STOP1", stopName: "Temple Street", oldFee: 6500, newFee: 7000 }]);
    expect(yearKey).toBe("2027-28");
    const byId = Object.fromEntries(rows.map((r) => [r.student.id, r.plan]));
    expect(byId.S1).toMatchObject({ ok: true, custom: false, update: { vanFee: 7000, totalFee: 29500, finalFee: 28500 } });
    expect(byId.S5).toMatchObject({ ok: false, skip: "Not promoted to the current year yet" });
    expect(await svc.applyStopFeeChanges(rows)).toBe(1);
    expect(await get("students", "S1")).toMatchObject({ vanFee: 7000, totalFee: 29500, finalFee: 28500 });
    expect(await get("students", "S5")).toMatchObject({ vanFee: 6000 });
    const audit = await getDocs(query(collection(db, "studentFeeAudit"), where("studentId", "==", "S1")));
    expect(audit.size).toBe(1);
    expect(audit.docs[0].data()).toMatchObject({ changed: ["busFee"], newValues: { vanFee: 7000 } });
  }, 30000);

  it("before any year is started, a stop fee change applies to everyone at the stop", async () => {
    const { rows } = await svc.previewStopFeeChanges([{ stopId: "STOP1", stopName: "Temple Street", oldFee: 6000, newFee: 6200 }]);
    expect(rows.filter((r) => r.plan.ok).map((r) => r.student.id).sort()).toEqual(["S1", "S5"]);
  }, 30000);
});
