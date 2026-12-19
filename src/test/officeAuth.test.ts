// @vitest-environment node
// Every function the website calls must refuse people who are not the school office.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(__dirname, "../../functions/src");
const callables = readdirSync(SRC).filter((f) => f.endsWith(".ts")).flatMap((file) => {
  const code = readFileSync(path.join(SRC, file), "utf8");
  return code.split(/^export const /m).slice(1).map((part) => ({ name: /^\w+/.exec(part)![0], body: part })).filter((c) => /^\w+ = onCall\b/.test(c.body));
});

/** Functions that are not only for the office, and what protects them. */
const NOT_OFFICE_ONLY: Record<string, string> = {
  adminLogin: "checks the office password",
  appLogin: "checks the PIN",
  setAppPin: "checks the app login",
  getFeeReceiptPdf: "office, or the parent of that child",
  parentPickupCode: "a signed-in parent, only for their own children",
  postHomework: "OPEN: the teacher app sends no login yet; close it after the app update",
};

describe("office-only functions", () => {
  it("each one checks for the office, or is on the list above with a reason", () => {
    expect(callables.length).toBeGreaterThan(15);
    const unchecked = callables.filter((c) => !/\brequireOffice\(request/.test(c.body)).map((c) => c.name).sort();
    expect(unchecked).toEqual(Object.keys(NOT_OFFICE_ONLY).sort());
  });
});
