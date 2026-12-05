import { useEffect, useMemo, useRef } from "react";
import { BellRing, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, Clock, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { audienceLabel, dateRangeLabel, EVENT_TYPE_INFO, time12, type CalendarEvent } from "@/lib/calendarService";
import { isSunday, longDate, monthGrid, monthLabel, topType, TYPE_STYLE, WEEKDAY_HEADERS } from "./calendarUi";

// ── Month ───────────────────────────────────────────────────────────────────

export function MonthView({
  months, month, setMonth, byDay, today, selectedDay, onSelectDay, onAdd, onEdit,
}: {
  months: string[];
  month: string;
  setMonth: (m: string) => void;
  byDay: Map<string, CalendarEvent[]>;
  today: string;
  selectedDay: string | null;
  onSelectDay: (d: string | null) => void;
  onAdd: (day: string) => void;
  onEdit: (e: CalendarEvent) => void;
}) {
  const idx = months.indexOf(month);
  const weeks = useMemo(() => monthGrid(month), [month]);
  const stripRef = useRef<HTMLDivElement>(null);
  // Keep the chosen month visible in the strip on narrow screens.
  useEffect(() => {
    const strip = stripRef.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (strip && tab) strip.scrollTo({ left: tab.offsetLeft - strip.clientWidth / 2 + tab.clientWidth / 2, behavior: "smooth" });
  }, [month]);
  const monthCount = (m: string) => {
    const ids = new Set<string>();
    byDay.forEach((list, d) => d.startsWith(m) && list.forEach((e) => ids.add(e.id)));
    return ids.size;
  };

  return (
    <Card className="overflow-hidden">
      {/* Month strip */}
      <div className="flex items-center gap-1 border-b px-2 py-2">
        <Button variant="ghost" size="icon" className="shrink-0" aria-label="Previous month" disabled={idx <= 0} onClick={() => setMonth(months[idx - 1])}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div ref={stripRef} className="relative flex flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Months">
          {months.map((m) => {
            const n = monthCount(m);
            const on = m === month;
            return (
              <button
                key={m}
                role="tab"
                aria-selected={on}
                onClick={() => { setMonth(m); onSelectDay(null); }}
                className={cn(
                  "relative flex min-w-[3.25rem] flex-1 flex-col items-center rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors",
                  on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {monthLabel(m, "short")}
                <span className={cn("mt-0.5 text-[10px] font-medium tabular-nums", on ? "opacity-80" : "opacity-60", !n && "invisible")}>{n}</span>
                {m === today.slice(0, 7) && !on && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary" />}
              </button>
            );
          })}
        </div>
        <Button variant="ghost" size="icon" className="shrink-0" aria-label="Next month" disabled={idx >= months.length - 1} onClick={() => setMonth(months[idx + 1])}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="px-3 pb-3 pt-3 sm:px-4">
        <h2 className="mb-3 text-lg font-bold">{monthLabel(month)}</h2>
        <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border bg-border">
          {WEEKDAY_HEADERS.map((d) => (
            <div key={d} className={cn("bg-muted/60 py-2 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground", d === "Sun" && "text-rose-500")}>
              {d}
            </div>
          ))}
          {weeks.flat().map((day, i) => {
            if (!day) return <div key={`pad-${i}`} className="min-h-[4.5rem] bg-muted/20 sm:min-h-[6.5rem]" />;
            const list = byDay.get(day) ?? [];
            const top = topType(list);
            const isToday = day === today;
            const selected = day === selectedDay;
            const sunday = isSunday(day);
            return (
              <div
                key={day}
                role="button"
                tabIndex={0}
                aria-label={`${longDate(day)}${list.length ? `, ${list.length} event${list.length > 1 ? "s" : ""}` : ""}`}
                onClick={() => onSelectDay(selected ? null : day)}
                onDoubleClick={() => onAdd(day)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSelectDay(selected ? null : day);
                  if (e.key === "n") onAdd(day);
                }}
                className={cn(
                  "group relative min-h-[4.5rem] cursor-pointer bg-card p-1.5 text-left outline-none transition-colors sm:min-h-[6.5rem]",
                  top === "holiday" && TYPE_STYLE.holiday.cell,
                  "hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary",
                  selected && "ring-2 ring-inset ring-primary",
                )}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                      isToday ? "bg-primary text-primary-foreground" : sunday ? "text-rose-500" : "text-foreground",
                    )}
                  >
                    {Number(day.slice(8))}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add event on ${longDate(day)}`}
                    onClick={(e) => { e.stopPropagation(); onAdd(day); }}
                    className="hidden h-5 w-5 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-primary hover:text-primary-foreground group-hover:opacity-100 sm:inline-flex"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {/* Chips (tablet/desktop) */}
                <div className="mt-1 hidden space-y-0.5 sm:block">
                  {list.slice(0, 3).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      title={`${e.title} · ${dateRangeLabel(e)}`}
                      onClick={(ev) => { ev.stopPropagation(); onEdit(e); }}
                      className={cn("block w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium leading-tight hover:brightness-95", TYPE_STYLE[e.type].chip)}
                    >
                      {e.time && e.start === day && <span className="mr-1 opacity-70">{time12(e.time).replace(":00", "")}</span>}
                      {e.title}
                    </button>
                  ))}
                  {list.length > 3 && <span className="block px-1 text-[11px] font-medium text-muted-foreground">+{list.length - 3} more</span>}
                </div>
                {/* Dots (phones) */}
                <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                  {list.slice(0, 4).map((e) => <span key={e.id} className={cn("h-1.5 w-1.5 rounded-full", TYPE_STYLE[e.type].dot)} />)}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 hidden text-xs text-muted-foreground sm:block">Tip: double-click a day (or press N) to add an event on it. Click an event to edit.</p>
      </div>
    </Card>
  );
}

// ── Side panel ──────────────────────────────────────────────────────────────

export function SidePanel({
  title, events, emptyText, onEdit, onAdd, onClear,
}: {
  title: string;
  events: CalendarEvent[];
  emptyText: string;
  onEdit: (e: CalendarEvent) => void;
  onAdd?: () => void;
  onClear?: () => void;
}) {
  return (
    <Card className="h-fit xl:sticky xl:top-4">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
        {onClear && <Button variant="ghost" size="sm" onClick={onClear}>Show upcoming</Button>}
      </CardHeader>
      <CardContent className="space-y-2">
        {events.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>}
        {events.map((e) => <EventRow key={e.id} event={e} onClick={() => onEdit(e)} compact />)}
        {onAdd && (
          <Button variant="outline" className="w-full" onClick={onAdd}>
            <Plus className="h-4 w-4 mr-1" /> Add event on this day
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

export function EventRow({ event: e, onClick, compact }: { event: CalendarEvent; onClick: () => void; compact?: boolean }) {
  const s = TYPE_STYLE[e.type];
  const d = new Date(`${e.start}T00:00:00Z`);
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full items-start gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-muted/40"
    >
      <div className={cn("flex w-12 shrink-0 flex-col items-center rounded-lg py-1.5", s.chip)}>
        <span className="text-[10px] font-semibold uppercase leading-none">{d.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })}</span>
        <span className="text-lg font-extrabold leading-tight tabular-nums">{d.getUTCDate()}</span>
        <span className="text-[10px] font-medium leading-none opacity-80">{d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })}</span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="font-semibold leading-snug text-foreground">{e.title}</p>
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", s.chip)}>{EVENT_TYPE_INFO[e.type].label}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          {e.end !== e.start && <span className="inline-flex items-center gap-1"><CalendarRange className="h-3 w-3" />{dateRangeLabel(e)}</span>}
          {e.time && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{time12(e.time)}</span>}
          <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" />{audienceLabel(e.classes)}</span>
          {e.notifiedAt && (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400" title={`Notified ${new Date(e.notifiedAt).toLocaleString("en-IN")}`}>
              <BellRing className="h-3 w-3" />{e.notifiedDevices ?? 0} notified
            </span>
          )}
        </div>
        {!compact && e.description && <p className="mt-1.5 whitespace-pre-wrap text-sm text-muted-foreground">{e.description}</p>}
      </div>
    </button>
  );
}

// ── Year ────────────────────────────────────────────────────────────────────

export function YearView({ months, byDay, today, onPick }: {
  months: string[];
  byDay: Map<string, CalendarEvent[]>;
  today: string;
  onPick: (day: string) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {months.map((m) => (
        <Card key={m} className="p-4">
          <h3 className="mb-2 text-sm font-bold">{monthLabel(m)}</h3>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAY_HEADERS.map((d) => (
              <span key={d} className={cn("pb-1 text-[10px] font-semibold text-muted-foreground", d === "Sun" && "text-rose-500")}>{d[0]}</span>
            ))}
            {monthGrid(m).flat().map((day, i) => {
              if (!day) return <span key={`p${i}`} />;
              const list = byDay.get(day);
              const top = topType(list);
              return (
                <button
                  key={day}
                  type="button"
                  title={list?.map((e) => e.title).join(", ") || longDate(day)}
                  onClick={() => onPick(day)}
                  className={cn(
                    "aspect-square rounded-md text-[11px] font-medium tabular-nums transition-transform hover:scale-110",
                    top ? cn(TYPE_STYLE[top].chip, "font-bold") : isSunday(day) ? "text-rose-500/80 hover:bg-muted" : "hover:bg-muted",
                    day === today && "ring-2 ring-primary",
                  )}
                >
                  {Number(day.slice(8))}
                </button>
              );
            })}
          </div>
        </Card>
      ))}
    </div>
  );
}

// ── List ────────────────────────────────────────────────────────────────────

export function ListView({ months, events, today, onEdit, onAdd }: {
  months: string[];
  events: CalendarEvent[];
  today: string;
  onEdit: (e: CalendarEvent) => void;
  onAdd: (day: string) => void;
}) {
  if (events.length === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 py-16 text-center">
        <CalendarDays className="h-10 w-10 text-muted-foreground/50" />
        <p className="text-sm text-muted-foreground">No events yet. Start with holidays and exam dates so parents can plan ahead.</p>
        <Button onClick={() => onAdd(months.includes(today.slice(0, 7)) ? today : `${months[0]}-01`)}><Plus className="h-4 w-4 mr-1" /> Add first event</Button>
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      {months.map((m) => {
        const list = events.filter((e) => e.start.startsWith(m));
        if (!list.length) return null;
        const past = m < today.slice(0, 7);
        return (
          <section key={m} className={cn(past && "opacity-60")}>
            <h3 className="sticky top-0 z-10 mb-2 flex items-baseline gap-2 bg-background/90 py-1 backdrop-blur">
              <span className="text-base font-bold">{monthLabel(m)}</span>
              <span className="text-xs text-muted-foreground">{list.length} event{list.length > 1 ? "s" : ""}</span>
            </h3>
            <div className="grid gap-2 md:grid-cols-2">
              {list.map((e) => <EventRow key={e.id} event={e} onClick={() => onEdit(e)} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
