// Announcements: pure helpers shared by the Cloud Function and the website.
//
// One announcement = one document in `announcements`, written only by the
// sendAnnouncement function. The function resolves the audience to the exact
// parent and staff ids and stores them on the document, so each app finds its
// announcements with plain equality queries (no indexes, no scans):
//   parents:  parentIds array-contains <id>   +  toAllParents == true
//   staff:    staffIds  array-contains <id>  (teachers, principal, drivers, transport admins)
// Announcements are kept for ANNOUNCEMENT_KEEP_DAYS, then the nightly purge
// deletes them.

export const ANNOUNCEMENT_COLLECTION = "announcements";
export const ANNOUNCEMENT_NOTIFICATION_CHANNEL_ID = "school_announcements";
export const ANNOUNCEMENT_KEEP_DAYS = 30;

export const ANNOUNCEMENT_CATEGORIES = ["general", "fee", "transport", "academic", "urgent"] as const;
export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

export const CATEGORY_INFO: Record<AnnouncementCategory, { label: string; emoji: string }> = {
  general: { label: "General", emoji: "📢" },
  fee: { label: "Fees", emoji: "💰" },
  transport: { label: "Transport", emoji: "🚌" },
  academic: { label: "Academic", emoji: "📚" },
  urgent: { label: "Urgent", emoji: "⚠️" },
};

/** Staff who can read announcements in the app (teacher, driver and transport admin screens). */
export const STAFF_ROLES = ["teacher", "principal", "driver", "transport_admin"] as const;
export type StaffRoleKey = (typeof STAFF_ROLES)[number];
export const STAFF_ROLE_LABELS: Record<StaffRoleKey, string> = {
  teacher: "Teachers",
  principal: "Principal",
  driver: "Drivers",
  transport_admin: "Transport admins",
};

/** Who an announcement goes to. */
export type Audience =
  | { kind: "school" }
  | { kind: "classes"; classes: string[]; sections?: string[] } // sections only with exactly one class
  | { kind: "students"; studentIds: string[]; names?: string[] }
  | { kind: "bus"; buses: string[] } // every spelling of the chosen bus numbers as stored on students (vanNumber)
  | { kind: "stop"; stopIds: string[]; names?: string[] }
  | { kind: "route"; routeIds: string[]; names?: string[] }
  | { kind: "staff"; roles: StaffRoleKey[] }; // at least one role

export type AudienceKind = Audience["kind"];

export const AUDIENCE_KINDS: { kind: AudienceKind; label: string }[] = [
  { kind: "school", label: "Whole school" },
  { kind: "classes", label: "Classes" },
  { kind: "students", label: "Students" },
  { kind: "bus", label: "Bus" },
  { kind: "stop", label: "Stop" },
  { kind: "route", label: "Route" },
  { kind: "staff", label: "Staff" },
];

export const ANNOUNCEMENT_LIMITS = {
  maxTitle: 80,
  maxMessage: 1000,
  maxTargets: 300, // students / stops picked by hand
} as const;

const clean = (v: unknown) => (v == null ? "" : String(v).trim());
const list = (v: unknown, max: number = ANNOUNCEMENT_LIMITS.maxTargets) =>
  [...new Set((Array.isArray(v) ? v : []).map(clean).filter(Boolean))].slice(0, max);

export interface AnnouncementInput {
  title: string;
  message: string;
  category: AnnouncementCategory;
  audience: Audience;
  sentBy: string;
}

/** Validates a send request; throws an Error with a message the admin can act on. */
export function parseAnnouncement(raw: unknown): AnnouncementInput {
  const d = (raw ?? {}) as Record<string, unknown>;
  const title = clean(d.title);
  const message = clean(d.message);
  if (!title) throw new Error("Add a title.");
  if (title.length > ANNOUNCEMENT_LIMITS.maxTitle) throw new Error("Title is too long.");
  if (!message) throw new Error("Write the message.");
  if (message.length > ANNOUNCEMENT_LIMITS.maxMessage) throw new Error("Message is too long.");
  const category = (ANNOUNCEMENT_CATEGORIES as readonly string[]).includes(clean(d.category))
    ? (clean(d.category) as AnnouncementCategory)
    : "general";

  const a = (d.audience ?? {}) as Record<string, unknown>;
  let audience: Audience;
  switch (a.kind) {
    case "school":
      audience = { kind: "school" };
      break;
    case "classes": {
      const classes = list(a.classes, 20);
      if (!classes.length) throw new Error("Choose at least one class.");
      const sections = classes.length === 1 ? list(a.sections, 20) : [];
      audience = sections.length ? { kind: "classes", classes, sections } : { kind: "classes", classes };
      break;
    }
    case "students": {
      const studentIds = list(a.studentIds);
      if (!studentIds.length) throw new Error("Choose at least one student.");
      audience = { kind: "students", studentIds, names: list(a.names).slice(0, 20) };
      break;
    }
    case "bus": {
      const buses = list(a.buses, 50);
      if (!buses.length) throw new Error("Choose at least one bus.");
      audience = { kind: "bus", buses };
      break;
    }
    case "stop": {
      const stopIds = list(a.stopIds);
      if (!stopIds.length) throw new Error("Choose at least one stop.");
      audience = { kind: "stop", stopIds, names: list(a.names).slice(0, 20) };
      break;
    }
    case "route": {
      const routeIds = list(a.routeIds, 50);
      if (!routeIds.length) throw new Error("Choose at least one route.");
      audience = { kind: "route", routeIds, names: list(a.names).slice(0, 20) };
      break;
    }
    case "staff": {
      const picked = list(a.roles, 10).filter((r): r is StaffRoleKey => (STAFF_ROLES as readonly string[]).includes(r));
      audience = { kind: "staff", roles: picked.length ? picked : [...STAFF_ROLES] };
      break;
    }
    default:
      throw new Error("Choose who should get this announcement.");
  }

  return { title, message, category, audience, sentBy: clean(d.sentBy).slice(0, 80) };
}

