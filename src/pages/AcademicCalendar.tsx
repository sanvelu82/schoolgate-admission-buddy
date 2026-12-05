import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, List, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import {
  academicYearFor, EVENT_TYPE_INFO, EVENT_TYPES, istToday, shiftYear, watchCalendar, yearMonths,
  type CalendarEvent, type EventType,
} from "@/lib/calendarService";
import EventDialog, { type EventDraft } from "@/components/academic/EventDialog";
import { indexByDay, isSunday, longDate, monthLabel, TYPE_STYLE } from "@/components/academic/calendarUi";
import { ListView, MonthView, SidePanel, YearView } from "@/components/academic/CalendarViews";

type View = "month" | "year" | "list";

export default function AcademicCalendar() {
  const { user } = useAuth();
  const today = istToday();
  const [year, setYear] = useState(() => academicYearFor(today));
  const months = useMemo(() => yearMonths(year), [year]);
  const [view, setView] = useState<View>("month");
  const [month, setMonth] = useState(() => defaultMonth(academicYearFor(today), today));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<EventType>>(new Set());
  const [events, setEvents] = useState<CalendarEvent[] | undefined>(undefined);
  const [draft, setDraft] = useState<EventDraft | null>(null);

  useEffect(() => {
    setEvents(undefined);
    return watchCalendar(year, setEvents, (e) => {
      console.error("[Calendar] load failed", e);
      toast.error("Could not load the calendar. Check your connection.");
      setEvents([]);
    });
  }, [year]);

  const changeYear = (by: number) => {
    const next = shiftYear(year, by);
    setYear(next);
    setMonth(defaultMonth(next, today));
    setSelectedDay(null);
  };

  const visible = useMemo(() => (events ?? []).filter((e) => !hidden.has(e.type)), [events, hidden]);
  const byDay = useMemo(() => indexByDay(visible), [visible]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(EVENT_TYPES.map((t) => [t, 0])) as Record<EventType, number>;
    (events ?? []).forEach((e) => c[e.type]++);
    return c;
  }, [events]);
  const holidayDays = useMemo(() => {
    const days = new Set<string>();
    indexByDay((events ?? []).filter((e) => e.type === "holiday")).forEach((_, d) => !isSunday(d) && days.add(d));
    return days.size;
  }, [events]);

  const openNew = (start: string) => setDraft({ start: clampToYear(start, months) });
  const openEdit = (e: CalendarEvent) => setDraft({ ...e });
  const goToDay = (day: string) => {
    setMonth(day.slice(0, 7));
    setSelectedDay(day);
    setView("month");
  };
  const toggleType = (t: EventType) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-screen-2xl mx-auto w-full">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
            <CalendarDays className="h-7 w-7 text-primary" /> Academic Calendar
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {monthLabel(months[0])} – {monthLabel(months[10])}
            {events && ` · ${events.length} event${events.length === 1 ? "" : "s"} · ${holidayDays} holiday${holidayDays === 1 ? "" : "s"} (excl. Sundays)`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border bg-card">
            <Button variant="ghost" size="icon" aria-label="Previous academic year" onClick={() => changeYear(-1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[5.5rem] text-center text-sm font-semibold tabular-nums">{year.replace("-", "–")}</span>
            <Button variant="ghost" size="icon" aria-label="Next academic year" onClick={() => changeYear(1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <ToggleGroup type="single" value={view} onValueChange={(v) => v && setView(v as View)} className="rounded-lg border bg-card p-0.5">
            <ToggleGroupItem value="month" aria-label="Month view" className="gap-1.5 px-3"><CalendarDays className="h-4 w-4" /><span className="hidden sm:inline">Month</span></ToggleGroupItem>
            <ToggleGroupItem value="year" aria-label="Year view" className="gap-1.5 px-3"><LayoutGrid className="h-4 w-4" /><span className="hidden sm:inline">Year</span></ToggleGroupItem>
            <ToggleGroupItem value="list" aria-label="List view" className="gap-1.5 px-3"><List className="h-4 w-4" /><span className="hidden sm:inline">List</span></ToggleGroupItem>
          </ToggleGroup>
          <Button onClick={() => openNew(selectedDay ?? (months.includes(today.slice(0, 7)) ? today : `${month}-01`))}>
            <Plus className="h-4 w-4 mr-1" /> Add event
          </Button>
        </div>
      </div>

      {/* Legend + filters */}
      <div className="flex flex-wrap items-center gap-2">
        {EVENT_TYPES.map((t) => {
          const off = hidden.has(t);
          return (
            <button
              key={t}
              type="button"
              aria-pressed={!off}
              title={off ? `Show ${EVENT_TYPE_INFO[t].label}` : `Hide ${EVENT_TYPE_INFO[t].label}`}
              onClick={() => toggleType(t)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-opacity",
                off ? "opacity-45 line-through" : "bg-card",
              )}
            >
              <span className={cn("h-2.5 w-2.5 rounded-full", TYPE_STYLE[t].dot)} />
              {EVENT_TYPE_INFO[t].label}
              <span className="tabular-nums text-muted-foreground">{counts[t]}</span>
            </button>
          );
        })}
      </div>

      {events === undefined ? (
        <Skeleton className="h-[560px] w-full rounded-xl" />
      ) : view === "month" ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <MonthView
            months={months}
            month={month}
            setMonth={setMonth}
            byDay={byDay}
            today={today}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            onAdd={openNew}
            onEdit={openEdit}
          />
          <SidePanel
            title={selectedDay ? longDate(selectedDay) : "Coming up"}
            events={selectedDay ? byDay.get(selectedDay) ?? [] : upcoming(visible, today)}
            emptyText={selectedDay ? "Nothing planned on this day." : "No upcoming events."}
            onEdit={openEdit}
            onAdd={selectedDay ? () => openNew(selectedDay) : undefined}
            onClear={selectedDay ? () => setSelectedDay(null) : undefined}
          />
        </div>
      ) : view === "year" ? (
        <YearView months={months} byDay={byDay} today={today} onPick={goToDay} />
      ) : (
        <ListView months={months} events={visible} today={today} onEdit={openEdit} onAdd={openNew} />
      )}

      <EventDialog year={year} draft={draft} onClose={() => setDraft(null)} author={user?.displayName || user?.email || "Admin"} />
    </div>
  );
}

function defaultMonth(year: string, today: string) {
  const ms = yearMonths(year);
  return ms.includes(today.slice(0, 7)) ? today.slice(0, 7) : ms[0];
}

function clampToYear(day: string, months: string[]) {
  if (day.slice(0, 7) < months[0]) return `${months[0]}-01`;
  if (day.slice(0, 7) > months[10]) return `${months[10]}-01`;
  return day;
}

function upcoming(events: CalendarEvent[], today: string) {
  const future = events.filter((e) => e.end >= today);
  return (future.length ? future : events).slice(0, 8);
}
