import { describe, it, expect } from "vitest";
import { planBusRename, findBusUsingNumber, describeBusSync, type BusRenameData } from "@/lib/busRename";

const data = (): BusRenameData => ({
  buses: [
    { id: "tn29as5047", busNumber: "TN29AS5047" },
    { id: "tn42f4277", busNumber: "TN42F4377" },
  ],
  students: [
    { id: "s1", vanNumber: "TN29AS5047" },
    { id: "s2", vanNumber: "tn29as5047" },
    { id: "s3", vanNumber: "TN42F4277" },
    { id: "s4", vanNumber: "" },
    { id: "s5" },
    { id: "s6", vanNumber: "TN29AS5046" },
  ],
  assignments: [
    { id: "a1", busId: "tn29as5047", busNumber: "TN29AS5047" },
    { id: "a2", busId: "tn42f4277", busNumber: "TN42F4277" },
  ],
  routes: [{ id: "r1", busId: "tn29as5047", busNumber: "TN29AS5047" }],
  stops: [{ id: "p1", busId: "", busNumber: "" }],
  staff: [
    { id: "d1", assignedBusId: "tn29as5047", assignedBusNumber: "TN29AS5047" },
    // Stale text, but linked by ID to a different bus: must not be touched.
    { id: "d2", assignedBusId: "tn42f4277", assignedBusNumber: "TN29AS5047" },
    // No ID link: matched by the number.
    { id: "d3", assignedBusNumber: "TN 29 AS 5047" },
  ],
});

const ids = (plan: ReturnType<typeof planBusRename>) => plan.updates.map((u) => u.id).sort();

describe("planBusRename", () => {
  it("updates only the renamed bus's records", () => {
    const plan = planBusRename("tn29as5047", " TN29AS5046 ", data());
    expect(ids(plan)).toEqual(["a1", "d1", "d3", "r1", "s1", "s2"]);
    expect(plan.updates.every((u) => u.value === "TN29AS5046")).toBe(true);
    expect(plan.counts).toEqual({ students: 2, busStopAssignments: 1, routes: 1, busStops: 0, staff: 2 });
    expect(plan.previousNumbers).toEqual(["TN29AS5047"]);
  });

  it("changes only number fields, never IDs", () => {
    const plan = planBusRename("tn29as5047", "TN29AS5046", data());
    expect(new Set(plan.updates.map((u) => u.field))).toEqual(
      new Set(["vanNumber", "busNumber", "assignedBusNumber"]),
    );
  });

  it("finds values from the ID and earlier numbers on a second rename", () => {
    const d = data();
    d.buses[0] = { id: "tn29as5047", busNumber: "TN29AS5046", previousNumbers: ["TN29AS5047"] };
    const plan = planBusRename("tn29as5047", "TN01ZZ0001", d);
    expect(ids(plan)).toEqual(["a1", "d1", "d3", "r1", "s1", "s2", "s6"]);
    expect(plan.previousNumbers).toEqual(["TN29AS5047", "TN29AS5046"]);
  });

  it("allows going back to the bus's own earlier number", () => {
    const d = data();
    d.buses[0] = { id: "tn29as5047", busNumber: "TN29AS5046", previousNumbers: ["TN29AS5047"] };
    const plan = planBusRename("tn29as5047", "TN29AS5047", d);
    expect(plan.previousNumbers).toEqual(["TN29AS5046"]);
  });

  it("rejects a number another bus uses now, used before, or has as its ID", () => {
    expect(() => planBusRename("tn29as5047", "tn42f4377", data())).toThrow(/already used/);
    expect(() => planBusRename("tn29as5047", "TN42F4277", data())).toThrow(/already used/);
    expect(findBusUsingNumber(data().buses, "TN29AS5047")?.id).toBe("tn29as5047");
    expect(findBusUsingNumber(data().buses, "TN99XX9999")).toBeUndefined();
  });

  it("rejects an empty number and an unknown bus", () => {
    expect(() => planBusRename("tn29as5047", "  ", data())).toThrow(/required/);
    expect(() => planBusRename("nope", "TN1", data())).toThrow(/not found/);
  });

  it("saving a bus with its current number repairs records left on the old number", () => {
    // tn42f4277 was renamed to TN42F4377 before renames updated students.
    const plan = planBusRename("tn42f4277", "TN42F4377", data());
    expect(plan.updates).toEqual([
      { collection: "students", id: "s3", field: "vanNumber", value: "TN42F4377" },
      { collection: "busStopAssignments", id: "a2", field: "busNumber", value: "TN42F4377" },
      // Linked to this bus by ID, so its wrong number text is corrected too.
      { collection: "staff", id: "d2", field: "assignedBusNumber", value: "TN42F4377" },
    ]);
    expect(describeBusSync("TN42F4377", plan)).toContain("Students: 1");
  });

  it("finds nothing to repair when every record is current", () => {
    const d = data();
    d.students = [{ id: "s1", vanNumber: "TN42F4377" }];
    d.assignments = [{ id: "a2", busId: "tn42f4277", busNumber: "TN42F4377" }];
    d.staff = [{ id: "d2", assignedBusId: "tn42f4277", assignedBusNumber: "TN42F4377" }];
    expect(planBusRename("tn42f4277", "TN42F4377", d).updates).toEqual([]);
  });
});
