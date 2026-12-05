import { describe, it, expect } from "vitest";
import {
  audienceLabel, buildAnnouncementNotification, busKey, parseAnnouncement,
} from "../../functions/src/announcementLogic";

const base = { title: " Bus delayed ", message: " Bus 3 is running late. ", category: "transport" };

describe("announcement input", () => {
  it("trims text and keeps the category", () => {
    const a = parseAnnouncement({ ...base, audience: { kind: "school" }, sentBy: "Admin" });
    expect(a).toMatchObject({ title: "Bus delayed", message: "Bus 3 is running late.", category: "transport", audience: { kind: "school" } });
  });

  it("falls back to general for an unknown category", () => {
    expect(parseAnnouncement({ ...base, category: "party", audience: { kind: "school" } }).category).toBe("general");
  });

  it("keeps sections only when exactly one class is chosen", () => {
    expect(parseAnnouncement({ ...base, audience: { kind: "classes", classes: ["II"], sections: ["A", "B"] } }).audience)
      .toEqual({ kind: "classes", classes: ["II"], sections: ["A", "B"] });
    expect(parseAnnouncement({ ...base, audience: { kind: "classes", classes: ["II", "III"], sections: ["A"] } }).audience)
      .toEqual({ kind: "classes", classes: ["II", "III"] });
  });

  it("dedupes targets and drops unknown staff roles", () => {
    expect(parseAnnouncement({ ...base, audience: { kind: "stop", stopIds: ["s1", "s1", " s2 "] } }).audience)
      .toMatchObject({ kind: "stop", stopIds: ["s1", "s2"] });
    expect(parseAnnouncement({ ...base, audience: { kind: "staff", roles: ["driver", "support", "transport_admin"] } }).audience)
      .toEqual({ kind: "staff", roles: ["driver", "transport_admin"] });
    // no valid role = all staff who use the app
    expect(parseAnnouncement({ ...base, audience: { kind: "staff", roles: [] } }).audience)
      .toEqual({ kind: "staff", roles: ["teacher", "principal", "driver", "transport_admin"] });
  });

  it("rejects missing text and empty audiences", () => {
    expect(() => parseAnnouncement({ ...base, title: "", audience: { kind: "school" } })).toThrow(/title/);
    expect(() => parseAnnouncement({ ...base, message: "", audience: { kind: "school" } })).toThrow(/message/);
    expect(() => parseAnnouncement({ ...base, audience: { kind: "bus", buses: [] } })).toThrow(/bus/);
    expect(() => parseAnnouncement({ ...base, audience: { kind: "students" } })).toThrow(/student/);
    expect(() => parseAnnouncement({ ...base, audience: { kind: "nobody" } })).toThrow(/Choose who/);
  });
});

describe("audience labels", () => {
  it("describes each audience", () => {
    expect(audienceLabel({ kind: "school" })).toBe("Whole school");
    expect(audienceLabel({ kind: "classes", classes: ["II"], sections: ["A", "B"] })).toBe("Class II A, B");
    expect(audienceLabel({ kind: "classes", classes: ["LKG", "UKG"] })).toBe("Class LKG, UKG");
    expect(audienceLabel({ kind: "students", studentIds: ["1", "2", "3", "4"], names: ["Asha", "Ravi", "Meena", "Arun"] }))
      .toBe("Asha, Ravi, Meena +1 more");
    expect(audienceLabel({ kind: "bus", buses: ["TN23AB1234"] })).toBe("Bus TN23AB1234");
    expect(audienceLabel({ kind: "staff", roles: ["teacher", "principal", "driver", "transport_admin"] })).toBe("All staff");
    expect(audienceLabel({ kind: "staff", roles: ["driver", "transport_admin"] })).toBe("Drivers, Transport admins");
    expect(audienceLabel({ kind: "staff", roles: ["principal"] })).toBe("Principal");
  });
});

describe("announcement push", () => {
  it("prefixes the category emoji and routes by type", () => {
    const n = buildAnnouncementNotification({ title: "School closed", message: "Heavy rain.", category: "urgent" }, "a1");
    expect(n.title).toBe("⚠️ School closed");
    expect(n.body).toBe("Heavy rain.");
    expect(n.data).toEqual({ type: "announcement", announcementId: "a1", category: "urgent" });
  });

  it("normalises bus numbers", () => {
    expect(busKey("tn 23 ab-1234")).toBe("TN23AB1234");
  });
});
