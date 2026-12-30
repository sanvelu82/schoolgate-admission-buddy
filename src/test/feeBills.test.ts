import { describe, it, expect, vi, beforeEach } from "vitest";
import * as web from "@/lib/feeBillLogic";
import * as server from "../../functions/src/feeLogic";

// ─── In-memory Firestore stand-in for saveFeeBill (no real data touched) ────

type Doc = Record<string, unknown>;
const store = new Map<string, Doc>(); // key: "collection/id"
let autoId = 0;

vi.mock("@/lib/firebase", () => ({ db: {}, cloudFunctions: {} }));
vi.mock("firebase/functions", () => ({ httpsCallable: vi.fn() }));
vi.mock("firebase/firestore", () => {
  type Ref = { coll: string; id: string; path: string };
  const snap = (ref: Ref) => {
    const data = store.get(ref.path);
    return { id: ref.id, exists: () => data !== undefined, data: () => data };
  };
  // Run transactions one after another, like Firestore does for conflicting ones.
  let chain: Promise<unknown> = Promise.resolve();
  return {
    collection: (_db: unknown, name: string) => ({ coll: name }),
    doc: (a: { coll?: string }, coll?: string, id?: string) => {
      if (coll) return { coll, id, path: `${coll}/${id}` };
      const newId = `auto${++autoId}`;
      return { coll: a.coll, id: newId, path: `${a.coll}/${newId}` };
    },
    where: (field: string, op: string, value: unknown) => ({ field, op, value }),
    limit: (n: number) => ({ limit: n }),
    orderBy: () => ({}),
    query: (c: { coll: string }, ...parts: { field?: string; op?: string; value?: unknown }[]) => ({ coll: c.coll, filters: parts.filter((p) => p.field) }),
    getDoc: async (ref: Ref) => snap(ref),
    getDocs: async (q: { coll: string; filters: { field: string; op: string; value: unknown }[] }) => {
      const docs = [...store.entries()]
        .filter(([k]) => k.startsWith(q.coll + "/"))
        .filter(([, d]) =>
          q.filters.every((f) => (f.op === "in" ? (f.value as unknown[]).includes(d[f.field]) : d[f.field] === f.value)),
        )
        .map(([k, d]) => ({ id: k.split("/")[1], data: () => d }));
      return { empty: docs.length === 0, docs };
    },
    serverTimestamp: () => ({ toMillis: () => Date.now() }),
    addDoc: vi.fn(),
    updateDoc: vi.fn(),
    onSnapshot: vi.fn(),
    runTransaction: (_db: unknown, fn: (tx: unknown) => Promise<unknown>) => {
      const run = chain.then(async () => {
        const writes: [string, Doc][] = [];
        const tx = {
          get: async (ref: Ref) => snap(ref),
          set: (ref: Ref, data: Doc) => { writes.push([ref.path, data]); },
        };
        const result = await fn(tx);
        writes.forEach(([p, d]) => store.set(p, d)); // commit only on success
        return result;
      });
      chain = run.catch(() => undefined);
      return run;
    },
  };
});

const { saveFeeBill, checkBillNumberExists, DuplicateBillNumberError, getSuggestedBillNumber } = await import("@/lib/feeService");

const billData = (billNumber: string) => ({
  billDate: "2026-12-01",
  billNumber,
  regNo: "TEST-001",
  studentName: "Test Student",
  className: "5",
  section: "A",
  academicDue: 10000,
  busDue: 2000,
  academicPaid: 1000,
  busPaid: 500,
  totalPaid: 1500,
  totalDue: 12000,
  balanceAmount: 10500,
  paymentMode: "cash" as const,
  notes: "",
});

const billCount = () => [...store.keys()].filter((k) => k.startsWith("feeBills/")).length;

