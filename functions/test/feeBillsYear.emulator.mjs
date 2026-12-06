// Calls the real confirmFeeBillChange Cloud Function code against the Firestore
// emulator (project demo-svv). Run via firebase emulators:exec.
import assert from "node:assert/strict";
// Run from the repo root:
//   node functions/node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --only firestore --project demo-svv "node functions/test/feeBillsYear.emulator.mjs"
// (functions must be built first: cd functions && npm run build)
const { initializeApp } = await import("firebase-admin/app");
const { getFirestore } = await import("firebase-admin/firestore");
initializeApp({ projectId: "demo-svv" });
const db = getFirestore();
const { confirmFeeBillChange } = await import("../lib/feeBills.js");
const { hashOtp } = await import("../lib/feeLogic.js");

async function clear() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/demo-svv/databases/(default)/documents`, { method: "DELETE" });
}
let n = 0;
async function otpFor(billId, action) {
  const id = `otp_${++n}`;
  await db.collection("feeBillOtps").doc(id).set({ hash: hashOtp("123456", "salt"), salt: "salt", billId, action, attempts: 0, used: false, expiresAtMs: Date.now() + 60000 });
  return id;
}
const call = (data) => confirmFeeBillChange.run({ data, auth: null, rawRequest: {} });
const t = (ms) => ({ toMillis: () => ms });
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log("  ✓", name); };

// Student promoted to 2027-28: 2026-27 bills B1 (₹10,000) and B2 (₹2,500) were legacy (no year);
// ₹11,500 was carried. A 2027-28 bill B3 exists too.
async function seed() {
  await clear();
  await db.collection("students").doc("S1").set({
    registrationNumber: "S1", studentFullName: "Child S1", academicYear: "2027-28", finalFee: 28000, vanFee: 6500, oldBalance: 11500,
    yearHistory: [{ yearKey: "", label: "2026-27", academicPaid: 12500, busPaid: 3000, pendingCarried: 11500 }],
  });
  const base = { regNo: "S1", studentName: "Child S1", paymentMode: "cash", billDate: "2026-12-01", notes: "" };
  await db.collection("feeBills").doc("B1").set({ ...base, billNumber: "101", academicPaid: 10000, busPaid: 0, totalPaid: 10000, academicDue: 21000, busDue: 6000, totalDue: 27000, balanceAmount: 17000, createdAt: new Date(1000) });
  await db.collection("feeBills").doc("B2").set({ ...base, billNumber: "102", academicPaid: 2500, busPaid: 3000, totalPaid: 5500, academicDue: 11000, busDue: 6000, totalDue: 17000, balanceAmount: 11500, createdAt: new Date(2000) });
  await db.collection("feeBills").doc("B3").set({ ...base, billNumber: "103", academicYear: "2027-28", academicPaid: 5000, busPaid: 0, totalPaid: 5000, academicDue: 33000, busDue: 6500, totalDue: 39500, balanceAmount: 34500, createdAt: new Date(3000) });
}

await check("deleting a closed-year bill adds it back to the old balance and only recalculates that year's bills", async () => {
  await seed();
  await call({ otpId: await otpFor("B1", "delete"), otp: "123456", billId: "B1", action: "delete", actor: "Test", reason: "wrong bill" });
  const s = (await db.collection("students").doc("S1").get()).data();
  assert.equal(s.oldBalance, 21500);
  assert.equal(s.yearHistory[0].pendingCarried, 21500);
  assert.equal(s.yearHistory[0].academicPaid, 2500);
  assert.equal((await db.collection("feeBills").doc("B1").get()).exists, false);
  const b2 = (await db.collection("feeBills").doc("B2").get()).data();
  assert.equal(b2.academicDue, 21000); // B2 now first bill of 2026-27
  assert.equal(b2.balanceAmount, 21500);
  const b3 = (await db.collection("feeBills").doc("B3").get()).data();
  assert.equal(b3.academicDue, 33000); // 2027-28 bill untouched
  const audit = (await db.collection("feeBillAudit").get()).docs[0].data();
  assert.deepEqual(audit.oldBalanceAdjustment, { before: 11500, after: 21500, delta: 10000, billYear: null });
});

await check("editing a closed-year bill's amount up lowers the old balance", async () => {
  await seed();
  await call({ otpId: await otpFor("B2", "edit"), otp: "123456", billId: "B2", action: "edit", actor: "Test", reason: "typo",
    changes: { billNumber: "102", billDate: "2026-12-01", academicPaid: 4500, busPaid: 3000, paymentMode: "cash", notes: "" } });
  const s = (await db.collection("students").doc("S1").get()).data();
  assert.equal(s.oldBalance, 9500);
  assert.equal(s.yearHistory[0].academicPaid, 14500);
});

await check("editing a current-year bill leaves the old balance and closed-year bills alone", async () => {
  await seed();
  await call({ otpId: await otpFor("B3", "edit"), otp: "123456", billId: "B3", action: "edit", actor: "Test", reason: "typo",
    changes: { billNumber: "103", billDate: "2027-06-01", academicPaid: 6000, busPaid: 0, paymentMode: "cash", notes: "" } });
  const s = (await db.collection("students").doc("S1").get()).data();
  assert.equal(s.oldBalance, 11500);
  const b3 = (await db.collection("feeBills").doc("B3").get()).data();
  assert.equal(b3.balanceAmount, 33500);
  const b2 = (await db.collection("feeBills").doc("B2").get()).data();
  assert.equal(b2.balanceAmount, 11500);
  const audit = (await db.collection("feeBillAudit").get()).docs[0].data();
  assert.equal(audit.oldBalanceAdjustment, null);
});

await check("a bill older than the last closed year is refused and nothing changes (OTP stays usable)", async () => {
  await seed();
  await db.collection("feeBills").doc("B0").set({ regNo: "S1", billNumber: "100", academicYear: "2025-26", academicPaid: 100, busPaid: 0, totalPaid: 100, academicDue: 100, busDue: 0, totalDue: 100, balanceAmount: 0, createdAt: new Date(500) });
  const otpId = await otpFor("B0", "delete");
  await assert.rejects(call({ otpId, otp: "123456", billId: "B0", action: "delete", actor: "Test" }), /older academic year/);
  assert.equal((await db.collection("feeBills").doc("B0").get()).exists, true);
  assert.equal((await db.collection("feeBillOtps").doc(otpId).get()).data().used, false);
});

await check("student not promoted yet: old behaviour, bills of the same (legacy) year recalculated", async () => {
  await clear();
  await db.collection("students").doc("S9").set({ registrationNumber: "S9", finalFee: 20000, vanFee: 0 });
  const base = { regNo: "S9", paymentMode: "cash", billDate: "2026-12-01", notes: "", busPaid: 0, busDue: 0 };
  await db.collection("feeBills").doc("C1").set({ ...base, billNumber: "201", academicPaid: 5000, totalPaid: 5000, academicDue: 20000, totalDue: 20000, balanceAmount: 15000, createdAt: new Date(1000) });
  await db.collection("feeBills").doc("C2").set({ ...base, billNumber: "202", academicPaid: 5000, totalPaid: 5000, academicDue: 15000, totalDue: 15000, balanceAmount: 10000, createdAt: new Date(2000) });
  await call({ otpId: await otpFor("C1", "delete"), otp: "123456", billId: "C1", action: "delete", actor: "Test" });
  const c2 = (await db.collection("feeBills").doc("C2").get()).data();
  assert.equal(c2.academicDue, 20000);
  assert.equal(c2.balanceAmount, 15000);
  const s = (await db.collection("students").doc("S9").get()).data();
  assert.equal(s.oldBalance, undefined);
});

console.log(`${passed} passed`);
process.exit(0);
