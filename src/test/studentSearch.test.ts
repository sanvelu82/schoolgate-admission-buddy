import { describe, it, expect } from "vitest";
import { matchStudents } from "@/lib/studentSearch";

// Made-up students (no real data).
const students = [
  { id: "1", studentFullName: "SANDEEP V", registrationNumber: "2330001" },
  { id: "2", studentFullName: "E SANDEEP", registrationNumber: "2128024" },
  { id: "3", studentFullName: "ARUN KUMAR", registrationNumber: "2330012", admissionNumber: "SAN-9" },
  { id: "4", studentFullName: "KAVYA", registrationNumber: "2128" },
];

describe("matchStudents", () => {
  it("lists students as you type, best matches first", () => {
    expect(matchStudents(students, "sand").map((s) => s.id)).toEqual(["2", "1"]);
    expect(matchStudents(students, "san").map((s) => s.id)).toEqual(["2", "1", "3"]);
  });
  it("an exact reg or admission number comes first", () => {
    expect(matchStudents(students, "2128").map((s) => s.id)).toEqual(["4", "2"]);
    expect(matchStudents(students, "san-9").map((s) => s.id)).toEqual(["3"]);
  });
  it("empty search shows nothing; the list is capped", () => {
    expect(matchStudents(students, "  ")).toEqual([]);
    expect(matchStudents(students, "a", 2)).toHaveLength(2);
  });
});