describe("saveFeeBill (duplicate protection)", () => {
  beforeEach(() => store.clear());

  it("saves only one bill when Pay is sent twice with the same attempt key", async () => {
    const key = web.newPaymentAttemptKey();
    const [a, b] = await Promise.all([saveFeeBill(billData("5001"), key), saveFeeBill(billData("5001"), key)]);
    expect(billCount()).toBe(1);
    expect(a.id).toBe(key);
    expect(b.id).toBe(key);
    expect([a.alreadySaved, b.alreadySaved].sort()).toEqual([false, true]);
  });

  it("rejects a second bill with the same number even from a different attempt", async () => {
    await saveFeeBill(billData("5002"), web.newPaymentAttemptKey());
    await expect(saveFeeBill(billData("BL-05002"), web.newPaymentAttemptKey())).rejects.toBeInstanceOf(DuplicateBillNumberError);
    expect(billCount()).toBe(1);
  });

  it("checkBillNumberExists sees reserved numbers and older numeric bill numbers", async () => {
    await saveFeeBill(billData("5003"), web.newPaymentAttemptKey());
    expect(await checkBillNumberExists("5003")).toBe(true);
    store.set("feeBills/legacy1", { billNumber: 4100 });
    expect(await checkBillNumberExists("4100")).toBe(true);
    expect(await checkBillNumberExists("9999")).toBe(false);
  });
});

describe("automatic bill numbers (start 10015)", () => {
  beforeEach(() => store.clear());
  const auto = (used: Set<string> = new Set()) =>
    saveFeeBill(billData("ignored"), web.newPaymentAttemptKey(), { autoNumber: true, usedBillNumberKeys: used });
  const numbers = () =>
    [...store.entries()].filter(([k]) => k.startsWith("feeBills/")).map(([, d]) => String(d.billNumber)).sort();

  it("starts at 10015 and counts up", async () => {
    expect(await getSuggestedBillNumber(new Set())).toBe(10015);
    expect((await auto()).billNumber).toBe("10015");
    expect((await auto()).billNumber).toBe("10016");
    expect(await getSuggestedBillNumber(new Set())).toBe(10017);
    expect(await checkBillNumberExists("BL-10016")).toBe(true);
  });

  it("skips numbers staff already typed, and a typed old number never moves the counter back", async () => {
    await auto(); // 10015
    await saveFeeBill(billData("10016"), web.newPaymentAttemptKey()); // typed: next auto number
    await saveFeeBill(billData("512"), web.newPaymentAttemptKey()); // typed: old paper bill
    expect((await auto()).billNumber).toBe("10017");
    expect(numbers()).toEqual(["10015", "10016", "10017", "512"]);
  });

  it("skips numbers of older bills that have no reservation", async () => {
    store.set("feeBills/legacy", { billNumber: 10015 });
    const used = web.usedBillNumberKeys([{ billNumber: 10015 }]);
    expect(await getSuggestedBillNumber(used)).toBe(10016);
    expect((await auto(used)).billNumber).toBe("10016");
  });

  it("two people paying at the same time get different numbers", async () => {
    const [a, b] = await Promise.all([auto(), auto()]);
    expect(new Set([a.billNumber, b.billNumber])).toEqual(new Set(["10015", "10016"]));
    expect(billCount()).toBe(2);
  });

  it("a retried auto-numbered attempt returns the first bill and number", async () => {
    const key = web.newPaymentAttemptKey();
    const first = await saveFeeBill(billData("x"), key, { autoNumber: true });
    const again = await saveFeeBill(billData("x"), key, { autoNumber: true });
    expect(again).toEqual({ id: key, alreadySaved: true, billNumber: first.billNumber });
    expect(billCount()).toBe(1);
  });

  it("continues from a stored counter above 10015", async () => {
    store.set("feeBillCounters/autoBillNumber", { nextNumber: 10100 });
    expect((await auto()).billNumber).toBe("10100");
  });
});

describe("bill number helpers", () => {
  it("autoBillNumberFloor never goes below 10015", () => {
    expect(web.autoBillNumberFloor(undefined)).toBe(10015);
    expect(web.autoBillNumberFloor(4000)).toBe(10015);
    expect(web.autoBillNumberFloor("abc")).toBe(10015);
    expect(web.autoBillNumberFloor(10020)).toBe(10020);
  });

  it("nextFreeBillNumber skips used numbers in any written form", () => {
    const used = web.usedBillNumberKeys([{ billNumber: "10015" }, { billNumber: "BL-10016" }, { billNumber: 10018 }]);
    expect(web.nextFreeBillNumber(10015, used)).toBe(10017);
    expect(web.nextFreeBillNumber(10018, used)).toBe(10019);
  });

  it("billNumberMatches finds exact and partial bill numbers", () => {
    expect(web.billNumberMatches("10015", "BL-10015")).toBe(true);
    expect(web.billNumberMatches(10015, "bl10015")).toBe(true);
    expect(web.billNumberMatches("10015", "1001")).toBe(true);
    expect(web.billNumberMatches("0412", "412")).toBe(true);
    expect(web.billNumberMatches("10015", "10016")).toBe(false);
    expect(web.billNumberMatches(undefined, "1")).toBe(false);
    expect(web.billNumberMatches("10015", "  ")).toBe(false);
  });
});

