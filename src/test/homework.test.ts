import { describe, it, expect } from "vitest";
import {
  buildHomeworkNotification, homeworkCutoffDay, istIsoString, parsePostHomework,
} from "../../functions/src/homeworkLogic";
import { BUS_ALERT_WORDS } from "../../functions/src/feeLogic";

describe("homework dates (India time)", () => {
  it("writes India local time with no zone, like the teacher app", () => {
    expect(istIsoString(new Date("2026-12-05T04:00:00Z"))).toBe("2026-12-05T09:30:00.000");
    // 20:00 UTC is already the next day in India
    expect(istIsoString(new Date("2026-12-05T20:00:00Z"))).toBe("2026-12-06T01:30:00.000");
  });

  it("keeps today and the 6 days before it", () => {
    const now = new Date("2026-12-05T04:00:00Z"); // 5 Dec, 09:30 IST
    const cutoff = homeworkCutoffDay(now);
    expect(cutoff).toBe("2026-11-29");
    expect("2026-11-29T08:00:00.000" >= cutoff).toBe(true); // 7th day: kept
    expect("2026-11-28T23:59:59.999" < cutoff).toBe(true); // 8th day: purged
    // teacher-app strings with microseconds compare the same way
    expect("2026-11-28T10:00:00.123456" < cutoff).toBe(true);
  });

  it("uses the India date just after midnight IST", () => {
    expect(homeworkCutoffDay(new Date("2026-12-05T19:00:00Z"))).toBe("2026-11-30"); // 6 Dec 00:30 IST
  });
});

describe("postHomework input", () => {
  it("trims, dedupes sections and drops empty rows", () => {
    expect(parsePostHomework({
      className: " II ", sections: ["A", " A", "B", ""],
      items: [{ subject: "Tamil", description: " Page 4 " }, { subject: "Maths", description: "" }],
      postedBy: "Admin",
    })).toEqual({ className: "II", sections: ["A", "B"], items: [{ subject: "Tamil", description: "Page 4" }], postedBy: "Admin" });
  });

  it("rejects a post with no class, section or homework", () => {
    expect(() => parsePostHomework({ sections: ["A"], items: [{ subject: "T", description: "x" }] })).toThrow(/class/);
    expect(() => parsePostHomework({ className: "I", sections: [], items: [{ subject: "T", description: "x" }] })).toThrow(/section/);
    expect(() => parsePostHomework({ className: "I", sections: ["A"], items: [] })).toThrow(/subject/);
  });
});

describe("homework push", () => {
  it("is one message per section listing every subject", () => {
    const n = buildHomeworkNotification("II", "A", ["Tamil", "English", "Tamil"]);
    expect(n.title).toBe("📚 Homework · Class II A");
    expect(n.body).toBe("Tamil, English. Tap to view today's homework.");
    expect(n.data).toEqual({ type: "homework", className: "II", section: "A", subjects: "Tamil, English" });
  });

  it("never uses the words that play the bus-stop sound", () => {
    const n = buildHomeworkNotification("LKG", "B", ["Science/EVS"]);
    for (const w of BUS_ALERT_WORDS) expect(`${n.title} ${n.body}`.toLowerCase()).not.toContain(w);
  });
});
