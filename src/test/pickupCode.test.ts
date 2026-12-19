import { describe, expect, it } from "vitest";
import {
  PICKUP_CODE_TTL_MS, PICKUP_LOCK_MS, PICKUP_MAX_CREATES, afterWrongCode, cleanStudentIds, cleanVisitorName, isPickupCode, joinNames,
  nextCreateCount, pickupCodeState, pickupRefusalMessage, readPickupGuard, type PickupGuard,
} from "../../functions/src/pickupCodeLogic";
import { parentCardMatches } from "@/lib/pickupCodeService";

const NOW = Date.parse("2026-12-19T10:30:00Z"); // 4:00 PM in India

describe("pickup passcode rules", () => {
  it("works for 3 hours, once", () => {
    expect(PICKUP_CODE_TTL_MS).toBe(3 * 3600_000);
    const d = { expiresAtMs: NOW + PICKUP_CODE_TTL_MS, usedAtMs: 0, cancelled: false };
    expect(pickupCodeState(d, NOW)).toBe("active");
    expect(pickupCodeState(d, NOW + PICKUP_CODE_TTL_MS - 1)).toBe("active");
    expect(pickupCodeState(d, NOW + PICKUP_CODE_TTL_MS)).toBe("expired");
    expect(pickupCodeState({ ...d, usedAtMs: NOW }, NOW + 1)).toBe("used");
    expect(pickupCodeState({ ...d, cancelled: true }, NOW)).toBe("cancelled");
    expect(pickupCodeState({}, NOW)).toBe("expired");
  });

  it("accepts exactly six digits, as text", () => {
    expect(isPickupCode("048213")).toBe(true);
    for (const bad of ["48213", "0482133", "04821a", 482133, null, " 48213"]) expect(isPickupCode(bad)).toBe(false);
  });

  it("cleans the visitor's name and the children", () => {
    expect(cleanVisitorName("  Murugan   S ")).toBe("Murugan S");
    expect(cleanVisitorName("முருகன்")).toBe("முருகன்");
    for (const bad of ["", "M", "123", "x".repeat(61), 5, null]) expect(cleanVisitorName(bad)).toBeNull();
    expect(cleanStudentIds(["a", "a", "b"])).toEqual(["a", "b"]);
    for (const bad of [[], ["a/b"], [1], "a", [".."], Array(11).fill("a")]) expect(cleanStudentIds(bad)).toBeNull();
  });

  it("locks for 15 minutes after the 5th wrong try and forgets old misses", () => {
    let g: PickupGuard = readPickupGuard(undefined, NOW);
    for (let i = 1; i <= 4; i++) {
      g = afterWrongCode(g, NOW + i);
      expect(g).toMatchObject({ fails: i, lockedUntilMs: 0 });
    }
    g = afterWrongCode(g, NOW + 5);
    expect(g.lockedUntilMs).toBe(NOW + 5 + PICKUP_LOCK_MS);
    expect(readPickupGuard({ ...g }, NOW + 6).lockedUntilMs).toBeGreaterThan(NOW);
    expect(readPickupGuard({ ...g }, g.lockedUntilMs + 1).fails).toBe(0);
    expect(readPickupGuard({ fails: 4, firstFailMs: NOW, lockedUntilMs: 0 }, NOW + PICKUP_LOCK_MS + 1).fails).toBe(0);
    expect(readPickupGuard({ fails: 4, firstFailMs: NOW, lockedUntilMs: 0 }, NOW + 1000).fails).toBe(4);
  });

  it("limits how many passcodes a parent makes in an hour", () => {
    let d: Record<string, unknown> | undefined;
    for (let i = 0; i < PICKUP_MAX_CREATES; i++) {
      const next = nextCreateCount(d, NOW + i);
      expect(next.allowed).toBe(true);
      d = next;
    }
    expect(nextCreateCount(d, NOW + 60_000).allowed).toBe(false);
    expect(nextCreateCount(d, NOW + 3_600_001).allowed).toBe(true);
  });

  it("tells the office what to do, in plain words", () => {
    expect(joinNames(["Asha", "Ravi", "Divya"])).toBe("Asha, Ravi and Divya");
    expect(pickupRefusalMessage({ ok: false, reason: "wrong", triesLeft: 1 })).toBe("Wrong passcode. 1 try left.");
    expect(pickupRefusalMessage({ ok: false, reason: "locked", retryAfterMs: PICKUP_LOCK_MS })).toMatch(/Wait 15 minutes/);
    expect(pickupRefusalMessage({ ok: false, reason: "expired", atMs: NOW })).toMatch(/ended at 4:00\sPM/);
    expect(pickupRefusalMessage({ ok: false, reason: "used", atMs: NOW })).toMatch(/already used at 4:00\sPM/);
    expect(pickupRefusalMessage({ ok: false, reason: "none" })).toMatch(/Home, then Parent ID/);
    expect(pickupRefusalMessage({ ok: false, reason: "other-child", coveredNames: ["Asha", "Ravi"], studentIds: ["k"], names: ["Kiran"] }))
      .toBe("This passcode is only for Asha and Ravi. Kiran needs a separate parent card or passcode.");
  });
});

describe("parent card (printed or in the app)", () => {
  const asha = { parentIdNumber: "SVVP0001", fatherMobile: "9000000001", motherMobile: "9000000002" };
  it("matches a child with the same parent number, without another read", () => {
    expect(parentCardMatches(asha, "SVVP0001", [])).toBe(true);
    expect(parentCardMatches(asha, "SVVP0002", [])).toBe(false);
  });
  it("matches a brother or sister recorded under another number, by the parents' phone", () => {
    expect(parentCardMatches(asha, "SVVP0007", [{ fatherMobile: "9000000001" }])).toBe(true);
    expect(parentCardMatches(asha, "SVVP0007", [{ fatherMobile: "9000000005", motherMobile: "9000000002" }])).toBe(true);
    expect(parentCardMatches(asha, "SVVP0007", [{ fatherMobile: "9000000005", motherMobile: "" }])).toBe(false);
  });
  it("never accepts a phone number, an empty code or two missing numbers as a match", () => {
    expect(parentCardMatches(asha, "9000000001", [])).toBe(false);
    expect(parentCardMatches({ parentIdNumber: "", fatherMobile: "", motherMobile: "" }, "", [])).toBe(false);
    expect(parentCardMatches({ parentIdNumber: "", fatherMobile: "", motherMobile: "" }, "SVVP0007", [{ fatherMobile: "", motherMobile: "" }])).toBe(false);
  });
});
