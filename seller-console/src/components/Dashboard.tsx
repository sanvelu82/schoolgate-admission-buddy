// Main screen: counts, the school list, and the side panel + dialogs.
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, ChevronRight, LogOut, RefreshCw, Search, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { Backend, SchoolSummary } from "../lib/backend";
import { RestError } from "../lib/firestoreRest";
import { dashboardCounts, formatDate, sortForDashboard, statusFor, statusLabel, type LicenseAction } from "../lib/consoleLogic";
import { loadSettings, saveSettings, supportIsSet, type ConsoleSettings } from "../lib/settings";
import { StatusPill } from "./StatusPill";
import { SchoolDetail } from "./SchoolDetail";
import { ActionDialog, type ActionKind } from "./ActionDialog";
import { SettingsDialog } from "./SettingsDialog";

interface Props {
  backend: Backend;
  email: string;
  onSignOut: () => void;
  /** Called when Google says the sign-in has expired. */
  onExpired: () => void;
}

type Filter = "all" | "attention" | "trial" | "paused";
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "attention", label: "Needs attention" },
  { key: "trial", label: "On trial" },
  { key: "paused", label: "Paused" },
];

const ACTION_DONE: Record<ActionKind, string> = {
  trial: "Trial started",
  extend: "Plan updated",
  payment: "Payment saved",
  pause: "School paused",
  resume: "School resumed",
  graceDays: "Grace days saved",
};

