// Parent messages to the school ("Share with School" in the parent app).
//
// Shared by the website (src/lib/feedbackService.ts) and the nightly purge.
// Parents write documents straight from the app; there is no Cloud Function
// on the write path, so sending costs one Firestore write.

export const FEEDBACK_COLLECTION = "parentFeedback";

/** Messages are deleted by the nightly purge this many days after they were sent. */
export const FEEDBACK_KEEP_DAYS = 30;

export const FEEDBACK_MAX_LENGTH = 1000;

export const FEEDBACK_TOPICS = ["transport", "academics", "fees", "campus", "suggestion", "other"] as const;
export type FeedbackTopic = (typeof FEEDBACK_TOPICS)[number];

export const FEEDBACK_TOPIC_INFO: Record<FeedbackTopic, { label: string; emoji: string }> = {
  transport: { label: "Transport", emoji: "🚌" },
  academics: { label: "Studies", emoji: "📚" },
  fees: { label: "Fees", emoji: "💳" },
  campus: { label: "Campus", emoji: "🏫" },
  suggestion: { label: "Suggestion", emoji: "💡" },
  other: { label: "Other", emoji: "💬" },
};

/** new → the office has not opened it; seen → read; resolved → taken care of. */
export const FEEDBACK_STATUSES = ["new", "seen", "resolved"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export function isFeedbackTopic(t: unknown): t is FeedbackTopic {
  return typeof t === "string" && (FEEDBACK_TOPICS as readonly string[]).includes(t);
}

export function feedbackTopicInfo(t: unknown) {
  return FEEDBACK_TOPIC_INFO[isFeedbackTopic(t) ? t : "other"];
}

export function isFeedbackStatus(s: unknown): s is FeedbackStatus {
  return typeof s === "string" && (FEEDBACK_STATUSES as readonly string[]).includes(s);
}

/** Cut-off for the purge: messages created before this are deleted. */
export function feedbackCutoff(now: Date, keepDays = FEEDBACK_KEEP_DAYS): Date {
  return new Date(now.getTime() - keepDays * 86_400_000);
}
