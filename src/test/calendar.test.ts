import { describe, it, expect } from "vitest";
import {
  academicYearFor, buildCalendarNotification, dateRangeLabel, eventDays, isForClass, isYearKey,
  istToday, normalizeEvent, occursOn, shiftYear, sortEvents, yearMonths, yearRange, type CalendarEvent,
} from "../../functions/src/calendarLogic";
import { BUS_ALERT_WORDS } from "../../functions/src/feeLogic";

describe("academic year (June → April)", () => {
  it("maps dates to the year they belong to; May already counts as the coming year", () => {
    expect(academicYearFor("2026-06-01")).toBe("2026-27");
    expect(academicYearFor("2027-04-30")).toBe("2026-27");
    expect(academicYearFor("2027-01-15")).toBe("2026-27");
    expect(academicYearFor("2027-05-10")).toBe("2027-28");
    expect(academicYearFor("2099-12-01")).toBe("2099-00");
  });

  it("lists the 11 months June → April and the date range", () => {
    expect(yearMonths("2026-27")).toEqual([
      "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12",
      "2027-01", "2027-02", "2027-03", "2027-04",
    ]);
    expect(yearRange("2026-27")).toEqual(["2026-06-01", "2027-04-30"]);
  });

  it("validates and shifts year keys", () => {
    expect(isYearKey("2026-27")).toBe(true);
    expect(isYearKey("2026-28")).toBe(false);
    expect(isYearKey("events")).toBe(false);
    expect(shiftYear("2026-27", 1)).toBe("2027-28");
    expect(shiftYear("2026-27", -1)).toBe("2025-26");
  });

  it("uses India's date near midnight", () => {
    expect(istToday(new Date("2026-12-05T19:00:00Z"))).toBe("2026-12-06");
  });
});

const base = { title: "Diwali", type: "holiday" as const, start: "2026-11-08", end: "2026-11-10", classes: [] };

describe("event validation", () => {
  it("cleans the event and keeps optional fields only when set", () => {
    const e = normalizeEvent({ ...base, title: "  Diwali ", classes: ["II", "II", " III "], remind: 1 as unknown as boolean }, "2026-27");
    expect(e).toMatchObject({ title: "Diwali", type: "holiday", start: "2026-11-08", end: "2026-11-10", classes: ["II", "III"], remind: true });
    expect("time" in e).toBe(false);
    expect("description" in e).toBe(false);
  });

  it("rejects missing titles, reversed dates, bad times and dates outside the year", () => {
    expect(() => normalizeEvent({ ...base, title: "" }, "2026-27")).toThrow(/title/);
    expect(() => normalizeEvent({ ...base, end: "2026-11-01" }, "2026-27")).toThrow(/before/);
    expect(() => normalizeEvent({ ...base, time: "25:00" }, "2026-27")).toThrow(/Time/);
    expect(() => normalizeEvent({ ...base, start: "2027-05-02", end: "2027-05-02" }, "2026-27")).toThrow(/June and April/);
  });

  it("treats an unknown type as other and a missing end as one day", () => {
    const e = normalizeEvent({ ...base, type: "party" as never, end: "" }, "2026-27");
    expect(e.type).toBe("other");
    expect(e.end).toBe(e.start);
  });
});

describe("event helpers", () => {
  const e = normalizeEvent({ ...base }, "2026-27");
  it("counts days and matches dates inside the range", () => {
    expect(eventDays(e)).toBe(3);
    expect(occursOn(e, "2026-11-09")).toBe(true);
    expect(occursOn(e, "2026-11-11")).toBe(false);
  });

  it("shows all-class events to everyone and class events only to those classes", () => {
    expect(isForClass(e, "V")).toBe(true);
    expect(isForClass({ classes: ["II"] }, "II")).toBe(true);
    expect(isForClass({ classes: ["II"] }, "III")).toBe(false);
  });

  it("sorts by date, then time, then title", () => {
    const list = [
      { title: "B", start: "2026-07-01", end: "2026-07-01", time: "10:00" },
      { title: "A", start: "2026-07-01", end: "2026-07-01" },
      { title: "C", start: "2026-06-15", end: "2026-06-15" },
    ];
    expect(sortEvents(list).map((x) => x.title)).toEqual(["C", "A", "B"]);
  });

  it("labels date ranges", () => {
    expect(dateRangeLabel(e)).toBe("Sun, 8 Nov – Tue, 10 Nov (3 days)");
    expect(dateRangeLabel({ start: "2026-12-12", end: "2026-12-12" })).toBe("Sat, 12 Dec");
  });
});

describe("calendar push text", () => {
  const ptm: CalendarEvent = normalizeEvent(
    { id: "e1", title: "Parent-Teacher Meeting", type: "ptm", start: "2026-12-12", end: "2026-12-12", time: "10:00", classes: ["II", "III"] },
    "2026-27",
  );

  it("new event: date, time and audience", () => {
    const n = buildCalendarNotification(ptm, "new");
    expect(n.title).toBe("🤝 Parent-Teacher Meeting");
    expect(n.body).toBe("Sat, 12 Dec · 10:00 AM · Class II, III");
    expect(n.data).toEqual({ type: "calendar", eventId: "e1", eventType: "ptm", start: "2026-12-12", kind: "new" });
  });

  it("holiday and reminder wording", () => {
    const h = normalizeEvent({ ...base, id: "h1" }, "2026-27");
    expect(buildCalendarNotification(h, "new").title).toBe("🏖️ Holiday: Diwali");
    expect(buildCalendarNotification(h, "new").body).toBe("Sun, 8 Nov – Tue, 10 Nov (3 days)\nSchool will be closed.");
    expect(buildCalendarNotification(h, "reminder").title).toBe("🏖️ Tomorrow is a holiday: Diwali");
    expect(buildCalendarNotification(ptm, "reminder").title).toBe("🤝 Tomorrow: Parent-Teacher Meeting");
    expect(buildCalendarNotification(ptm, "updated").title).toBe("🤝 Updated: Parent-Teacher Meeting");
  });

  it("fixed wording never contains the bus-stop words", () => {
    const h = normalizeEvent({ ...base, id: "h1" }, "2026-27");
    for (const kind of ["new", "updated", "reminder"] as const) {
      const n = buildCalendarNotification(h, kind);
      for (const w of BUS_ALERT_WORDS) expect(`${n.title} ${n.body}`.toLowerCase()).not.toContain(w);
    }
  });
});
