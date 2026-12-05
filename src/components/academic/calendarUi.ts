import type { EventType, CalendarEvent } from "@/lib/calendarService";

/** Colours per event type (light + dark). Order = priority when a day has several. */
export const TYPE_STYLE: Record<EventType, { chip: string; dot: string; cell: string; ring: string; text: string }> = {
  holiday: {
    chip: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200",
    dot: "bg-rose-500",
    cell: "bg-rose-50 dark:bg-rose-500/10",
    ring: "ring-rose-500",
    text: "text-rose-600 dark:text-rose-300",
  },
  exam: {
    chip: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
    dot: "bg-violet-500",
    cell: "bg-violet-50 dark:bg-violet-500/10",
    ring: "ring-violet-500",
    text: "text-violet-600 dark:text-violet-300",
  },
  ptm: {
    chip: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200",
    dot: "bg-amber-500",
    cell: "bg-amber-50 dark:bg-amber-500/10",
    ring: "ring-amber-500",
    text: "text-amber-700 dark:text-amber-300",
  },
  event: {
    chip: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
    dot: "bg-sky-500",
    cell: "bg-sky-50 dark:bg-sky-500/10",
    ring: "ring-sky-500",
    text: "text-sky-600 dark:text-sky-300",
  },
  other: {
    chip: "bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-200",
    dot: "bg-slate-400",
    cell: "bg-slate-50 dark:bg-slate-500/10",
    ring: "ring-slate-400",
    text: "text-slate-600 dark:text-slate-300",
  },
};

export const TYPE_PRIORITY: EventType[] = ["holiday", "exam", "ptm", "event", "other"];

export const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const pad = (n: number) => String(n).padStart(2, "0");

/** Weeks (Mon-first) of a "YYYY-MM" month; null for padding cells. */
export function monthGrid(ym: string): (string | null)[][] {
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = [
    ...Array(lead).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${ym}-${pad(i + 1)}`),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

export const isSunday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;

export function monthLabel(ym: string, style: "long" | "short" = "long") {
  return new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: style, year: style === "long" ? "numeric" : undefined, timeZone: "UTC" });
}

export function longDate(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** Events touching each day, for fast cell rendering. */
export function indexByDay(events: CalendarEvent[]): Map<string, CalendarEvent[]> {
  const map = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    for (let d = e.start; d <= e.end;) {
      map.set(d, [...(map.get(d) ?? []), e]);
      const next = new Date(`${d}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 1);
      d = next.toISOString().slice(0, 10);
    }
  }
  return map;
}

export function topType(list: CalendarEvent[] | undefined): EventType | null {
  if (!list?.length) return null;
  return TYPE_PRIORITY.find((t) => list.some((e) => e.type === t)) ?? null;
}
