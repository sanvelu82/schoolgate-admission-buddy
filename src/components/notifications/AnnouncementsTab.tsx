import { useEffect, useMemo, useState } from "react";
import {
  Bus, Check, Clock, GraduationCap, Loader2, MapPin, Megaphone, Route as RouteIcon, School, Search, Send,
  Trash2, User, Users, X, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";
import { cn } from "@/lib/utils";
import { sharedStudentsQuery } from "@/lib/firestoreService";
import { subscribeRoutes, subscribeStops } from "@/lib/transportService";
import { subscribeStaff } from "@/lib/facultyService";
import { useSchoolProfile } from "@/lib/schoolProfileService";
import {
  ANNOUNCEMENT_CATEGORIES, ANNOUNCEMENT_KEEP_DAYS, ANNOUNCEMENT_LIMITS, ANNOUNCEMENT_TEMPLATES, AUDIENCE_KINDS,
  audienceLabel, busKey, CATEGORY_INFO, deleteAnnouncement, sendAnnouncement, STAFF_ROLE_LABELS, STAFF_ROLES,
  staffInAudience, studentsInAudience, watchSentAnnouncements,
  type AnnouncementCategory, type Audience, type AudienceKind, type RouteLite, type SentAnnouncement,
  type StaffLite, type StaffRoleKey, type StudentLite,
} from "@/lib/announcementService";

const KIND_ICON: Record<AudienceKind, LucideIcon> = {
  school: School, classes: GraduationCap, students: User, bus: Bus, stop: MapPin, route: RouteIcon, staff: Users,
};

const CATEGORY_STYLE: Record<AnnouncementCategory, string> = {
  general: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200",
  fee: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200",
  transport: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200",
  academic: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200",
  urgent: "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200",
};

const s = (v: unknown) => (v == null ? "" : String(v).trim());

/** Starts a Firestore listener the first time `enabled` is true and keeps it for the page's life. */
function useLazyList<T>(enabled: boolean, subscribe: (cb: (items: T[]) => void) => () => void): T[] | null {
  const [items, setItems] = useState<T[] | null>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => { if (enabled) setStarted(true); }, [enabled]);
  useEffect(() => (started ? subscribe(setItems) : undefined), [started]); // eslint-disable-line react-hooks/exhaustive-deps
  return items;
}