// ─── Pure logic ─────────────────────────────────────────────────────────────

describe("billNumberKey", () => {
  const inputs = ["412", "0412", "BL-0412", "bl412", " 412 ", "A/12", "0", "", "  ", null, undefined, 4000, "INV 7"];
  it("website and Cloud Functions produce the same keys", () => {
    for (const v of inputs) expect(web.billNumberKey(v)).toBe(server.billNumberKey(v));
  });
  it("treats padded and prefixed forms as the same number", () => {
    expect(web.billNumberKey("BL-0412")).toBe("n_412");
    expect(web.billNumberKey("0")).toBe("n_0");
    expect(web.billNumberKey("")).toBeNull();
  });
});

describe("balance recalculation after edit / delete", () => {
  const fees = { academicFee: 10000, busFee: 3000 };
  // Build bills exactly as the Pay screen does: due = fee − earlier payments.
  const makeBills = (payments: [number, number][]) => {
    let ac = 0;
    let bus = 0;
    return payments.map(([a, b], i) => {
      const academicDue = Math.max(0, fees.academicFee - ac);
      const busDue = Math.max(0, fees.busFee - bus);
      ac += a;
      bus += b;
      return {
        id: `b${i}`, createdAtMs: 1000 * (i + 1), academicPaid: a, busPaid: b,
        academicDue, busDue, totalDue: academicDue + busDue, balanceAmount: Math.max(0, academicDue + busDue - a - b),
      };
    });
  };

  it("edit: later bills match bills created with the corrected amount", () => {
    const before = makeBills([[2000, 1000], [3000, 0], [1000, 500]]);
    const after = before.map((b) => (b.id === "b0" ? { ...b, academicPaid: 4000 } : b));
    const target = before[0];
    const snaps = server.recalcBillsFrom(after, target, server.duesBefore(target, before, fees));
    const expected = makeBills([[4000, 1000], [3000, 0], [1000, 500]]);
    for (const e of expected) {
      expect(snaps.find((s) => s.id === e.id)).toMatchObject({
        academicDue: e.academicDue, busDue: e.busDue, totalDue: e.totalDue, balanceAmount: e.balanceAmount,
      });
    }
    // Final outstanding = fee − all payments (what the app shows)
    expect(snaps[snaps.length - 1].balanceAmount).toBe(13000 - (4000 + 1000 + 3000 + 1000 + 500));
  });

  it("delete: later bills match bills created without the deleted one; earlier bills untouched", () => {
    const before = makeBills([[2000, 1000], [3000, 0], [1000, 500]]);
    const target = before[1];
    const after = before.filter((b) => b.id !== "b1");
    const snaps = server.recalcBillsFrom(after, target, server.duesBefore(target, before, fees));
    expect(snaps.map((s) => s.id)).toEqual(["b2"]);
    const expected = makeBills([[2000, 1000], [1000, 500]])[1];
    expect(snaps[0]).toMatchObject({ academicDue: expected.academicDue, busDue: expected.busDue, balanceAmount: expected.balanceAmount });
    expect(server.onlyChanged(snaps, before).map((s) => s.id)).toEqual(["b2"]);
  });

  it("rebuilds missing stored dues from the student's fee", () => {
    const before = makeBills([[2000, 1000], [3000, 0]]).map((b) => ({ ...b, academicDue: undefined, busDue: undefined }));
    expect(server.duesBefore(before[1], before, fees)).toEqual({ academicDue: 8000, busDue: 2000 });
  });

  it("website and server split fees the same way as the app", () => {
    const student = { finalFee: 25000, vanFee: 5000 };
    expect(web.studentFeeSplit(student)).toEqual({ academicFee: 20000, busFee: 5000 });
    expect(server.studentFeeSplit(student)).toEqual(web.studentFeeSplit(student));
    expect(web.studentFeeSplit({ totalFee: 1000, vanFee: 3000 })).toEqual({ academicFee: 0, busFee: 3000 });
    // Old balance is collected as academic, on the website and on the server alike.
    const withOld = { finalFee: 12000, vanFee: 2000, oldBalance: "1500" };
    expect(web.studentFeeSplit(withOld)).toEqual({ academicFee: 11500, busFee: 2000 });
    expect(server.studentFeeSplit(withOld)).toEqual(web.studentFeeSplit(withOld));
    expect(web.studentFeeSplit({ finalFee: 12000, vanFee: 2000, oldBalance: -50 })).toEqual({ academicFee: 10000, busFee: 2000 });
    expect(web.sumPaid([{ academicPaid: 100, busPaid: "50" }, { academicPaid: "x" }])).toEqual({ academic: 100, bus: 50 });
  });
});

