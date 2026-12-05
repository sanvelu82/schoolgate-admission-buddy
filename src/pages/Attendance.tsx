import { Fragment, useEffect, useMemo, useState } from "react";
import {
  CalendarX2, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, Info, Moon, Sun,
  UserCheck, UserX, Users, BusFront,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import {
  istToday, isPresent, percent, shiftDay, summarise, watchDayAttendance,
  type AttendanceStudent, type DayAttendance, type GroupSummary,
} from "@/lib/attendanceService";

function longDate(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  });
}

function to12h(hhmm?: string) {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

const Attendance = () => {
  const today = istToday();
  const [day, setDay] = useState(today);
  const [data, setData] = useState<DayAttendance | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [bySection, setBySection] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    setData(undefined);
    setError(null);
    setOpen(null);
    return watchDayAttendance(day, setData, (e) => {
      console.error("[Attendance] load failed", e);
      setError("Could not load attendance. Check your connection and try again.");
    });
  }, [day]);

  const summary = useMemo(() => (data ? summarise(data.students, bySection) : null), [data, bySection]);
  const isToday = day === today;
  const t = summary?.total;
  const pct = t ? percent(t.present.total, t.tracked) : null;

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-screen-xl mx-auto w-full">
      {/* Header + date picker */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
            <ClipboardCheck className="h-7 w-7 text-primary" /> Daily Attendance
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {longDate(day)} · from driver bus scans
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => setDay(shiftDay(day, -1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Input
            type="date"
            value={day}
            max={today}
            onChange={(e) => e.target.value && setDay(e.target.value > today ? today : e.target.value)}
            className="w-[10.5rem]"
            aria-label="Attendance date"
          />
          <Button variant="outline" size="icon" aria-label="Next day" disabled={isToday} onClick={() => setDay(shiftDay(day, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          {isToday ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              Live
            </span>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setDay(today)}>Today</Button>
          )}
        </div>
      </div>

      {error && (
        <Card className="border-destructive/40"><CardContent className="py-4 text-sm text-destructive">{error}</CardContent></Card>
      )}

      {!error && data === undefined && <LoadingState />}

      {!error && data === null && (
        <Card className="surface-card">
          <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
              <CalendarX2 className="h-7 w-7 text-muted-foreground" />
            </div>
            <p className="text-base font-semibold text-foreground">No bus scans for this day</p>
            <p className="max-w-md text-sm text-muted-foreground">
              {isToday
                ? "Counts appear here as soon as drivers start scanning students."
                : "It may have been a holiday, or the drivers' scans were never synced."}
            </p>
          </CardContent>
        </Card>
      )}

      {!error && data && summary && t && (
        <>
          {/* Headline tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <StatTile
              icon={UserCheck} tone="emerald" label="Present" value={t.present.total}
              detail={<GenderSplit boys={t.present.boys} girls={t.present.girls} />}
            />
            <StatTile
              icon={UserX} tone="rose" label="Absent" value={t.absent.total}
              detail={<GenderSplit boys={t.absent.boys} girls={t.absent.girls} />}
            />
            <StatTile
              icon={Users} tone="indigo" label="Attendance" value={pct == null ? "—" : `${pct}%`}
              detail={<span>of {t.tracked} bus students</span>}
              bar={pct ?? 0}
            />
            <StatTile
              icon={BusFront} tone="slate" label="Not tracked" value={t.notTracked}
              detail={<span>no bus transport</span>}
            />
          </div>

          {/* Class-wise table */}
          <Card className="surface-card overflow-hidden">
            <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle className="text-lg">Class-wise</CardTitle>
              <ToggleGroup
                type="single"
                size="sm"
                variant="outline"
                className="justify-start"
                value={bySection ? "section" : "class"}
                onValueChange={(v) => { if (v) { setBySection(v === "section"); setOpen(null); } }}
              >
                <ToggleGroupItem value="class" className="px-3">By class</ToggleGroupItem>
                <ToggleGroupItem value="section" className="px-3">By section</ToggleGroupItem>
              </ToggleGroup>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm tabular-nums">
                  <thead>
                    <tr className="border-y border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <th rowSpan={2} className="px-4 py-2 text-left">Class</th>
                      <th rowSpan={2} className="px-3 py-2 text-right">Bus<br />students</th>
                      <th colSpan={3} className="border-l border-border px-3 pt-2 pb-1 text-center text-emerald-700 dark:text-emerald-400">Present</th>
                      <th colSpan={3} className="border-l border-border px-3 pt-2 pb-1 text-center text-rose-700 dark:text-rose-400">Absent</th>
                      <th rowSpan={2} className="border-l border-border px-4 py-2 text-left w-40">Attendance</th>
                    </tr>
                    <tr className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      <th className="border-l border-border px-3 pb-2 text-right">Boys</th>
                      <th className="px-3 pb-2 text-right">Girls</th>
                      <th className="px-3 pb-2 text-right">Total</th>
                      <th className="border-l border-border px-3 pb-2 text-right">Boys</th>
                      <th className="px-3 pb-2 text-right">Girls</th>
                      <th className="px-3 pb-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.groups.map((g) => (
                      <Fragment key={g.key}>
                        <GroupRow g={g} expanded={open === g.key} onToggle={() => setOpen(open === g.key ? null : g.key)} />
                        {open === g.key && (
                          <tr className="border-b border-border bg-muted/20">
                            <td colSpan={9} className="px-4 py-4"><GroupDetail g={g} /></td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                  <tfoot>
                    <GroupRow g={t} total />
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              A student is present when a driver scanned them on the morning or evening trip, and absent when they use the bus
              and were not scanned. Students without bus transport are not scanned, so they are shown as not tracked.
              {t.present.other + t.absent.other > 0 &&
                ` ${t.present.other + t.absent.other} student(s) have no gender on record and appear only in the totals.`}
              {data.fromRawScans && " This day was built from the raw scans, which are kept for 24 hours."}
            </span>
          </p>
        </>
      )}
    </div>
  );
};

// ─── Pieces ────────────────────────────────────────────────────────────────

const TONES = {
  emerald: "from-emerald-500 to-teal-600",
  rose: "from-rose-500 to-pink-600",
  indigo: "from-indigo-500 to-blue-600",
  slate: "from-slate-400 to-slate-600",
} as const;

function StatTile({ icon: Icon, tone, label, value, detail, bar }: {
  icon: typeof Users; tone: keyof typeof TONES; label: string; value: number | string;
  detail: React.ReactNode; bar?: number;
}) {
  return (
    <Card className="surface-card overflow-hidden">
      <CardContent className="px-4 py-4 sm:px-5 sm:py-5">
        <div className="flex items-center gap-3">
          <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br shadow-md", TONES[tone])}>
            <Icon className="h-5 w-5 text-white" />
          </div>
          <p className="text-sm font-semibold text-muted-foreground">{label}</p>
        </div>
        <div className="mt-3 text-3xl font-extrabold tracking-tight text-foreground tabular-nums">{value}</div>
        <div className="mt-1 text-xs text-muted-foreground">{detail}</div>
        {bar != null && (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-blue-600 transition-all" style={{ width: `${bar}%` }} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function GenderSplit({ boys, girls }: { boys: number; girls: number }) {
  return (
    <span className="tabular-nums">
      <span className="font-semibold text-sky-600 dark:text-sky-400">{boys}</span> boys ·{" "}
      <span className="font-semibold text-pink-600 dark:text-pink-400">{girls}</span> girls
    </span>
  );
}

function pctTone(p: number) {
  if (p >= 90) return "bg-emerald-500";
  if (p >= 75) return "bg-amber-500";
  return "bg-rose-500";
}

function GroupRow({ g, expanded, onToggle, total }: {
  g: GroupSummary; expanded?: boolean; onToggle?: () => void; total?: boolean;
}) {
  const p = percent(g.present.total, g.tracked);
  const label = total ? "Total" : g.section ? `${g.className} – ${g.section}` : g.className;
  return (
    <tr
      onClick={onToggle}
      className={cn(
        "border-b border-border",
        total ? "bg-muted/50 font-bold" : "cursor-pointer transition-colors hover:bg-muted/40",
        expanded && "bg-muted/40",
      )}
    >
      <td className="px-4 py-2.5">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          {!total && <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", !expanded && "-rotate-90")} />}
          {label}
        </span>
        {g.notTracked > 0 && (
          <span className="ml-2 text-[11px] font-normal text-muted-foreground">+{g.notTracked} not tracked</span>
        )}
      </td>
      <td className="px-3 py-2.5 text-right text-muted-foreground">{g.tracked}</td>
      <td className="border-l border-border px-3 py-2.5 text-right">{g.present.boys}</td>
      <td className="px-3 py-2.5 text-right">{g.present.girls}</td>
      <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 dark:text-emerald-400">{g.present.total}</td>
      <td className="border-l border-border px-3 py-2.5 text-right">{g.absent.boys}</td>
      <td className="px-3 py-2.5 text-right">{g.absent.girls}</td>
      <td className="px-3 py-2.5 text-right font-semibold text-rose-700 dark:text-rose-400">{g.absent.total}</td>
      <td className="border-l border-border px-4 py-2.5">
        {p == null ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <div className="flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div className={cn("h-full rounded-full", pctTone(p))} style={{ width: `${p}%` }} />
            </div>
            <span className="w-9 text-right text-xs font-semibold">{p}%</span>
          </div>
        )}
      </td>
    </tr>
  );
}

function GenderDot({ g }: { g: AttendanceStudent["gender"] }) {
  return (
    <span
      title={g === "M" ? "Boy" : g === "F" ? "Girl" : "Gender not recorded"}
      className={cn("h-2 w-2 shrink-0 rounded-full", g === "M" ? "bg-sky-500" : g === "F" ? "bg-pink-500" : "bg-muted-foreground/40")}
    />
  );
}

function GroupDetail({ g }: { g: GroupSummary }) {
  const absent = g.students.filter((s) => !isPresent(s) && s.onBus);
  const present = g.students.filter(isPresent);
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-400">
          Absent ({absent.length})
        </p>
        {absent.length === 0 ? (
          <p className="text-sm text-muted-foreground">Everyone on the bus was scanned.</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {absent.map((s) => (
              <li key={s.id} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs">
                <GenderDot g={s.gender} />
                {s.name || s.id}
                {!g.section && s.section && <span className="text-muted-foreground">{s.section}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
          Present ({present.length})
        </p>
        {present.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one scanned yet.</p>
        ) : (
          <ul className="max-h-64 space-y-1 overflow-y-auto pr-1">
            {present.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-xs">
                <GenderDot g={s.gender} />
                <span className="min-w-0 flex-1 truncate text-foreground">
                  {s.name || s.id}
                  {!g.section && s.section && <span className="ml-1 text-muted-foreground">{s.section}</span>}
                </span>
                {s.morning && (
                  <span className="inline-flex items-center gap-1 text-muted-foreground" title="Morning trip">
                    <Sun className="h-3 w-3 text-amber-500" />{to12h(s.morning)}
                  </span>
                )}
                {s.evening && (
                  <span className="inline-flex items-center gap-1 text-muted-foreground" title="Evening trip">
                    <Moon className="h-3 w-3 text-indigo-500" />{to12h(s.evening)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}

export default Attendance;
