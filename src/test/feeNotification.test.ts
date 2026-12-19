import { describe, it, expect, vi, beforeEach } from "vitest";
import { buildFeePaidNotification, BUS_ALERT_WORDS, FEE_NOTIFICATION_CHANNEL_ID } from "../../functions/src/feeLogic";

// ─── Message text ───────────────────────────────────────────────────────────

const bill = {
  billNumber: "10015", billDate: "2026-12-05", studentName: "Test Student",
  academicPaid: 4000, busPaid: 1000, totalPaid: 5000, balanceAmount: 12500, paymentMode: "upi",
};

describe("fee-paid notification text", () => {
  it("has the amount, split, bill number, date, mode and balance", () => {
    const n = buildFeePaidNotification(bill);
    expect(n.title).toBe("Fee Payment Successful");
    expect(n.body).toBe(
      "₹5,000 paid for Test Student (School fee ₹4,000, Bus fee ₹1,000).\n" +
      "Bill No: 10015 | Date: 05-12-2026 | Mode: UPI\n" +
      "Balance to pay: ₹12,500",
    );
    expect(n.data).toEqual({ type: "fee_payment", billNumber: "10015", amount: "5000", balance: "12500" });
  });

  it("says nothing is pending when fully paid, and handles missing fields", () => {
    const n = buildFeePaidNotification({ academicPaid: 800 }, "your child");
    expect(n.body).toBe("₹800 paid for your child (School fee ₹800).\nNo balance pending. Thank you!");
  });

  it("never uses words the app treats as a bus arrival (bus-stop sound)", () => {
    for (const b of [bill, { ...bill, balanceAmount: 0 }, { ...bill, studentName: "Arun" }]) {
      const n = buildFeePaidNotification(b);
      const text = `${n.title} ${n.body}`.toLowerCase();
      for (const word of BUS_ALERT_WORDS) expect(text).not.toContain(word);
    }
    expect(FEE_NOTIFICATION_CHANNEL_ID).toBe("fee_updates");
  });
});

// ─── The trigger, against an in-memory database (no real data, nothing sent) ─

type Doc = Record<string, unknown>;
const store = new Map<string, Doc>();
const sendEachForMulticast = vi.fn();

// The server code loads its libraries from functions/node_modules, so mock those files.
vi.mock("../../functions/node_modules/firebase-functions/lib/esm/v2/providers/firestore.mjs", () => ({
  onDocumentCreated: (_opts: unknown, handler: unknown) => handler,
}));
vi.mock("../../functions/node_modules/firebase-functions/lib/esm/v2/index.mjs", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../../functions/node_modules/firebase-admin/lib/esm/messaging/index.js", () => ({ getMessaging: () => ({ sendEachForMulticast }) }));
vi.mock("../../functions/node_modules/firebase-admin/lib/esm/firestore/index.js", () => {
  const ref = (path: string) => ({
    path,
    get: async () => snap(path),
    create: async (d: Doc) => { if (store.has(path)) throw new Error("ALREADY_EXISTS"); store.set(path, d); },
    update: async (d: Doc) => {
      const cur = { ...(store.get(path) ?? {}) };
      for (const [k, v] of Object.entries(d)) {
        if (v && typeof v === "object" && "remove" in (v as Doc)) {
          cur[k] = ((cur[k] as unknown[]) ?? []).filter((x) => !((v as { remove: unknown[] }).remove).includes(x));
        } else cur[k] = v;
      }
      store.set(path, cur);
    },
  });
  const snap = (path: string) => {
    const d = store.get(path);
    return { exists: d !== undefined, ref: ref(path), get: (f: string) => d?.[f], data: () => d };
  };
  const collection = (name: string) => ({
    doc: (id: string) => ref(`${name}/${id}`),
    where: (field: string, _op: string, value: unknown) => ({
      limit: () => ({
        get: async () => {
          const docs = [...store.keys()]
            .filter((k) => k.startsWith(name + "/") && store.get(k)![field] === value)
            .map((k) => snap(k));
          return { empty: docs.length === 0, docs };
        },
      }),
    }),
  });
  return {
    getFirestore: () => ({ collection }),
    FieldValue: { serverTimestamp: () => "now", arrayRemove: (...remove: unknown[]) => ({ remove }) },
  };
});

// School license: active unless a test pauses it.
const license = vi.hoisted(() => ({ on: true }));
vi.mock("../../functions/src/license", () => ({ serviceIsOn: async () => license.on, assertServiceOn: async () => {} }));

const { notifyParentOnFeePayment } = await import("../../functions/src/feeNotifications");
const run = notifyParentOnFeePayment as unknown as (e: unknown) => Promise<void>;
const event = (billId: string, data: Doc) => ({ params: { billId }, data: { data: () => data } });

describe("notifyParentOnFeePayment", () => {
  beforeEach(() => {
    license.on = true;
    store.clear();
    sendEachForMulticast.mockReset().mockResolvedValue({
      successCount: 1, failureCount: 1,
      responses: [{ success: true }, { success: false, error: { code: "messaging/registration-token-not-registered" } }],
    });
    store.set("students/s1", { registrationNumber: "TEST-001", studentFullName: "Test Student", parentId: "p1" });
    store.set("parents/p1", { fcmTokens: ["tokA", "tokOld"] });
  });

  it("sends once to the parent on the fee channel with the normal sound, and drops dead devices", async () => {
    await run(event("bill1", { ...bill, regNo: "TEST-001" }));
    await run(event("bill1", { ...bill, regNo: "TEST-001" })); // trigger delivered twice
    expect(sendEachForMulticast).toHaveBeenCalledTimes(1);
    const msg = sendEachForMulticast.mock.calls[0][0];
    expect(msg.tokens).toEqual(["tokA", "tokOld"]);
    expect(msg.android.notification).toEqual({ channelId: "fee_updates", defaultSound: true, tag: "fee_bill1" });
    expect(JSON.stringify(msg)).not.toMatch(/parent_bus_alert|"sound":"notification|admin_warning/);
    expect(msg.apns.payload.aps.sound).toBe("default");
    expect(msg.data).toMatchObject({ type: "fee_payment", billId: "bill1" });
    expect(store.get("parents/p1")!.fcmTokens).toEqual(["tokA"]);
    expect(store.get("feeBillNotices/bill1")).toMatchObject({ status: "sent", sent: 1, failed: 1 });
  });

  it("skips quietly when the student has no parent or no app installed", async () => {
    store.set("students/s2", { registrationNumber: "TEST-002" });
    await run(event("bill2", { ...bill, regNo: "TEST-002" }));
    store.set("parents/p1", { fcmTokens: [] });
    await run(event("bill3", { ...bill, regNo: "TEST-001" }));
    expect(sendEachForMulticast).not.toHaveBeenCalled();
    expect(store.get("feeBillNotices/bill2")).toMatchObject({ status: "skipped", reason: "no parent linked" });
    expect(store.get("feeBillNotices/bill3")).toMatchObject({ status: "skipped", reason: "parent has no app devices" });
  });

  it("sends nothing while the school is paused", async () => {
    license.on = false;
    await run(event("bill4", { ...bill, regNo: "TEST-001" }));
    expect(sendEachForMulticast).not.toHaveBeenCalled();
    expect(store.get("feeBillNotices/bill4")).toBeUndefined();
  });
});
