import { describe, expect, it } from "vitest";
import { shiftDay, summarise, percent, type AttendanceStudent } from "@/lib/attendanceService";

const s = (
  id: string,
  className: string,
  section: string,
  gender: "M" | "F" | "",
  onBus: boolean,
  scan?: "m" | "e" | "gm" | "ge",
  pickedUpBy?: string,
): AttendanceStudent => ({
  id, name: id, className, section, gender, onBus,
  ...(scan === "m" ? { morning: "08:10" } : scan === "e" ? { evening: "16:00" } : {}),
  ...(scan === "gm" ? { morning: "08:15", gateMorning: "08:15" } : {}),
  ...(scan === "ge" ? { evening: "15:45", gateEvening: "15:45", pickedUpBy } : {}),
});

describe("attendance summary", () => {
  const students = [
    s("a", "I", "A", "M", true, "m"),
    s("b", "I", "A", "F", true, "e"),   // evening-only scan still counts as present
    s("c", "I", "B", "F", true),        // on bus, not scanned → absent
    s("d", "I", "B", "M", false),       // non-bus, not scanned → included in total students & absent
    s("e", "LKG", "A", "M", false, "gm"), // non-bus gate morning scan → present + gate present
    s("f", "LKG", "A", "", true),       // no gender → only in totals
    s("g", "I", "A", "F", false, "ge", "Mother"), // non-bus gate evening pickup → present + gate present
  ];

  it("counts present, gate present, absent and total students across bus and non-bus by class and gender", () => {
    const { groups, total } = summarise(students, false);
    expect(groups.map((g) => g.className)).toEqual(["LKG", "I"]); // school order
    const one = groups.find((g) => g.className === "I")!;
    expect(one.present).toEqual({ boys: 1, girls: 2, other: 0, total: 3 });
    expect(one.gatePresent).toEqual({ boys: 0, girls: 1, other: 0, total: 1 });
    expect(one.gateMorningCount).toBe(0);
    expect(one.gateEveningCount).toBe(1);
    expect(one.absent).toEqual({ boys: 1, girls: 1, other: 0, total: 2 });
    expect(one.enrolled).toBe(5);
    expect(one.busCount).toBe(3);
    expect(one.nonBusCount).toBe(2);
    expect(one.notTracked).toBe(0);
    expect(total.present.total).toBe(4);
    expect(total.gatePresent.total).toBe(2);
    expect(total.gateMorningCount).toBe(1);
    expect(total.gateEveningCount).toBe(1);
    expect(total.absent).toEqual({ boys: 1, girls: 1, other: 1, total: 3 });
    expect(total.enrolled).toBe(7);
    expect(total.busCount).toBe(4);
    expect(total.nonBusCount).toBe(3);
  });

  it("splits by section when asked", () => {
    const { groups } = summarise(students, true);
    expect(groups.map((g) => `${g.className}-${g.section}`)).toEqual(["LKG-A", "I-A", "I-B"]);
  });

  it("handles dates and percentages", () => {
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(percent(0, 0)).toBeNull();
    expect(percent(359, 402)).toBe(89);
  });
});