describe("validateBillEdit", () => {
  const ok = { billNumber: "5001", billDate: "2026-12-01", academicPaid: 1000, busPaid: "250", paymentMode: "upi", notes: " hi " };
  it("normalises valid input and derives totalPaid", () => {
    expect(server.validateBillEdit(ok)).toEqual({ ...ok, busPaid: 250, totalPaid: 1250, notes: "hi" });
  });
  it.each([
    [{ academicPaid: -1 }, /Academic paid/],
    [{ academicPaid: 0, busPaid: 0 }, /Delete the bill/],
    [{ billDate: "01/12/2026" }, /Bill date/],
    [{ paymentMode: "cheque" }, /payment mode/],
    [{ billNumber: "  " }, /Bill number/],
  ])("rejects %o", (patch, msg) => {
    expect(() => server.validateBillEdit({ ...ok, ...patch })).toThrow(msg);
  });
});

describe("OTP helpers", () => {
  it("generates 6-digit codes and verifies only the right one", () => {
    const otp = server.generateOtp();
    expect(otp).toMatch(/^\d{6}$/);
    const hash = server.hashOtp(otp, "salt");
    expect(hash).not.toContain(otp);
    expect(server.otpMatches(otp, "salt", hash)).toBe(true);
    expect(server.otpMatches(otp === "000000" ? "000001" : "000000", "salt", hash)).toBe(false);
    expect(server.otpMatches(otp, "other-salt", hash)).toBe(false);
    expect(server.otpMatches("12345", "salt", hash)).toBe(false);
  });

  it("limits resends: 30 s cooldown and 5 per 15 minutes", () => {
    const t0 = 1_000_000;
    expect(server.checkOtpSendRate([], t0).ok).toBe(true);
    expect(server.checkOtpSendRate([t0], t0 + 10_000)).toMatchObject({ ok: false, message: expect.stringMatching(/wait 20s/) });
    const five = [0, 1, 2, 3, 4].map((i) => t0 + i * 40_000);
    expect(server.checkOtpSendRate(five, t0 + 200_000)).toMatchObject({ ok: false, message: expect.stringMatching(/Too many/) });
    expect(server.checkOtpSendRate(five, t0 + 15 * 60_000 + 1).ok).toBe(true);
  });
});

describe("validateFeePayment", () => {
  it("allows payments within remaining academic and bus balances", () => {
    expect(
      web.validateFeePayment({
        academicPaid: 5000,
        busPaid: 1000,
        academicBalance: 5000,
        busBalance: 2000,
      }),
    ).toEqual({ ok: true });
  });

  it("blocks paying more than remaining academic or bus balance", () => {
    const res = web.validateFeePayment({
      academicPaid: 6000,
      busPaid: 0,
      academicBalance: 5000,
      busBalance: 2000,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.academicError).toContain("5,000");
      expect(res.busError).toBeUndefined();
    }

    const busOver = web.validateFeePayment({
      academicPaid: 1000,
      busPaid: 2500,
      academicBalance: 5000,
      busBalance: 2000,
    });
    expect(busOver.ok).toBe(false);
    if (!busOver.ok) {
      expect(busOver.busError).toContain("2,000");
    }
  });

  it("rejects zero total unless allowZeroTotal is true, and rejects negative amounts", () => {
    expect(
      web.validateFeePayment({ academicPaid: 0, busPaid: 0, academicBalance: 5000, busBalance: 2000 }).ok,
    ).toBe(false);
    expect(
      web.validateFeePayment({ academicPaid: 0, busPaid: 0, academicBalance: 5000, busBalance: 2000, allowZeroTotal: true }),
    ).toEqual({ ok: true });
    expect(
      web.validateFeePayment({ academicPaid: -100, busPaid: 0, academicBalance: 5000, busBalance: 2000 }).ok,
    ).toBe(false);
  });
});
