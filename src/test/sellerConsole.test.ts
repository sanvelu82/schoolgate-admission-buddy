import { describe, expect, it, vi } from "vitest";
import {
  addMonthsIst,
  dashboardCounts,
  dateInputToEndMs,
  endOfDayIst,
  extendedEndMs,
  msToDateInput,
  planLicenseChange,
  sortForDashboard,
  statusFor,
  statusLabel,
  trialEndMs,
} from "../../seller-console/src/lib/consoleLogic";
import { FirestoreRest, decodeFields, encodeFields, encodeValue } from "../../seller-console/src/lib/firestoreRest";
import { normalizeLicense } from "../../functions/src/licenseLogic";

const DAY = 86_400_000;
// 15 Jan 2027, 10:00 India time
const NOW = Date.UTC(2027, 0, 15, 4, 30);

describe("plan dates (India time)", () => {
  it("end of day is 23:59:59.999 IST", () => {
    expect(new Date(endOfDayIst(NOW)).toISOString()).toBe("2027-01-15T18:29:59.999Z");
    // 1 a.m. IST on the 16th is still the 16th in India although UTC says the 15th
    expect(msToDateInput(Date.UTC(2027, 0, 15, 19, 30))).toBe("2027-01-16");
  });

  it("30-day trial ends on 14 Feb", () => {
    expect(msToDateInput(trialEndMs(NOW, 30))).toBe("2027-02-14");
  });

  it("adding months clamps to the month's last day", () => {
    expect(msToDateInput(addMonthsIst(dateInputToEndMs("2027-01-31")!, 1))).toBe("2027-02-28");
    expect(msToDateInput(addMonthsIst(dateInputToEndMs("2028-01-31")!, 1))).toBe("2028-02-29");
    expect(msToDateInput(addMonthsIst(dateInputToEndMs("2027-11-30")!, 3))).toBe("2028-02-29");
  });

  it("renewing early adds to the current end date; after expiry it starts today", () => {
    const end = dateInputToEndMs("2027-03-31")!;
    expect(msToDateInput(extendedEndMs(end, NOW, 12))).toBe("2028-03-31");
    expect(msToDateInput(extendedEndMs(NOW - 10 * DAY, NOW, 6))).toBe("2027-07-15");
    expect(msToDateInput(extendedEndMs(null, NOW, 1))).toBe("2027-02-15");
  });

  it("date input parsing rejects impossible dates", () => {
    expect(dateInputToEndMs("2027-02-30")).toBeNull();
    expect(dateInputToEndMs("31/03/2027")).toBeNull();
    expect(msToDateInput(dateInputToEndMs("2027-03-31")!)).toBe("2027-03-31");
  });
});

describe("dashboard", () => {
  const school = (projectId: string, raw: Record<string, unknown> | null) => ({ projectId, license: normalizeLicense(raw, projectId) });
  const rows = [
    school("far", { plan: "paid", validUntil: NOW + 200 * DAY }),
    school("trial", { plan: "trial", validUntil: NOW + 10 * DAY }),
    school("grace", { plan: "paid", validUntil: NOW - 2 * DAY }),
    school("stopped", { plan: "paid", validUntil: NOW + 50 * DAY, paused: true }),
    school("new", null),
  ];

  it("counts running, trials, ending soon and paused", () => {
    expect(dashboardCounts(rows, NOW)).toEqual({ total: 5, running: 3, trials: 1, endingSoon: 2, paused: 2 });
  });

  it("puts schools that need attention first", () => {
    expect(sortForDashboard(rows, NOW).map((r) => r.projectId)).toEqual(["grace", "trial", "stopped", "new", "far"]);
  });

  it("status pills", () => {
    const label = (projectId: string) => statusLabel(statusFor(rows.find((r) => r.projectId === projectId)!.license, NOW));
    expect(label("far")).toEqual({ label: "Active", tone: "green" });
    expect(label("trial")).toEqual({ label: "Ending soon", tone: "amber" });
    expect(label("grace").label).toBe("Grace period");
    expect(label("stopped").label).toBe("Paused");
    expect(label("new").label).toBe("Not activated");
    expect(statusLabel(statusFor(normalizeLicense(null, "agenticai-recuitment"), NOW)).label).toBe("Own school");
  });
});

