// Pure helpers for homework (no Firebase imports, so the web tests can use them).
//
// Homework is kept for HOMEWORK_KEEP_DAYS calendar days in India time: today
// and the 6 days before it. The nightly purge deletes anything older, and the
// parent app hides it too, so nothing older ever shows even before the purge.

export const HOMEWORK_COLLECTION = "homeworks";
export const HOMEWORK_KEEP_DAYS = 7;

/** Android channel for homework pushes: normal sound, never the bus-stop sound. */
export const HOMEWORK_NOTIFICATION_CHANNEL_ID = "homework_updates";

export const HOMEWORK_LIMITS = {
  maxSections: 10,
  maxItems: 12,
  maxSubjectLength: 60,
  maxDescriptionLength: 2000,
} as const;

const IST_OFFSET_MS = 330 * 60 * 1000;

/**
 * "2026-12-05T09:30:12.000" — India local time, no zone suffix. Same shape as
 * the teacher app's DateTime.now().toIso8601String(), so dates from both sort
 * and compare as plain strings, and old app versions show the right day.
 */
export function istIsoString(at: Date): string {
  return new Date(at.getTime() + IST_OFFSET_MS).toISOString().slice(0, -1);
}

/**
 * First day still kept, as "YYYY-MM-DD". A homework whose `date` string sorts
 * below this is older than HOMEWORK_KEEP_DAYS and gets deleted.
 */
export function homeworkCutoffDay(now: Date, keepDays = HOMEWORK_KEEP_DAYS): string {
  const istMidnight = new Date(istIsoString(now).slice(0, 10) + "T00:00:00Z");
  istMidnight.setUTCDate(istMidnight.getUTCDate() - (keepDays - 1));
  return istMidnight.toISOString().slice(0, 10);
}

export interface HomeworkItemInput { subject: string; description: string }
export interface PostHomeworkInput {
  className: string;
  sections: string[];
  items: HomeworkItemInput[];
  postedBy: string;
}

const clean = (v: unknown) => (v == null ? "" : String(v).trim());

/** Validates and trims a postHomework request; throws an Error with a readable message. */
export function parsePostHomework(raw: unknown): PostHomeworkInput {
  const data = (raw ?? {}) as Record<string, unknown>;
  const className = clean(data.className);
  if (!className || className.length > 20) throw new Error("Choose a class.");

  const sections = [...new Set((Array.isArray(data.sections) ? data.sections : []).map(clean).filter(Boolean))];
  if (sections.length === 0) throw new Error("Choose at least one section.");
  if (sections.length > HOMEWORK_LIMITS.maxSections) throw new Error("Too many sections.");

  const items = (Array.isArray(data.items) ? data.items : [])
    .map((i) => ({ subject: clean((i as HomeworkItemInput)?.subject), description: clean((i as HomeworkItemInput)?.description) }))
    .filter((i) => i.subject && i.description);
  if (items.length === 0) throw new Error("Add at least one subject with homework.");
  if (items.length > HOMEWORK_LIMITS.maxItems) throw new Error("Too many subjects in one post.");
  for (const i of items) {
    if (i.subject.length > HOMEWORK_LIMITS.maxSubjectLength) throw new Error(`Subject name too long: ${i.subject.slice(0, 20)}…`);
    if (i.description.length > HOMEWORK_LIMITS.maxDescriptionLength) throw new Error(`Homework for ${i.subject} is too long.`);
  }

  return { className, sections, items, postedBy: clean(data.postedBy).slice(0, 80) };
}

/**
 * One push per class-section, listing every subject in the post. The text
 * never contains the words the app treats as a bus arrival ("reached", "arriv").
 */
export function buildHomeworkNotification(className: string, section: string, subjects: string[]) {
  const unique = [...new Set(subjects)];
  const title = `📚 Homework · Class ${className}${section ? ` ${section}` : ""}`;
  const body = `${unique.join(", ")}. Tap to view today's homework.`;
  return {
    title,
    body,
    data: { type: "homework", className, section, subjects: unique.join(", ") },
  };
}
