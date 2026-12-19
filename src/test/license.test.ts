import { describe, expect, it } from "vitest";
import {
  DEFAULT_GRACE_DAYS,
  LICENSE_WARN_DAYS,
  adminBanner,
  isServiceOn,
  licenseStatus,
  normalizeLicense,
  pausedCopy,
  toMillis,
  type LicenseRecord,
} from "../../functions/src/licenseLogic";
import { LEGACY_PROJECT_ID } from "../../functions/src/schoolProfileLogic";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2027, 0, 15, 6, 0, 0);

const lic = (over: Partial<LicenseRecord> = {}): LicenseRecord => ({
  ...normalizeLicense({ plan: "paid", validUntil: NOW + 100 * DAY }, "school-x"),
  ...over,
});

describe("normalizeLicense", () => {
  it("missing document: SVV never pauses, a new school is not activated", () => {
    expect(licenseStatus(normalizeLicense(null, LEGACY_PROJECT_ID), NOW).state).toBe("active");
    const s = licenseStatus(normalizeLicense(undefined, "abc-school"), NOW);
    expect(s.state).toBe("paused");
    expect(s.reason).toBe("not_activated");
  });

  it("reads Firestore-like timestamps and fills defaults", () => {
    const r = normalizeLicense({ plan: "trial", validUntil: { seconds: NOW / 1000 }, support: { phone: " 98 " } }, "x");
    expect(r.validUntilMs).toBe(NOW);
    expect(r.graceDays).toBe(DEFAULT_GRACE_DAYS);
    expect(r.paused).toBe(false);
    expect(r.support.phone).toBe("98");
  });

  it("an unknown plan counts as paid; paused must be exactly true", () => {
    const r = normalizeLicense({ plan: "gold", paused: "yes" }, "x");
    expect(r.plan).toBe("paid");
    expect(r.paused).toBe(false);
  });
});

describe("toMillis", () => {
  it("handles the common shapes", () => {
    expect(toMillis({ toMillis: () => 5 })).toBe(5);
    expect(toMillis({ _seconds: 2 })).toBe(2000);
    expect(toMillis(new Date(7))).toBe(7);
    expect(toMillis("2027-01-15T06:00:00Z")).toBe(NOW);
    expect(toMillis("nope")).toBeNull();
    expect(toMillis(undefined)).toBeNull();
  });
});

describe("licenseStatus", () => {
  it("active far from the end date", () => {
    const s = licenseStatus(lic(), NOW);
    expect(s.state).toBe("active");
    expect(s.daysLeft).toBe(100);
    expect(adminBanner(s)).toBeNull();
  });

  it("expiring inside the warning window", () => {
    const s = licenseStatus(lic({ validUntilMs: NOW + LICENSE_WARN_DAYS * DAY }), NOW);
    expect(s.state).toBe("expiring");
    expect(adminBanner(s)?.tone).toBe("warning");
    expect(adminBanner(s)?.text).toContain("30 days left");
  });

  it("grace after the end date, then paused", () => {
    const end = NOW - 2 * DAY;
    const s = licenseStatus(lic({ validUntilMs: end }), NOW);
    expect(s.state).toBe("grace");
    expect(s.daysLeft).toBe(DEFAULT_GRACE_DAYS - 2);
    expect(isServiceOn(s)).toBe(true);
    expect(adminBanner(s)?.tone).toBe("danger");

    const later = licenseStatus(lic({ validUntilMs: end }), end + DEFAULT_GRACE_DAYS * DAY);
    expect(later.state).toBe("paused");
    expect(later.reason).toBe("expired");
    expect(isServiceOn(later)).toBe(false);
    expect(pausedCopy(later).title).toBe("Subscription ended");
  });

  it("grace 0 pauses right at the end date", () => {
    expect(licenseStatus(lic({ validUntilMs: NOW, graceDays: 0 }), NOW).state).toBe("paused");
  });

  it("manual pause wins over a valid date", () => {
    const s = licenseStatus(lic({ paused: true }), NOW);
    expect(s.state).toBe("paused");
    expect(s.reason).toBe("manual");
    expect(pausedCopy(s).title).toBe("Service paused");
  });

  it("no end date = active with no banner", () => {
    const s = licenseStatus(lic({ validUntilMs: null }), NOW);
    expect(s.state).toBe("active");
    expect(s.daysLeft).toBeNull();
  });

  it("trial wording", () => {
    const s = licenseStatus(lic({ plan: "trial", validUntilMs: NOW + 3 * DAY }), NOW);
    expect(adminBanner(s)?.text).toContain("free trial");
  });
});
