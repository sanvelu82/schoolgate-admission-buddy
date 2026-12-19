// @vitest-environment node
// Pickup passcodes from end to end on the server: the parent makes one, the office uses it.
// Skipped in the normal test run. Run it like firestoreRules.emulator.test.ts.
import { beforeEach, describe, expect, it } from "vitest";
import type { Firestore } from "firebase-admin/firestore";

const EMULATOR = process.env.FIRESTORE_EMULATOR_HOST;
const PROJECT = "demo-svv";
type Res = Record<string, unknown> & { ok?: boolean; reason?: string; code?: string; state?: string };

describe.skipIf(!EMULATOR)("pickup passcodes (emulator)", { timeout: 30_000 }, async () => {
  if (!EMULATOR) return;
  process.env.GCLOUD_PROJECT = PROJECT;
  process.env.APP_PIN_PEPPER = "test-pepper";
  const index = (await import("../../functions/lib/index.js")) as unknown as Record<string, { run: (r: unknown) => Promise<unknown> }>;
  const { getFirestore } = await import("../../functions/node_modules/firebase-admin/lib/esm/firestore/index.js");
  const admin = getFirestore() as unknown as Firestore;

  const RAJ = "SVVP9000000001"; // two children, linked by phone
  const KUMAR = "9000000002"; // one child, linked by the studentIds list
  const run = (name: string, token: Record<string, unknown> | undefined, data: unknown) =>
    index[name].run({ data, auth: token ? { uid: "u", token } : undefined, rawRequest: { headers: {} } }) as Promise<Res>;
  const parent = (docId: string, data: unknown) => run("parentPickupCode", { role: "parent", kind: "parents", docId }, data);
  const create = (docId: string, studentIds: string[], more = {}) =>
    parent(docId, { action: "create", visitorName: "Murugan", relation: "Uncle", studentIds, ...more });
  const office = (action: string, code: unknown, studentIds: string[]) => run("officePickupCode", { role: "admin" }, { action, code, studentIds });
  const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
  const pickups = async () => (await admin.collection("pickups").get()).docs.map((d) => d.data());

  beforeEach(async () => {
    await fetch(`http://${EMULATOR}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: "DELETE" });
    await Promise.all([
      admin.doc("license/current").set({ plan: "paid", paidUntil: "2099-12-31", paused: false }),
      admin.doc(`parents/${RAJ}`).set({ phone: "9000000001", parentIdNumber: "SVVP0001" }),
      admin.doc(`parents/${KUMAR}`).set({ phone: "9000000002", studentIds: ["kiran"] }),
      admin.doc("students/asha").set({ studentFullName: "Asha", parentId: "9000000001", parentIdNumber: "SVVP0001", registrationNumber: "SV270001" }),
      admin.doc("students/ravi").set({ studentFullName: "Ravi", parentId: "9000000001", parentIdNumber: "SVVP0001", registrationNumber: "SV300002" }),
      admin.doc("students/kiran").set({ studentFullName: "Kiran", parentId: "x", registrationNumber: "SV300003" }),
    ]);
  });

  it("a right passcode releases the children once, and the record says how", async () => {
    const { code, expiresAtMs, createdAtMs } = await create(RAJ, ["asha", "ravi"]);
    expect(code).toMatch(/^\d{6}$/);
    expect(Number(expiresAtMs) - Number(createdAtMs)).toBe(3 * 3600_000);

    // Checking does not use it up.
    for (let i = 0; i < 2; i++) expect(await office("check", code, ["asha", "ravi"])).toMatchObject({ ok: true, visitorName: "Murugan", relation: "Uncle", notScanned: [] });
    expect(await pickups()).toEqual([]);

    expect((await office("confirm", code, ["asha", "ravi"])).ok).toBe(true);
    const saved = await pickups();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      verifiedBy: "passcode", parentDocId: RAJ, parentIdNumber: "SVVP0001", pickedUpBy: { name: "Murugan", relation: "Uncle", informedToParent: true },
      students: [{ id: "asha", name: "Asha", registrationNumber: "SV270001" }, { id: "ravi", name: "Ravi", registrationNumber: "SV300002" }],
    });
    for (const a of ["check", "confirm"]) expect(await office(a, code, ["asha"])).toMatchObject({ ok: false, reason: "used" });
    expect(await pickups()).toHaveLength(1);
    expect(await parent(RAJ, { action: "status" })).toMatchObject({ state: "used" });
  });

  it("two desks confirming at the same moment: only one succeeds", async () => {
    const { code } = await create(RAJ, ["asha"]);
    const both = await Promise.all([office("confirm", code, ["asha"]), office("confirm", code, ["asha"])]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ reason: "used" });
    expect(await pickups()).toHaveLength(1);
  });

  it("an expired, cancelled or replaced passcode does not work", async () => {
    const first = await create(RAJ, ["asha"]);
    const second = await create(RAJ, ["asha"]);
    expect((await office("check", second.code, ["asha"])).ok).toBe(true);
    if (first.code !== second.code) expect(await office("check", first.code, ["asha"])).toMatchObject({ reason: "wrong" });

    await admin.doc(`pickupCodes/${RAJ}`).update({ expiresAtMs: Date.now() - 1 });
    for (const a of ["check", "confirm"]) expect(await office(a, second.code, ["asha"])).toMatchObject({ ok: false, reason: "expired" });

    const third = await create(RAJ, ["asha"]);
    expect(await parent(RAJ, { action: "cancel" })).toMatchObject({ state: "cancelled" });
    expect(await office("confirm", third.code, ["asha"])).toMatchObject({ ok: false, reason: "none" });
    expect(await pickups()).toEqual([]);
  });

  it("never releases another family's child, or a child the parent did not choose", async () => {
    const raj = await create(RAJ, ["asha"]);
    // Kiran alone: that family has no passcode, whatever is typed.
    expect(await office("confirm", raj.code, ["kiran"])).toMatchObject({ ok: false, reason: "none" });
    expect(await office("confirm", raj.code, ["asha", "kiran"])).toMatchObject({ reason: "other-child", coveredNames: ["Asha"], names: ["Kiran"], studentIds: ["kiran"] });
    expect(await office("confirm", raj.code, ["ravi"])).toMatchObject({ reason: "other-child", names: ["Ravi"] });
    // Kiran's parent has a passcode too: Raj's still does not open Kiran.
    const kumar = await create(KUMAR, ["kiran"]);
    if (kumar.code !== raj.code) expect(await office("confirm", raj.code, ["kiran"])).toMatchObject({ reason: "wrong" });
    expect(await office("confirm", kumar.code, ["asha", "kiran"])).toMatchObject({ reason: "other-child", names: ["Asha"] });
    expect(await pickups()).toEqual([]);
    expect((await office("confirm", kumar.code, ["kiran"])).ok).toBe(true);
  });

  it("says which chosen child was not scanned", async () => {
    const { code } = await create(RAJ, ["asha", "ravi"]);
    expect(await office("check", code, ["asha"])).toMatchObject({ ok: true, notScanned: ["Ravi"] });
  });

  it("a child moved to another parent after the passcode was made stays", async () => {
    const { code } = await create(RAJ, ["asha"]);
    await admin.doc("students/asha").update({ parentId: "9000000002" });
    expect(await office("confirm", code, ["asha"])).toMatchObject({ ok: false, reason: "other-child", names: ["Asha"] });
    expect(await pickups()).toEqual([]);
  });

  it("stops guessing after 5 wrong tries, even with the right passcode or a new one", async () => {
    let { code } = await create(RAJ, ["asha"]);
    for (let left = 4; left >= 1; left--) expect(await office("check", wrong(code!), ["asha"])).toMatchObject({ reason: "wrong", triesLeft: left });
    expect(await office("confirm", wrong(code!), ["ravi"])).toMatchObject({ reason: "locked" });
    expect(await office("confirm", code, ["asha"])).toMatchObject({ reason: "locked" });
    ({ code } = await create(RAJ, ["asha"]));
    expect(await office("confirm", code, ["asha"])).toMatchObject({ reason: "locked" });
    // Other families are not affected, and it opens again after the wait.
    const kumar = await create(KUMAR, ["kiran"]);
    expect((await office("check", kumar.code, ["kiran"])).ok).toBe(true);
    await admin.doc(`pickupCodeGuard/${RAJ}`).update({ lockedUntilMs: Date.now() - 1 });
    expect((await office("confirm", code, ["asha"])).ok).toBe(true);
  });

  it("many guesses at once count one by one", async () => {
    const { code } = await create(RAJ, ["asha"]);
    const all = await Promise.all(Array.from({ length: 9 }, () => office("check", wrong(code!), ["asha"])));
    expect(all.filter((r) => r.reason === "wrong")).toHaveLength(4);
    expect(all.filter((r) => r.reason === "locked")).toHaveLength(5);
  });

  it("tells the parent who made the passcode, and no other parent", async () => {
    const { getMessaging } = await import("../../functions/node_modules/firebase-admin/lib/esm/messaging/index.js");
    const sent: { tokens: string[]; notification: { title: string; body: string } }[] = [];
    const messaging = getMessaging() as unknown as { sendEachForMulticast: (m: unknown) => Promise<unknown> };
    const real = messaging.sendEachForMulticast;
    messaging.sendEachForMulticast = async (m) => void sent.push(m as (typeof sent)[number]);
    try {
      await admin.doc(`parents/${RAJ}`).update({ fcmTokens: ["raj-phone"] });
      await admin.doc(`parents/${KUMAR}`).update({ fcmTokens: ["kumar-phone"] });
      const { code } = await create(RAJ, ["asha", "ravi"]);
      await office("confirm", code, ["asha", "ravi"]);
      const pickup = (await admin.collection("pickups").get()).docs[0];
      await index.notifyParentOnEmergencyPickup.run({ data: pickup, params: { docId: pickup.id } });
      expect(sent).toHaveLength(1); // one message, not one per child
      expect(sent[0].tokens).toEqual(["raj-phone"]);
      expect(sent[0].notification.body).toMatch(/^Asha and Ravi left school with Murugan \(Uncle\) at .*call the school now/);
    } finally {
      messaging.sendEachForMulticast = real;
    }
  });

  it("stores no readable passcode", async () => {
    const { code } = await create(RAJ, ["asha"]);
    expect(JSON.stringify((await admin.doc(`pickupCodes/${RAJ}`).get()).data())).not.toContain(`"${code}"`);
    expect((await admin.doc(`pickupCodes/${RAJ}`).get()).get("codeHash")).toMatch(/^s1\$/);
  });

  it("only a parent makes one, for own children, with a name and relation", async () => {
    const data = { action: "create", visitorName: "Murugan", relation: "Uncle", studentIds: ["asha"] };
    for (const token of [undefined, { role: "admin" }, { role: "teacher", kind: "staff", docId: RAJ }, { kind: "parents" }]) {
      await expect(run("parentPickupCode", token, data)).rejects.toMatchObject({ code: "permission-denied" });
    }
    await expect(run("parentPickupCode", { kind: "parents", docId: RAJ, mustSetPin: true }, data)).rejects.toMatchObject({ code: "failed-precondition" });
    // The children come from the school's records, not from the sign-in token.
    await expect(run("parentPickupCode", { kind: "parents", docId: RAJ, studentIds: ["kiran"] }, { ...data, studentIds: ["kiran"] })).rejects.toMatchObject({ code: "permission-denied" });
    for (const bad of [{ visitorName: " " }, { relation: "Stranger" }, { studentIds: [] }, { action: "x" }]) {
      await expect(parent(RAJ, { ...data, ...bad })).rejects.toMatchObject({ code: "invalid-argument" });
    }
  });

  it("only the office uses one", async () => {
    const { code } = await create(RAJ, ["asha"]);
    for (const token of [undefined, { role: "parent", kind: "parents", docId: RAJ }, { role: "admin", kind: "staff", docId: "T1" }]) {
      await expect(run("officePickupCode", token, { action: "confirm", code, studentIds: ["asha"] })).rejects.toMatchObject({ code: "permission-denied" });
    }
    await expect(office("check", "12345", ["asha"])).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(office("check", code, [])).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("stops a parent making more than 10 in an hour", async () => {
    for (let i = 0; i < 10; i++) await create(RAJ, ["asha"]);
    await expect(create(RAJ, ["asha"])).rejects.toMatchObject({ code: "resource-exhausted" });
  });

  it("the nightly purge removes finished passcodes only", async () => {
    const day = 24 * 3600_000;
    await create(RAJ, ["asha"]);
    await admin.doc("pickupCodes/old").set({ expiresAtMs: Date.now() - day - 1 });
    await admin.doc("pickupCodeGuard/old").set({ updatedAtMs: Date.now() - day - 1 });
    const { purgePickupCodes } = (await import("../../functions/lib/pickupCodes.js")) as { purgePickupCodes: () => Promise<number> };
    expect(await purgePickupCodes()).toBe(2);
    expect((await admin.collection("pickupCodes").get()).docs.map((d) => d.id)).toEqual([RAJ]);
  });
});