export default function AnnouncementsTab() {
  const { user } = useAuth();
  const school = useSchoolProfile();

  // ── Form ──
  const [kind, setKind] = useState<AudienceKind>("school");
  const [classes, setClasses] = useState<string[]>([]);
  const [sections, setSections] = useState<string[]>([]);
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [buses, setBuses] = useState<string[]>([]);
  const [stopIds, setStopIds] = useState<string[]>([]);
  const [routeIds, setRouteIds] = useState<string[]>([]);
  const [roles, setRoles] = useState<StaffRoleKey[]>(["teacher", "principal"]);
  const [category, setCategory] = useState<AnnouncementCategory>("general");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);

  // ── Data (students always — shared, cached listener; the rest only when needed) ──
  const [students, setStudents] = useState<StudentLite[] | null>(null);
  useEffect(() => sharedStudentsQuery.listen((snap) => setStudents(snap.docs.map((d) => ({
    id: d.id,
    name: s(d.get("studentFullName") || d.get("name")),
    regNo: s(d.get("registrationNumber") || d.get("admissionNumber")),
    className: s(d.get("classApplyingFor")),
    section: s(d.get("section")),
    stopId: s(d.get("stopId")),
    bus: s(d.get("vanNumber")),
    parentId: s(d.get("parentId") || d.get("parentID")),
  })).sort((a, b) => a.name.localeCompare(b.name)))), []);

  const stops = useLazyList<{ id: string; name: string; busNumber: string }>(kind === "stop", (cb) =>
    subscribeStops((list) => cb(list.map((x) => ({ id: x.id ?? "", name: x.name, busNumber: x.busNumber ?? "" })).sort((a, b) => a.name.localeCompare(b.name)))));
  const routes = useLazyList<RouteLite>(kind === "route", (cb) =>
    subscribeRoutes((list) => cb(list.map((r) => ({ id: r.id ?? "", name: r.routeName, busNumber: r.busNumber, stopIds: r.stopIds ?? [] })))));
  const staff = useLazyList<StaffLite>(kind === "staff", (cb) =>
    subscribeStaff((list) => cb(list.filter((m) => m.isActive !== false).map((m) => ({ id: m.id ?? "", role: m.role })))));

  const [history, setHistory] = useState<SentAnnouncement[] | undefined>(undefined);
  useEffect(() => watchSentAnnouncements(setHistory, (e) => {
    console.error("[Announcements] history failed", e);
    setHistory([]);
  }), []);

  // ── Audience + reach ──
  const audience: Audience = useMemo(() => {
    const names = (ids: string[], from: { id: string; name: string }[] | null) => ids.map((id) => from?.find((x) => x.id === id)?.name ?? "").filter(Boolean);
    switch (kind) {
      case "school": return { kind };
      case "classes": return classes.length === 1 && sections.length ? { kind, classes, sections } : { kind, classes };
      case "students": return { kind, studentIds, names: names(studentIds, students) };
      case "bus": return { kind, buses };
      case "stop": return { kind, stopIds, names: names(stopIds, stops) };
      case "route": return { kind, routeIds, names: routeIds.map((id) => routes?.find((r) => r.id === id)).filter(Boolean).map((r) => `${r!.busNumber} · ${r!.name}`) };
      case "staff": return { kind, roles };
    }
  }, [kind, classes, sections, studentIds, buses, stopIds, routeIds, roles, students, stops, routes]);

  const reached = useMemo(() => (students ? studentsInAudience(audience, students, routes ?? []) : []), [audience, students, routes]);
  const parentCount = useMemo(() => new Set(reached.map((x) => x.parentId).filter(Boolean)).size, [reached]);
  const unlinked = reached.filter((x) => !x.parentId).length;
  const staffReached = kind === "staff" && staff ? staffInAudience(roles, staff).length : 0;
  const audienceEmpty = kind === "staff" ? staffReached === 0 : kind === "school" ? false : reached.length === 0;
  const canSend = !!title.trim() && !!message.trim() && !audienceEmpty && !sending;

  const reachText = kind === "staff"
    ? staff === null ? "Counting staff…" : `${staffReached} staff member${staffReached === 1 ? "" : "s"}`
    : students === null ? "Counting students…"
    : kind === "school" ? `All parents · ${students.length} students`
    : `${reached.length} student${reached.length === 1 ? "" : "s"} · ${parentCount} parent${parentCount === 1 ? "" : "s"}`;

  const applyTemplate = (t: (typeof ANNOUNCEMENT_TEMPLATES)[number]) => {
    setTitle(t.title);
    setMessage(t.message);
    setCategory(t.category);
    if (t.audience && audienceEmptyFor(kind)) setKind(t.audience);
    if (t.roles) setRoles(t.roles);
  };
  const audienceEmptyFor = (k: AudienceKind) =>
    k === "school" || (k === "classes" && !classes.length) || (k === "students" && !studentIds.length) ||
    (k === "bus" && !buses.length) || (k === "stop" && !stopIds.length) || (k === "route" && !routeIds.length);

  const send = async () => {
    setSending(true);
    try {
      const res = await sendAnnouncement({ title, message, category, audience, sentBy: user?.displayName || user?.email || "Admin" });
      toast.success("Announcement sent", {
        description: res.notifiedDevices > 0
          ? `Delivered to ${res.notifiedDevices} device${res.notifiedDevices === 1 ? "" : "s"}. It's also in their app inbox.`
          : "Saved to their app inbox. No devices to notify right now.",
      });
      setTitle("");
      setMessage("");
      setConfirming(false);
    } catch (e) {
      toast.error("Could not send the announcement", { description: (e as Error).message });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      {/* ── Compose ── */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2"><Megaphone className="h-5 w-5 text-primary" /> New announcement</CardTitle>
          <p className="text-sm text-muted-foreground">Goes to the app inbox and as a notification on their phones.</p>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Audience */}
          <section className="space-y-3">
            <Label className="text-sm font-semibold">Who should get it?</Label>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7" role="radiogroup" aria-label="Audience">
              {AUDIENCE_KINDS.map(({ kind: k, label }) => {
                const Icon = KIND_ICON[k];
                const on = kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setKind(k)}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors",
                      on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="leading-tight text-center">{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl border bg-muted/20 p-3">
              {kind === "school" && <p className="text-sm text-muted-foreground">Every parent with the app gets this announcement.</p>}
              {kind === "classes" && (
                <ClassPicker students={students} classes={classes} setClasses={(c) => { setClasses(c); setSections([]); }} sections={sections} setSections={setSections} />
              )}
              {kind === "students" && <StudentPicker students={students} selected={studentIds} setSelected={setStudentIds} />}
              {kind === "bus" && <BusPicker students={students} selected={buses} setSelected={setBuses} />}
              {kind === "stop" && <StopPicker stops={stops} students={students} selected={stopIds} setSelected={setStopIds} />}
              {kind === "route" && <RoutePicker routes={routes} students={students} selected={routeIds} setSelected={setRouteIds} />}
              {kind === "staff" && <StaffPicker staff={staff} roles={roles} setRoles={setRoles} />}
            </div>
          </section>

          {/* Message */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Label className="text-sm font-semibold mr-1">Message</Label>
              <span className="text-xs text-muted-foreground">Start from:</span>
              {ANNOUNCEMENT_TEMPLATES.map((t) => (
                <button key={t.label} type="button" onClick={() => applyTemplate(t)} className="rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
                  {CATEGORY_INFO[t.category].emoji} {t.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Category">
              {ANNOUNCEMENT_CATEGORIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={category === c}
                  onClick={() => setCategory(c)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-all",
                    category === c ? cn(CATEGORY_STYLE[c], "border-transparent ring-2 ring-primary/40") : "border-border text-muted-foreground hover:bg-muted",
                  )}
                >
                  {CATEGORY_INFO[c].emoji} {CATEGORY_INFO[c].label}
                </button>
              ))}
            </div>
            <Input placeholder="Title, e.g. Bus 3 delayed" value={title} maxLength={ANNOUNCEMENT_LIMITS.maxTitle} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
            <div className="relative">
              <Textarea
                rows={5}
                placeholder="Write what parents or staff need to know…"
                value={message}
                maxLength={ANNOUNCEMENT_LIMITS.maxMessage}
                onChange={(e) => setMessage(e.target.value)}
                aria-label="Message"
              />
              <span className="pointer-events-none absolute bottom-2 right-3 text-[11px] tabular-nums text-muted-foreground">
                {message.length}/{ANNOUNCEMENT_LIMITS.maxMessage}
              </span>
            </div>
          </section>

          {/* Reach + send */}
          <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">{audienceEmpty ? "Choose who should get it" : reachText}</p>
              <p className="truncate text-xs text-muted-foreground">
                {audienceEmpty ? "Pick the audience above" : audienceLabel(audience)}
                {unlinked > 0 && kind !== "school" && ` · ${unlinked} student${unlinked === 1 ? "" : "s"} without a linked parent`}
              </p>
            </div>
            <Button onClick={() => setConfirming(true)} disabled={!canSend} className="shrink-0">
              <Send className="h-4 w-4 mr-2" /> Review & send
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ── History ── */}
      <HistoryCard history={history} />

      {/* ── Confirm ── */}
      <AlertDialog open={confirming} onOpenChange={(o) => !sending && setConfirming(o)}>
        <AlertDialogContent className="sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Send this announcement?</AlertDialogTitle>
            <AlertDialogDescription>
              To <span className="font-semibold text-foreground">{audienceLabel(audience)}</span> — {reachText}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {/* Phone-style preview */}
          <div className="rounded-2xl bg-muted/60 p-3">
            <div className="flex gap-3 rounded-xl bg-card p-3 shadow-sm">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-lg">{CATEGORY_INFO[category].emoji}</div>
              <div className="min-w-0">
                <p className="text-[11px] text-muted-foreground">{school.appName} · now</p>
                <p className="font-semibold leading-snug">{title}</p>
                <p className="mt-0.5 line-clamp-4 whitespace-pre-wrap text-sm text-muted-foreground">{message}</p>
              </div>
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); send(); }} disabled={sending}>
              {sending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
              Send now
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ── Pickers ─────────────────────────────────────────────────────────────────

function Chip({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
        on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
        className,
      )}
    >
      {children}
    </button>
  );
}

const Count = ({ n, on }: { n: number; on?: boolean }) => (
  <span className={cn("ml-1 text-xs tabular-nums", on ? "opacity-80" : "text-muted-foreground")}>{n}</span>
);

const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function ClassPicker({ students, classes, setClasses, sections, setSections }: {
  students: StudentLite[] | null; classes: string[]; setClasses: (c: string[]) => void; sections: string[]; setSections: (s: string[]) => void;
}) {
  const countByClass = useMemo(() => {
    const m = new Map<string, number>();
    students?.forEach((x) => m.set(x.className, (m.get(x.className) ?? 0) + 1));
    return m;
  }, [students]);
  const sectionCounts = useMemo(() => {
    if (classes.length !== 1) return [];
    const m = new Map<string, number>();
    students?.forEach((x) => x.className === classes[0] && x.section && m.set(x.section, (m.get(x.section) ?? 0) + 1));
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [students, classes]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {CLASS_OPTIONS.map((c) => {
          const on = classes.includes(c);
          return <Chip key={c} on={on} onClick={() => setClasses(CLASS_OPTIONS.filter((x) => (x === c ? !on : classes.includes(x))))}>{c}<Count n={countByClass.get(c) ?? 0} on={on} /></Chip>;
        })}
      </div>
      {sectionCounts.length > 1 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Only some sections of Class {classes[0]}? (leave empty for all)</p>
          <div className="flex flex-wrap gap-2">
            {sectionCounts.map(([sec, n]) => (
              <Chip key={sec} on={sections.includes(sec)} onClick={() => setSections(toggle(sections, sec))}>Section {sec}<Count n={n} on={sections.includes(sec)} /></Chip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function StudentPicker({ students, selected, setSelected }: { students: StudentLite[] | null; selected: string[]; setSelected: (ids: string[]) => void }) {
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map((students ?? []).map((x) => [x.id, x])), [students]);
  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term || !students) return [];
    return students.filter((x) => !selected.includes(x.id) && (x.name.toLowerCase().includes(term) || x.regNo.toLowerCase().includes(term))).slice(0, 8);
  }, [q, students, selected]);

  if (!students) return <Skeleton className="h-10 w-full" />;
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search by student name or register number" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {results.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-lg border bg-card">
          {results.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => { setSelected([...selected, x.id]); setQ(""); }} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{x.name}</span>
                  <span className="block text-xs text-muted-foreground">{x.regNo} · Class {x.className} {x.section}</span>
                </span>
                {!x.parentId && <span className="shrink-0 text-[11px] text-amber-600">no parent linked</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim() && results.length === 0 && <p className="text-xs text-muted-foreground">No matching students.</p>}
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selected.map((id) => {
            const x = byId.get(id);
            return (
              <span key={id} className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 pl-3 pr-1 text-sm font-medium text-primary">
                {x?.name ?? id}{x && <span className="text-xs opacity-70">· {x.className}{x.section}</span>}
                <button type="button" aria-label={`Remove ${x?.name ?? id}`} onClick={() => setSelected(selected.filter((v) => v !== id))} className="rounded-full p-0.5 hover:bg-primary/20">
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            );
          })}
        </div>
      ) : <p className="text-xs text-muted-foreground">Search and pick one or more students. Their parents get the message.</p>}
    </div>
  );
}

/**
 * Buses grouped by normalised number: students store the same bus with
 * different case/spacing ("TN29AS5047", "tn29as5047"). Picking a bus selects
 * every stored spelling, so the server's exact-match query misses no one.
 */
function BusPicker({ students, selected, setSelected }: { students: StudentLite[] | null; selected: string[]; setSelected: (b: string[]) => void }) {
  const groups = useMemo(() => {
    const m = new Map<string, { label: string; spellings: Map<string, number>; count: number }>();
    students?.forEach((x) => {
      if (!x.bus) return;
      const key = busKey(x.bus);
      const g = m.get(key) ?? { label: x.bus, spellings: new Map(), count: 0 };
      g.spellings.set(x.bus, (g.spellings.get(x.bus) ?? 0) + 1);
      g.count++;
      m.set(key, g);
    });
    // Show the most common spelling.
    m.forEach((g) => { g.label = [...g.spellings.entries()].sort((a, b) => b[1] - a[1])[0][0]; });
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  }, [students]);
  const selectedKeys = new Set(selected.map(busKey));

  if (!students) return <Skeleton className="h-10 w-full" />;
  if (!groups.length) return <p className="text-sm text-muted-foreground">No students are assigned to a bus.</p>;
  const toggleBus = (key: string) => {
    const next = new Set(selectedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(groups.filter(([k]) => next.has(k)).flatMap(([, g]) => [...g.spellings.keys()]));
  };
  return (
    <div className="flex flex-wrap gap-2">
      {groups.map(([key, g]) => (
        <Chip key={key} on={selectedKeys.has(key)} onClick={() => toggleBus(key)}>
          <Bus className="mr-1 inline h-3.5 w-3.5" />{g.label.toUpperCase()}<Count n={g.count} on={selectedKeys.has(key)} />
        </Chip>
      ))}
    </div>
  );
}

function CheckRow({ on, onClick, title, subtitle, count }: { on: boolean; onClick: () => void; title: string; subtitle?: string; count: number }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={cn("flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted", on && "bg-primary/5")}>
      <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>
        {on && <Check className="h-3 w-3" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{title}</span>
        {subtitle && <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>}
      </span>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{count} student{count === 1 ? "" : "s"}</span>
    </button>
  );
}

function StopPicker({ stops, students, selected, setSelected }: {
  stops: { id: string; name: string; busNumber: string }[] | null; students: StudentLite[] | null; selected: string[]; setSelected: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    students?.forEach((x) => x.stopId && m.set(x.stopId, (m.get(x.stopId) ?? 0) + 1));
    return m;
  }, [students]);
  if (!stops) return <Skeleton className="h-40 w-full" />;
  const term = q.trim().toLowerCase();
  const shown = stops.filter((x) => !term || x.name.toLowerCase().includes(term) || x.busNumber.toLowerCase().includes(term));
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search stops" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="max-h-60 divide-y overflow-y-auto rounded-lg border bg-card">
        {shown.map((x) => (
          <CheckRow key={x.id} on={selected.includes(x.id)} onClick={() => setSelected(toggle(selected, x.id))} title={x.name} subtitle={x.busNumber ? `Bus ${x.busNumber}` : undefined} count={counts.get(x.id) ?? 0} />
        ))}
        {shown.length === 0 && <p className="p-3 text-sm text-muted-foreground">No stops found.</p>}
      </div>
      {selected.length > 0 && <p className="text-xs text-muted-foreground">{selected.length} stop{selected.length === 1 ? "" : "s"} selected</p>}
    </div>
  );
}