const joinNames = (names: string[] | undefined, total: number, noun: string) => {
  const shown = (names ?? []).slice(0, 3);
  if (!shown.length) return `${total} ${noun}${total === 1 ? "" : "s"}`;
  const more = total - shown.length;
  return shown.join(", ") + (more > 0 ? ` +${more} more` : "");
};

/** Short description of the audience, e.g. "Class II A, B" or "Bus TN 23 AB 1234". */
export function audienceLabel(a: Audience): string {
  switch (a.kind) {
    case "school": return "Whole school";
    case "classes":
      return a.sections?.length ? `Class ${a.classes[0]} ${a.sections.join(", ")}` : `Class ${a.classes.join(", ")}`;
    case "students": return joinNames(a.names, a.studentIds.length, "student");
    case "bus": {
      // The list holds every stored spelling ("TN29AS5047", "tn29as5047"); show each bus once.
      const seen = new Map<string, string>();
      a.buses.forEach((b) => { if (!seen.has(busKey(b))) seen.set(busKey(b), b); });
      return `Bus ${[...seen.values()].join(", ")}`;
    }
    case "stop": return `Stop ${joinNames(a.names, a.stopIds.length, "stop")}`;
    case "route": return `Route ${joinNames(a.names, a.routeIds.length, "route")}`;
    case "staff": return a.roles.length === STAFF_ROLES.length ? "All staff" : a.roles.map((r) => STAFF_ROLE_LABELS[r]).join(", ");
  }
}

/** Push text: the admin's title with the category emoji, and the message. */
export function buildAnnouncementNotification(input: Pick<AnnouncementInput, "title" | "message" | "category">, id: string) {
  const info = CATEGORY_INFO[input.category];
  const title = `${info.emoji} ${input.title}`;
  return {
    title,
    body: input.message,
    data: { type: "announcement", announcementId: id, category: input.category },
  };
}

/** Normalises a bus number so "TN 23 ab-1234" matches "TN23AB1234". */
export function busKey(v: unknown): string {
  return clean(v).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Ready-made messages the admin can start from. */
export const ANNOUNCEMENT_TEMPLATES: {
  label: string;
  category: AnnouncementCategory;
  title: string;
  message: string;
  audience?: AudienceKind;
  roles?: StaffRoleKey[];
}[] = [
  {
    label: "Fee reminder",
    category: "fee",
    title: "Fee payment reminder",
    message: "Dear parent, your ward's school fee balance is pending. Kindly pay at the school office at the earliest. Please ignore if already paid.",
    audience: "students",
  },
  {
    label: "Bus breakdown",
    category: "transport",
    title: "Bus delayed due to breakdown",
    message: "Dear parent, today's bus is delayed due to a breakdown. An alternate arrangement is being made. We will update you shortly.",
    audience: "bus",
  },
  {
    label: "School closed",
    category: "urgent",
    title: "School closed tomorrow",
    message: "Dear parent, the school will remain closed tomorrow due to heavy rain. Classes will resume as usual the day after.",
    audience: "school",
  },
  {
    label: "Staff meeting",
    category: "general",
    title: "Staff meeting today",
    message: "All staff are requested to attend a short meeting in the staff room at 3:45 PM today.",
    audience: "staff",
    roles: ["teacher", "principal"],
  },
  {
    label: "Drivers meeting",
    category: "transport",
    title: "Drivers meeting today",
    message: "All drivers are requested to attend a meeting with the transport admin at the school office at 4:30 PM today, after the evening trip.",
    audience: "staff",
    roles: ["driver", "transport_admin"],
  },
];
