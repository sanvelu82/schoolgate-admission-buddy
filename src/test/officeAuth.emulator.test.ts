// @vitest-environment node
// Calls every office-only function as an outsider, as app users and as the office.
// Skipped in the normal test run. Run it like feeReceipt.emulator.test.ts.
import { beforeAll, describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = "demo-svv";

describe.skipIf(!EMULATOR)("office-only functions (emulator)", async () => {
  if (!EMULATOR) return;
  process.env.GCLOUD_PROJECT = PROJECT;
  const index = (await import("../../functions/lib/index.js")) as Record<string, { run: (r: unknown) => Promise<unknown> }>;
  const { getFirestore } = await import("../../functions/node_modules/firebase-admin/lib/esm/firestore/index.js");
  const admin = getFirestore() as Firestore;

  const OFFICE_ONLY = [
    "sendAnnouncement", "notifyCalendarEvent", "deleteCloudinaryAsset", "getCloudinarySignature",
    "requestFeeBillOtp", "confirmFeeBillChange", "getFeeReceipt", "verifyFeeReceipt",
    "registerStudentPublic", "getParentChildrenPublic", "lookupParentPhotosPublic", "getAdmissionMetaPublic", "getParentMetaPublic",
    "adminFindAppUser", "adminResetPin", "verifyAdminPin", "officePickupCode",
  ];
  const call = (name: string, token: Record<string, unknown> | null) =>
    index[name].run({ data: {}, auth: token ? { uid: "u1", token } : undefined, rawRequest: { headers: {} } }).then(() => null, (e: { code?: string; message: string }) => e);

  beforeAll(async () => {
    await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
    await admin.doc("license/current").set({ plan: "paid", paidUntil: "2099-12-31", paused: false });
  });

  it.each(OFFICE_ONLY)("%s refuses everyone but the office", async (name) => {
    for (const token of [
      null,
      { role: "parent", kind: "parents", docId: "p1" },
      { role: "teacher", kind: "staff", docId: "t1" },
      { role: "admin", kind: "staff", docId: "t1" }, // a staff record with the role "admin"
      { role: "admin", kind: "drivers", docId: "d1" },
    ]) {
      const err = await call(name, token);
      expect(err, `${name} as ${JSON.stringify(token)}`).toMatchObject({ code: "permission-denied" });
      expect(err!.message).toMatch(/office|sign in again/i);
    }
  });

  it.each(OFFICE_ONLY.filter((n) => n !== "registerStudentPublic" && n !== "verifyAdminPin"))("%s lets the office in", async (name) => {
    // Empty data: the office gets an answer or "what is missing", never "no access".
    expect((await call(name, { role: "admin" }))?.code).not.toBe("permission-denied");
  });

  it("a staff login with the role admin gets no receipt PDF", async () => {
    await admin.doc("feeBills/b1").set({ billNumber: "101", regNo: "1", totalPaid: 5 });
    const err = await index.getFeeReceiptPdf.run({ data: { billId: "b1" }, auth: { uid: "u1", token: { role: "admin", kind: "staff", docId: "t1" } }, rawRequest: { headers: {} } }).catch((e) => e);
    expect(err).toMatchObject({ code: "permission-denied" });
  });
});