function RoutePicker({ routes, students, selected, setSelected }: {
  routes: RouteLite[] | null; students: StudentLite[] | null; selected: string[]; setSelected: (ids: string[]) => void;
}) {
  if (!routes) return <Skeleton className="h-40 w-full" />;
  if (!routes.length) return <p className="text-sm text-muted-foreground">No routes set up yet.</p>;
  const sorted = [...routes].sort((a, b) => a.busNumber.localeCompare(b.busNumber, undefined, { numeric: true }) || a.name.localeCompare(b.name));
  return (
    <div className="max-h-60 divide-y overflow-y-auto rounded-lg border bg-card">
      {sorted.map((r) => {
        const stopSet = new Set(r.stopIds);
        const n = students?.filter((x) => stopSet.has(x.stopId)).length ?? 0;
        return (
          <CheckRow key={r.id} on={selected.includes(r.id)} onClick={() => setSelected(toggle(selected, r.id))} title={`${r.busNumber} · ${r.name}`} subtitle={`${r.stopIds.length} stops`} count={n} />
        );
      })}
    </div>
  );
}

function StaffPicker({ staff, roles, setRoles }: { staff: StaffLite[] | null; roles: StaffRoleKey[]; setRoles: (r: StaffRoleKey[]) => void }) {
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    staff?.forEach((x) => m.set(x.role, (m.get(x.role) ?? 0) + 1));
    return m;
  }, [staff]);
  if (!staff) return <Skeleton className="h-10 w-full" />;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {STAFF_ROLES.map((r) => (
          <Chip key={r} on={roles.includes(r)} onClick={() => setRoles(toggle(roles, r))}>{STAFF_ROLE_LABELS[r]}<Count n={counts.get(r) ?? 0} on={roles.includes(r)} /></Chip>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">They see it in the app (School Notices / bell icon) and get a notification once they log in on the updated app.</p>
    </div>
  );
}

// ── History ─────────────────────────────────────────────────────────────────

function timeAgo(d: Date | null) {
  if (!d) return "";
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) + ", " + d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function HistoryCard({ history }: { history: SentAnnouncement[] | undefined }) {
  const [toDelete, setToDelete] = useState<SentAnnouncement | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const remove = async () => {
    if (!toDelete) return;
    try {
      await deleteAnnouncement(toDelete.id);
      toast.success("Removed from everyone's inbox");
    } catch (e) {
      toast.error("Could not delete", { description: (e as Error).message });
    } finally {
      setToDelete(null);
    }
  };

  return (
    <Card className="h-fit">
      <CardHeader className="pb-4">
        <CardTitle className="text-lg flex items-center gap-2"><Clock className="h-5 w-5 text-primary" /> Sent</CardTitle>
        <p className="text-sm text-muted-foreground">Kept for {ANNOUNCEMENT_KEEP_DAYS} days, then removed automatically.</p>
      </CardHeader>
      <CardContent>
        {history === undefined ? (
          <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
        ) : history.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <Megaphone className="h-8 w-8 text-muted-foreground/60" />
            <p className="text-sm text-muted-foreground">No announcements yet.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {history.map((a) => {
              const expanded = open === a.id;
              return (
                <li key={a.id} className="rounded-xl border p-3">
                  <div className="flex items-start gap-3">
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-base", CATEGORY_STYLE[a.category])}>{CATEGORY_INFO[a.category]?.emoji ?? "📢"}</span>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(expanded ? null : a.id)} aria-expanded={expanded}>
                      <p className="font-semibold leading-snug text-foreground">{a.title}</p>
                      <p className={cn("text-sm text-muted-foreground whitespace-pre-wrap", !expanded && "line-clamp-2")}>{a.message}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <Badge variant="secondary" className="font-medium">{a.audienceLabel}</Badge>
                        <span>{timeAgo(a.createdAt)}</span>
                        {a.status === "sending" ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Sending…</span>
                          : <span className="text-emerald-600 dark:text-emerald-400">{a.notifiedDevices ?? 0} delivered</span>}
                        {a.sentBy && <span>· by {a.sentBy}</span>}
                      </div>
                    </button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" aria-label="Delete announcement" onClick={() => setToDelete(a)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{toDelete?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>It disappears from the app inbox for {toDelete?.audienceLabel}. Notifications already delivered stay on their phones.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
