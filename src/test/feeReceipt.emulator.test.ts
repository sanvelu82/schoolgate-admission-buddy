// @vitest-environment node
// Receipt codes, the verify lookup and the bill rules against the Firestore emulator.
// Skipped in the normal test run. Run it with:
//   node functions/node_modules/firebase-tools/lib/bin/firebase.js emulators:exec --only firestore --project demo-svv \
//     "node node_modules/vitest/vitest.mjs run src/test/feeReceipt.emulator.test.ts"
import { beforeEach, describe, expect, it } from "vitest";
import { initializeApp } from "firebase/app";
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, initializeFirestore, setDoc, updateDoc } from "firebase/firestore";
import type { Firestore } from "firebase-admin/firestore";

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = "demo-svv";

describe.skipIf(!EMULATOR)("fee receipts (emulator)", async () => {
  if (!EMULATOR) return;
  process.env.GCLOUD_PROJECT = PROJECT;
  process.env.RECEIPT_SITE_URL = "https://admin.school.example";
  // The compiled functions, exactly as they are deployed.
  const index = (await import("../../functions/lib/index.js")) as Record<string, { run: (r: unknown) => Promise<never> }>;
  const { getFirestore, Timestamp } = await import("../../functions/node_modules/firebase-admin/lib/esm/firestore/index.js");
  const { receiptCodeFor, lookUpReceipt, isOwnChildsBill } = await import("../../functions/lib/feeReceipts.js");
  const admin = getFirestore() as Firestore;

  const client = (name: string, token?: Record<string, unknown>) => {
    const db = initializeFirestore(initializeApp({ projectId: PROJECT, apiKey: "demo-key" }, name), { experimentalForceLongPolling: true });
    const [host, port] = EMULATOR.split(":");
    connectFirestoreEmulator(db, host, Number(port), token ? { mockUserToken: { sub: name, ...token } as never } : undefined);
    return db;
  };
  const office = client("office", { role: "admin" });
  const parentDb = client("parent", { role: "parent", kind: "parents", docId: "p1" });
  const outsider = client("outsider");

  const bill = {
    billNumber: "101", billDate: "2026-12-19", regNo: "1000001", studentName: "Sample Student One", className: "VII", section: "B",
    academicDue: 18000, academicPaid: 12500, busDue: 6500, busPaid: 3000, totalDue: 24500, totalPaid: 15500, balanceAmount: 9000,
    paymentMode: "cash", receivedBy: "Office Staff 1", createdAt: Timestamp.fromMillis(Date.UTC(2026, 11, 19, 5, 12, 17)),
  };
  const as = (token: Record<string, unknown> | null, data: unknown) => ({ data, auth: token ? { uid: "u", token } : undefined, rawRequest: { headers: {} } });
  const ADMIN = { role: "admin" };
  const PARENT = { role: "parent", kind: "parents", docId: "p1" };

  beforeEach(async () => {
    await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
    await admin.doc("license/current").set({ plan: "paid", paidUntil: "2099-12-31", paused: false });
    await admin.doc("feeBills/b1").set(bill);
    await admin.doc("feeBills/b2").set({ ...bill, billNumber: "102", regNo: "1000002", studentName: "Sample Student Two" });
    await admin.doc("parents/p1").set({ studentIds: ["s1"], phone: "9000000001" });
    await admin.doc("students/s1").set({ registrationNumber: "1000001", admissionNumber: "A1" });
    await admin.doc("students/s2").set({ registrationNumber: "1000002", admissionNumber: "A2", parentId: "9000000002" });
  });

  it("only the signed-in office can add bills; nobody can change or delete them directly", async () => {
    for (const db of [outsider, parentDb]) {
      await expect(setDoc(doc(db, "feeBills", "fake"), { totalPaid: 99999 })).rejects.toThrow(/permission/i);
      await expect(setDoc(doc(db, "feeBillNumbers", "n_900"), { billId: "fake" })).rejects.toThrow(/permission/i);
    }
    await expect(setDoc(doc(office, "feeBills", "real"), { totalPaid: 100 })).resolves.toBeUndefined();
    await expect(setDoc(doc(office, "feeBillNumbers", "n_900"), { billId: "real" })).resolves.toBeUndefined();
    await expect(updateDoc(doc(office, "feeBills", "real"), { totalPaid: 200 })).rejects.toThrow(/permission/i);
    await expect(deleteDoc(doc(office, "feeBills", "real"))).rejects.toThrow(/permission/i);
    await expect(getDoc(doc(parentDb, "feeBills", "b1"))).resolves.toBeDefined(); // the app lists bills
  });

  it("nobody can read or write receipt codes, not even the office website", async () => {
    await receiptCodeFor(admin, "b1");
    for (const db of [outsider, parentDb, office]) {
      await expect(getDoc(doc(db, "feeReceipts", "b1"))).rejects.toThrow(/permission|false for/i);
      await expect(setDoc(doc(db, "feeReceipts", "b1"), { code: "AAAAAAAA" })).rejects.toThrow(/permission/i);
      await expect(setDoc(doc(db, "feeReceipts", "fake"), { code: "AAAAAAAA" })).rejects.toThrow(/permission/i);
    }
  });

  it("one code per bill, even when printed on several computers at once", async () => {
    const codes = await Promise.all(Array.from({ length: 6 }, () => receiptCodeFor(admin, "b1").then((r: { code: string }) => r.code)));
    expect(new Set(codes).size).toBe(1);
    expect((await receiptCodeFor(admin, "b2")).code).not.toBe(codes[0]);
    await expect(receiptCodeFor(admin, "missing")).rejects.toThrow(/not found/i);
  });

  it("print and verify are for the office only", async () => {
    for (const token of [null, PARENT, { role: "teacher", kind: "staff", docId: "t1" }]) {
      await expect(index.getFeeReceipt.run(as(token, { billId: "b1" }))).rejects.toThrow(/office use only/i);
      await expect(index.verifyFeeReceipt.run(as(token, { code: "K7Q2M9XD" }))).rejects.toThrow(/office use only/i);
    }
    const printed = (await index.getFeeReceipt.run(as(ADMIN, { billId: "b1" }))) as { code: string; paid: number; qr: { size: number } };
    expect(printed).toMatchObject({ billNo: "BL-0101", paid: 15500, balance: 9000 });
    expect(printed.qr.size).toBeGreaterThan(20);
    expect(await index.getFeeReceipt.run(as(ADMIN, { billId: "b1" }))).toEqual(printed); // a reprint is identical
    expect(await index.verifyFeeReceipt.run(as(ADMIN, { code: printed.code }))).toEqual({ status: "valid", receipt: printed, changes: [] });
    expect(await index.verifyFeeReceipt.run(as(ADMIN, { code: "ZZZZZZZZ" }))).toEqual({ status: "unknown" });
    expect(await index.verifyFeeReceipt.run(as(ADMIN, { code: "<script>" }))).toEqual({ status: "unknown" });
    await expect(index.getFeeReceipt.run(as(ADMIN, { billId: "../x" }))).rejects.toThrow(/invalid/i);
  });

  it("verify tells staff about edited and deleted bills", async () => {
    const { code } = await receiptCodeFor(admin, "b1");
    await admin.doc("feeBills/b1").update({ totalPaid: 10000, academicPaid: 7000, balanceAmount: 14500, editCount: 1 });
    await admin.doc("feeBillAudit/a1").set({ action: "edit", billId: "b1", oldValues: bill, performedBy: "Office Staff 2", reason: "Typing mistake", performedAt: Timestamp.fromMillis(Date.UTC(2026, 11, 20, 5, 0)) });
    expect(await lookUpReceipt(admin, code)).toMatchObject({
      status: "valid", receipt: { paid: 10000 },
      changes: [{ action: "edit", oldPaid: 15500, by: "Office Staff 2", reason: "Typing mistake", when: "20 Dec 2026, 10:30:00 AM" }],
    });

    const now = (await admin.doc("feeBills/b1").get()).data();
    await admin.doc("feeBills/b1").delete();
    await admin.doc("feeBillAudit/a2").set({ action: "delete", billId: "b1", oldValues: now, performedBy: "Office Staff 2", reason: "", performedAt: Timestamp.fromMillis(Date.UTC(2026, 11, 21, 5, 0)) });
    const gone = await lookUpReceipt(admin, code);
    expect(gone).toMatchObject({ status: "deleted", receipt: { paid: 10000, studentName: "Sample Student One" } });
    expect((gone as { changes: { action: string }[] }).changes.map((c) => c.action)).toEqual(["delete", "edit"]);
    await expect(receiptCodeFor(admin, "b1")).rejects.toThrow(/not found/i); // can't be printed any more
  });

  it("a parent gets the PDF of their own child's bill only", async () => {
    const res = (await index.getFeeReceiptPdf.run(as(PARENT, { billId: "b1" }))) as { fileName: string; pdf: string };
    expect(res.fileName).toBe("Fee-Receipt-BL-0101.pdf");
    expect(Buffer.from(res.pdf, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    await expect(index.getFeeReceiptPdf.run(as(PARENT, { billId: "b2" }))).rejects.toThrow(/not found/i);
    await expect(index.getFeeReceiptPdf.run(as(PARENT, { billId: "nope" }))).rejects.toThrow(/not found/i);
    expect((await admin.doc("feeReceipts/b2").get()).exists).toBe(false);
    for (const token of [null, { ...PARENT, mustSetPin: true }, { role: "driver", kind: "drivers", docId: "p1" }]) {
      await expect(index.getFeeReceiptPdf.run(as(token, { billId: "b1" }))).rejects.toThrow(/sign in/i);
    }
    expect(await isOwnChildsBill(admin, "p1", { ...bill, regNo: "A1" })).toBe(true); // saved under the admission number
    expect(await isOwnChildsBill(admin, "p1", { ...bill, regNo: "" })).toBe(false);
  });
});
