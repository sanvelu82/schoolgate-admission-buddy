import { describe, expect, it } from "vitest";
import {
  BLANK_PROFILE,
  LEGACY_PROJECT_ID,
  LEGACY_SVV_PROFILE,
  cleanIdPrefix,
  defaultProfileFor,
  formatId,
  maskEmail,
  normalizeSchoolProfile,
  parentIdPrefix,
  parseIdSerial,
  routeIdPrefix,
  schoolInitials,
  staffIdPrefix,
  stopIdPrefix,
  validateSchoolProfile,
} from "../../functions/src/schoolProfileLogic";

describe("defaultProfileFor", () => {
  it("keeps the SVV values only for SVV's own project", () => {
    expect(defaultProfileFor(LEGACY_PROJECT_ID)).toBe(LEGACY_SVV_PROFILE);
    expect(defaultProfileFor("abc-school-prod")).toBe(BLANK_PROFILE);
    expect(defaultProfileFor(undefined)).toBe(BLANK_PROFILE);
  });

  it("SVV fallback matches what the code used to hard-code", () => {
    const p = LEGACY_SVV_PROFILE;
    expect(p.idPrefix).toBe("SVV");
    expect(p.schoolStopId).toBe("SVVSP035");
    expect(p.location).toEqual({ lat: 12.325779, lng: 78.046003 });
    expect(p.campusRadiusMeters).toBe(400);
  });
});

describe("normalizeSchoolProfile", () => {
  it("returns the project default when the document is missing", () => {
    expect(normalizeSchoolProfile(undefined, LEGACY_PROJECT_ID)).toEqual(LEGACY_SVV_PROFILE);
    expect(normalizeSchoolProfile(null, "other")).toEqual(BLANK_PROFILE);
  });

  it("stored values win; bad values fall back", () => {
    const p = normalizeSchoolProfile(
      {
        name: "  ABC Matric School ",
        shortName: "ABC",
        idPrefix: "abc-1",
        location: { lat: "11.5", lng: 77.2 },
        campusRadiusMeters: 99999,
        contactEmail: "",
      },
      "abc",
    );
    expect(p.name).toBe("ABC Matric School");
    expect(p.idPrefix).toBe("ABC1");
    expect(p.location).toEqual({ lat: 11.5, lng: 77.2 });
    expect(p.campusRadiusMeters).toBe(BLANK_PROFILE.campusRadiusMeters);
    expect(p.contactEmail).toBe("");
    expect(p.tagline).toBe(BLANK_PROFILE.tagline);
  });

  it("an invalid prefix keeps the default", () => {
    expect(normalizeSchoolProfile({ idPrefix: "A" }, LEGACY_PROJECT_ID).idPrefix).toBe("SVV");
  });

  it("location can be cleared with null", () => {
    expect(normalizeSchoolProfile({ location: null }, LEGACY_PROJECT_ID).location).toBeNull();
    expect(normalizeSchoolProfile({ location: { lat: 200, lng: 1 } }, LEGACY_PROJECT_ID).location).toEqual(
      LEGACY_SVV_PROFILE.location,
    );
  });
});

describe("validateSchoolProfile", () => {
  it("accepts the SVV profile", () => {
    expect(validateSchoolProfile(LEGACY_SVV_PROFILE)).toEqual([]);
  });

  it("reports missing name, bad prefix and bad email", () => {
    const errors = validateSchoolProfile({ ...BLANK_PROFILE, name: " ", idPrefix: "X", contactEmail: "nope" });
    expect(errors).toHaveLength(3);
  });
});

describe("generated IDs", () => {
  it("builds the same IDs SVV always had", () => {
    expect(parentIdPrefix("SVV")).toBe("SVVP");
    expect(stopIdPrefix("SVV")).toBe("SVVSP");
    expect(routeIdPrefix("SVV")).toBe("SVVR");
    expect(staffIdPrefix("SVV", "teacher")).toBe("SVVF");
    expect(staffIdPrefix("SVV", "support")).toBe("SVVF");
    expect(staffIdPrefix("SVV", "transport_admin")).toBe("SVVT");
    expect(staffIdPrefix("SVV", "driver")).toBe("SVVD");
    expect(staffIdPrefix("SVV", "admin")).toBe("SVVS");
    expect(formatId("SVVP", 42, 4)).toBe("SVVP0042");
  });

  it("parses serials only for the matching prefix", () => {
    expect(parseIdSerial("svvp0042", "SVVP")).toBe(42);
    expect(parseIdSerial("SVVP00A1", "SVVP")).toBe(0);
    expect(parseIdSerial("ABCP0042", "SVVP")).toBe(0);
    expect(parseIdSerial(17, "SVVP")).toBe(0);
  });

  it("cleanIdPrefix keeps letters and digits only", () => {
    expect(cleanIdPrefix(" a.b c-123456 ")).toBe("ABC123");
  });
});

describe("helpers", () => {
  it("masks email", () => {
    expect(maskEmail("svvhitech2014@gmail.com")).toBe("svvh…@gmail.com");
    expect(maskEmail("ab@x.in")).toBe("a…@x.in");
    expect(maskEmail("bad")).toBe("the school email");
  });

  it("initials", () => {
    expect(schoolInitials("Sri Vinayaga Vidyalaya")).toBe("SV");
    expect(schoolInitials("Bharathi")).toBe("BH");
  });
});
