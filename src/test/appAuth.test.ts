import { describe, expect, it } from "vitest";
import {
  EMPTY_GUARD,
  HARD_LOCK_AFTER_LOCKOUTS,
  IP_MAX_FAILS,
  LOCK_MS,
  MAX_FAILS,
  afterFailure,
  checkGuard,
  cleanLoginId,
  generateResetCode,
  hashSecret,
  ipAfterFailure,
  ipAllowed,
  legacyPin,
  lockMessage,
  normalizeDob,
  phoneLast6,
  safeEqual,
  verifySecret,
  weakPinReason,
  type GuardCheck,
  type GuardState,
} from "../../functions/src/appAuthLogic";

describe("PIN hashing", () => {
  it("verifies the right PIN only, and only with the same pepper", () => {
    const h = hashSecret("482915", "pepper-1");
    expect(h).not.toContain("482915");
    expect(verifySecret("482915", h, "pepper-1")).toBe(true);
    expect(verifySecret("482916", h, "pepper-1")).toBe(false);
    expect(verifySecret("482915", h, "pepper-2")).toBe(false);
  });

  it("salts every hash", () => {
    expect(hashSecret("482915", "p")).not.toBe(hashSecret("482915", "p"));
  });

  it("rejects malformed stored values", () => {
    expect(verifySecret("482915", undefined, "p")).toBe(false);
    expect(verifySecret("482915", "482915", "p")).toBe(false);
    expect(verifySecret("482915", "s1$$", "p")).toBe(false);
  });

  it("safeEqual compares exactly", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});

describe("weak PINs", () => {
  it.each(["111111", "123456", "654321", "345678", "121212", "123123"])("rejects %s", (pin) => {
    expect(weakPinReason(pin)).not.toBeNull();
  });
  it.each(["482915", "130947", "902614"])("accepts %s", (pin) => {
    expect(weakPinReason(pin)).toBeNull();
  });
  it("rejects non 6-digit values and the phone's last digits", () => {
    expect(weakPinReason("12345")).not.toBeNull();
    expect(weakPinReason("48291a")).not.toBeNull();
    expect(weakPinReason("482915", { phone: "+91 98404 82915" })).not.toBeNull();
  });
  it("reset codes are never weak", () => {
    for (let i = 0; i < 200; i++) {
      const c = generateResetCode();
      expect(c).toMatch(/^\d{6}$/);
      expect(weakPinReason(c)).toBeNull();
    }
  });
});

describe("lockout", () => {
  const now = 1_000_000;
  it(`locks for 15 minutes after ${MAX_FAILS} wrong PINs`, () => {
    let g: GuardState = { ...EMPTY_GUARD };
    for (let i = 0; i < MAX_FAILS - 1; i++) {
      g = afterFailure(g, now);
      expect(checkGuard(g, now).allowed).toBe(true);
    }
    g = afterFailure(g, now);
    const c = checkGuard(g, now);
    expect(c.allowed).toBe(false);
    expect(checkGuard(g, now + LOCK_MS + 1).allowed).toBe(true);
    expect(lockMessage(c as Exclude<GuardCheck, { allowed: true }>)).toContain("15 minutes");
  });

  it(`blocks until an office reset after ${HARD_LOCK_AFTER_LOCKOUTS} lockouts`, () => {
    let g: GuardState = { ...EMPTY_GUARD };
    let t = now;
    for (let l = 0; l < HARD_LOCK_AFTER_LOCKOUTS; l++) {
      for (let i = 0; i < MAX_FAILS; i++) g = afterFailure(g, t);
      t += LOCK_MS + 1;
    }
    const c = checkGuard(g, t + 365 * 24 * 3600 * 1000);
    expect(c.allowed).toBe(false);
    const locked = c as Exclude<GuardCheck, { allowed: true }>;
    expect(locked.reason).toBe("hard");
    expect(lockMessage(locked)).toContain("school office");
  });

  it("limits failures per network address per hour", () => {
    let d: Record<string, unknown> | undefined;
    for (let i = 0; i < IP_MAX_FAILS; i++) {
      expect(ipAllowed(d, now)).toBe(true);
      d = ipAfterFailure(d, now);
    }
    expect(ipAllowed(d, now)).toBe(false);
    expect(ipAllowed(d, now + 60 * 60 * 1000 + 1)).toBe(true);
    expect(ipAllowed({ windowStartMs: now, count: 10 }, now, 10)).toBe(false);
  });
});

describe("account fields", () => {
  it("reads the last 6 phone digits", () => {
    expect(phoneLast6({ phone: "+91 98404-82915" })).toBe("482915");
    expect(phoneLast6({ mobile: "12345" })).toBeNull();
  });
  it("reads only 6-digit legacy PINs", () => {
    expect(legacyPin({ pin: "482915" }, "parents")).toBe("482915");
    expect(legacyPin({ pin: "abc" }, "parents")).toBeNull();
    expect(legacyPin({ password: "482915" }, "parents")).toBeNull();
    expect(legacyPin({ password: "482915" }, "staff")).toBe("482915");
  });
  it("normalises dates of birth", () => {
    expect(normalizeDob("2015-06-09")).toBe("2015-06-09");
    expect(normalizeDob("09/06/2015")).toBe("2015-06-09");
    expect(normalizeDob("9-6-2015")).toBe("2015-06-09");
    expect(normalizeDob("2015-13-01")).toBeNull();
    expect(normalizeDob("")).toBeNull();
    expect(normalizeDob({ toDate: () => new Date("2015-06-09T00:00:00Z") })).toBe("2015-06-09");
  });
  it("accepts only safe login IDs", () => {
    expect(cleanLoginId(" 9840482915 ")).toBe("9840482915");
    expect(cleanLoginId("SVVD03")).toBe("SVVD03");
    expect(cleanLoginId("a/b")).toBeNull();
    expect(cleanLoginId("x".repeat(65))).toBeNull();
    expect(cleanLoginId(42)).toBeNull();
  });
});
