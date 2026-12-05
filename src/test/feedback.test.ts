import { describe, expect, it } from "vitest";
import {
  FEEDBACK_KEEP_DAYS, FEEDBACK_TOPIC_INFO, FEEDBACK_TOPICS, feedbackCutoff, feedbackTopicInfo, isFeedbackStatus, isFeedbackTopic,
} from "../../functions/src/feedbackLogic";

describe("parent feedback logic", () => {
  it("keeps messages for 30 days", () => {
    const now = new Date("2026-12-31T10:00:00Z");
    expect(FEEDBACK_KEEP_DAYS).toBe(30);
    expect(feedbackCutoff(now).toISOString()).toBe("2026-12-01T10:00:00.000Z");
  });

  it("every topic has a label, and none of them says complaint", () => {
    for (const t of FEEDBACK_TOPICS) {
      expect(FEEDBACK_TOPIC_INFO[t].label.length).toBeGreaterThan(0);
      expect(FEEDBACK_TOPIC_INFO[t].label.toLowerCase()).not.toContain("complain");
    }
  });

  it("unknown topics and statuses fall back safely", () => {
    expect(isFeedbackTopic("transport")).toBe(true);
    expect(isFeedbackTopic("complaint")).toBe(false);
    expect(feedbackTopicInfo("whatever").label).toBe("Other");
    expect(isFeedbackStatus("resolved")).toBe(true);
    expect(isFeedbackStatus("closed")).toBe(false);
  });
});