describe("Firestore REST values", () => {
  it("round-trips the license shape", () => {
    const data = {
      plan: "paid",
      validUntil: new Date("2027-03-31T18:29:59.999Z"),
      graceDays: 7,
      paused: false,
      support: { name: "Danube", phone: "+91 90000 00000" },
      tags: ["a", 1.5],
      nothing: null,
    };
    const fields = encodeFields(data);
    expect(fields.validUntil).toEqual({ timestampValue: "2027-03-31T18:29:59.999Z" });
    expect(fields.graceDays).toEqual({ integerValue: "7" });
    expect(encodeValue(1.5)).toEqual({ doubleValue: 1.5 });
    expect(decodeFields(fields)).toEqual(data);
    // The real license parser reads it back the same
    expect(normalizeLicense(decodeFields(fields), "x").validUntilMs).toBe(data.validUntil.getTime());
  });

  it("setFields only touches the given fields and sends the token", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 200 }));
    const rest = new FirestoreRest("abc-school", () => "tok", fetcher as unknown as typeof fetch);
    await rest.setFields("license/current", { paused: true, pauseReason: "unpaid" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://firestore.googleapis.com/v1/projects/abc-school/databases/(default)/documents/license/current" +
        "?updateMask.fieldPaths=paused&updateMask.fieldPaths=pauseReason",
    );
    expect(init.method).toBe("PATCH");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("missing document → null; no permission → clear message", async () => {
    const notFound = new FirestoreRest("p", () => "t", (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch);
    expect(await notFound.getDoc("license/current")).toBeNull();
    const denied = new FirestoreRest(
      "p",
      () => "t",
      (async () => new Response(JSON.stringify({ error: { message: "denied" } }), { status: 403 })) as unknown as typeof fetch,
    );
    await expect(denied.getDoc("license/current")).rejects.toThrow(/owns this Firebase project/);
  });
});

describe("planLicenseChange", () => {
  const fresh = normalizeLicense(null, "abc"); // not activated
  const pay = { amount: 25000, reference: "UTR123", paidOnMs: NOW, note: "" };

  it("trial: activates for N days and clears a pause", () => {
    const c = planLicenseChange({ ...fresh, paused: true, pauseReason: "x" }, { kind: "trial", days: 30 }, NOW);
    expect(c.fields.plan).toBe("trial");
    expect(msToDateInput(c.fields.validUntilMs!)).toBe("2027-02-14");
    expect(c.fields.paused).toBe(false);
    expect(c.events[0].type).toBe("trial_started");
    expect(() => planLicenseChange(fresh, { kind: "trial", days: 0 }, NOW)).toThrow();
  });

  it("paid after a trial counts from today, not from the trial end", () => {
    const trial = { ...fresh, plan: "trial" as const, validUntilMs: NOW + 20 * DAY };
    const c = planLicenseChange(trial, { kind: "extend", months: 12, endDateMs: null, payment: pay }, NOW);
    expect(c.fields.plan).toBe("paid");
    expect(msToDateInput(c.fields.validUntilMs!)).toBe("2028-01-15");
    expect(c.events.map((e) => e.type)).toEqual(["payment", "plan_extended"]);
    expect(c.events[0]).toMatchObject({ amount: 25000, reference: "UTR123" });
  });

  it("renewal adds to the current paid end date; a custom date wins", () => {
    const paid = { ...fresh, plan: "paid" as const, validUntilMs: dateInputToEndMs("2027-03-31") };
    const renewed = planLicenseChange(paid, { kind: "extend", months: 6, endDateMs: null, payment: null }, NOW);
    expect(msToDateInput(renewed.fields.validUntilMs!)).toBe("2027-09-30");
    const custom = planLicenseChange(paid, { kind: "extend", months: null, endDateMs: dateInputToEndMs("2027-06-01"), payment: null }, NOW);
    expect(msToDateInput(custom.fields.validUntilMs!)).toBe("2027-06-01");
    expect(() => planLicenseChange(paid, { kind: "extend", months: null, endDateMs: NOW - DAY, payment: null }, NOW)).toThrow();
  });

  it("extending keeps a manual pause until Resume", () => {
    const paused = { ...fresh, plan: "paid" as const, validUntilMs: NOW + DAY, paused: true, pauseReason: "dispute" };
    expect(planLicenseChange(paused, { kind: "extend", months: 1, endDateMs: null, payment: null }, NOW).fields.paused).toBe(true);
  });

  it("pause needs a reason; resume clears it", () => {
    const paid = { ...fresh, plan: "paid" as const, validUntilMs: NOW + 99 * DAY };
    expect(() => planLicenseChange(paid, { kind: "pause", reason: "  " }, NOW)).toThrow();
    const p = planLicenseChange(paid, { kind: "pause", reason: "Unpaid" }, NOW);
    expect(p.fields).toMatchObject({ paused: true, pauseReason: "Unpaid" });
    const r = planLicenseChange({ ...paid, ...p.fields }, { kind: "resume" }, NOW);
    expect(r.fields).toMatchObject({ paused: false, pauseReason: "" });
  });

  it("payment alone changes no dates", () => {
    const paid = { ...fresh, plan: "paid" as const, validUntilMs: NOW + 99 * DAY };
    const c = planLicenseChange(paid, { kind: "payment", payment: pay }, NOW);
    expect(c.fields.validUntilMs).toBe(paid.validUntilMs);
    expect(() => planLicenseChange(paid, { kind: "payment", payment: { ...pay, amount: 0 } }, NOW)).toThrow();
  });
});