function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function Dashboard({ backend, email, onSignOut, onExpired }: Props) {
  const nowMs = useNow();
  const [schools, setSchools] = useState<SchoolSummary[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [action, setAction] = useState<ActionKind | null>(null);
  const [revision, setRevision] = useState(0);
  const [settings, setSettings] = useState<ConsoleSettings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const handleError = useCallback(
    (e: unknown): string => {
      if (e instanceof RestError && e.status === 401) {
        onExpired();
        return "Your Google sign-in has expired.";
      }
      return e instanceof Error ? e.message : String(e);
    },
    [onExpired],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      setSchools(await backend.listSchools());
    } catch (e) {
      setLoadError(handleError(e));
    } finally {
      setLoading(false);
    }
  }, [backend, handleError]);

  useEffect(() => {
    void load();
  }, [load]);

  const schoolRows = useMemo(() => (schools ?? []).filter((s) => s.isSchool), [schools]);
  const otherProjects = useMemo(() => (schools ?? []).filter((s) => !s.isSchool), [schools]);
  const counts = useMemo(() => dashboardCounts(schoolRows, nowMs), [schoolRows, nowMs]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = schoolRows.filter((s) => {
      if (q && !`${s.profile?.name ?? ""} ${s.displayName} ${s.projectId}`.toLowerCase().includes(q)) return false;
      const st = statusFor(s.license, nowMs);
      if (filter === "attention") return st.state === "grace" || st.state === "expiring" || st.state === "paused";
      if (filter === "trial") return s.license.plan === "trial";
      if (filter === "paused") return st.state === "paused";
      return true;
    });
    return sortForDashboard(rows, nowMs);
  }, [schoolRows, query, filter, nowMs]);

  const open = schools?.find((s) => s.projectId === openId) ?? null;

  const apply = async (a: LicenseAction) => {
    if (!open) return;
    try {
      const license = await backend.apply(open, a, { support: settings.support, by: email || "seller", nowMs: Date.now() });
      setSchools((list) =>
        (list ?? []).map((s) =>
          s.projectId === open.projectId
            ? { ...s, license, licenseExists: true, isSchool: true }
            : s,
        ),
      );
      setRevision((r) => r + 1);
      toast.success(ACTION_DONE[a.kind], { description: open.profile?.name || open.displayName });
    } catch (e) {
      throw new Error(handleError(e));
    }
  };

  const stat = (label: string, value: number, tone?: string) => (
    <Card key={label}>
      <CardContent className="p-4">
        <div className={cn("text-2xl font-semibold tabular-nums", tone)}>{schools ? value : "–"}</div>
        <div className="text-sm text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  );

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          <div className="min-w-0 flex-1">
            <div className="font-semibold leading-tight">Danube Console</div>
            <div className="truncate text-xs text-muted-foreground">{backend.demo ? "Demo — nothing is saved" : email}</div>
          </div>
          <Button variant="ghost" size="icon" onClick={load} disabled={loading} aria-label="Refresh">
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <Settings className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={onSignOut} aria-label="Sign out">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        {backend.demo && (
          <p className="rounded-lg border border-sky-300/60 bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-500/10 dark:text-sky-200">
            Demo mode: these schools are made up and changes disappear when you reload.
          </p>
        )}
        {!supportIsSet(settings) && (
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex w-full items-center gap-2 rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-left text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Add your phone or email in Settings, so schools know whom to call when their plan is ending or paused.
          </button>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {stat("Schools", counts.total)}
          {stat("Running", counts.running, "text-emerald-600 dark:text-emerald-400")}
          {stat("On trial", counts.trials)}
          {stat("Ending soon", counts.endingSoon, counts.endingSoon ? "text-amber-600 dark:text-amber-400" : undefined)}
          {stat("Paused", counts.paused, counts.paused ? "text-red-600 dark:text-red-400" : undefined)}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search schools" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search schools" />
          </div>
          <div role="radiogroup" aria-label="Filter schools" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                role="radio"
                aria-checked={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={cn(
                  "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                  filter === f.key ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {loadError && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
            <span>{loadError}</span>
            <Button size="sm" variant="outline" onClick={load}>
              Try again
            </Button>
          </div>
        )}

        <Card className="overflow-hidden">
          {schools === null && !loadError ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {schoolRows.length === 0 ? "No schools yet. Create a Firebase project for a school, then start its trial here." : "No schools match."}
            </p>
          ) : (
            <ul className="divide-y">
              {visible.map((s) => {
                const st = statusFor(s.license, nowMs);
                const pill = statusLabel(st);
                const own = s.license.plan === "unlimited";
                return (
                  <li key={s.projectId}>
                    <button
                      type="button"
                      onClick={() => setOpenId(s.projectId)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{s.profile?.name || s.displayName}</div>
                        <div className="truncate font-mono text-xs text-muted-foreground">{s.projectId}</div>
                      </div>
                      <div className="hidden w-32 text-right text-sm sm:block">
                        {own ? (
                          <span className="text-muted-foreground">No end date</span>
                        ) : (
                          <>
                            <div>{formatDate(s.license.validUntilMs)}</div>
                            {st.daysLeft !== null && st.state !== "paused" && (
                              <div className={cn("text-xs", st.state === "grace" ? "text-red-600 dark:text-red-400" : "text-muted-foreground")}>{st.state === "grace" ? `pauses in ${st.daysLeft} day${st.daysLeft === 1 ? "" : "s"}` : `${st.daysLeft} day${st.daysLeft === 1 ? "" : "s"} left`}</div>
                            )}
                          </>
                        )}
                      </div>
                      <div className="w-28 text-right">
                        <StatusPill {...pill} />
                      </div>
                      {s.error && <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-label="Couldn't read this project" />}
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {otherProjects.length > 0 && (
          <details className="rounded-lg border bg-card">
            <summary className="cursor-pointer px-4 py-3 text-sm font-medium">
              Other Firebase projects ({otherProjects.length}) — not set up as schools
            </summary>
            <ul className="divide-y border-t">
              {otherProjects.map((p) => (
                <li key={p.projectId} className="flex items-center gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{p.displayName}</div>
                    <div className="truncate font-mono text-xs text-muted-foreground">{p.error ? p.error : p.projectId}</div>
                  </div>
                  {!p.error && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setOpenId(p.projectId);
                        setAction("trial");
                      }}
                    >
                      Start trial
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </main>

      <SchoolDetail school={open} backend={backend} nowMs={nowMs} revision={revision} onClose={() => setOpenId(null)} onAction={setAction} />

      {open && (
        <ActionDialog
          kind={action}
          schoolName={open.profile?.name || open.displayName}
          license={open.license}
          defaultTrialDays={settings.defaultTrialDays}
          nowMs={nowMs}
          onClose={() => setAction(null)}
          onApply={apply}
        />
      )}

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(s) => {
          saveSettings(s);
          setSettings(s);
          toast.success("Settings saved");
        }}
      />
    </div>
  );
}
