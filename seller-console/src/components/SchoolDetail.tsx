// Side panel for one school: license, usage, the action buttons and its history.
import { useCallback, useEffect, useState } from "react";
import { CalendarClock, CalendarPlus, CirclePause, CirclePlay, IndianRupee, Loader2, Timer } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Backend, LicenseEvent, SchoolStats, SchoolSummary } from "../lib/backend";
import { formatDate, formatDateTime, formatInr, statusFor, statusLabel } from "../lib/consoleLogic";
import { StatusPill } from "./StatusPill";
import type { ActionKind } from "./ActionDialog";

interface Props {
  school: SchoolSummary | null;
  backend: Backend;
  nowMs: number;
  /** Bumped after every saved change so the history reloads. */
  revision: number;
  onClose: () => void;
  onAction: (kind: ActionKind) => void;
}

const PLAN_NAMES = { trial: "Free trial", paid: "Paid", unlimited: "Own school (no limit)", none: "Not activated" } as const;

const EVENT_TEXT: Record<LicenseEvent["type"], string> = {
  trial_started: "Trial started",
  plan_extended: "Plan extended",
  payment: "Payment received",
  paused: "Paused",
  resumed: "Resumed",
  grace_changed: "Grace days changed",
};

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

function ago(ms: number, nowMs: number): string {
  const mins = Math.max(0, Math.round((nowMs - ms) / 60_000));
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

export function SchoolDetail({ school, backend, nowMs, revision, onClose, onAction }: Props) {
  const [stats, setStats] = useState<SchoolStats | null>(null);
  const [statsError, setStatsError] = useState("");
  const [events, setEvents] = useState<LicenseEvent[] | null>(null);
  const [eventsError, setEventsError] = useState("");
  const projectId = school?.projectId ?? null;

  const loadStats = useCallback(async (id: string) => {
    setStats(null);
    setStatsError("");
    try {
      setStats(await backend.stats(id));
    } catch (e) {
      setStatsError(e instanceof Error ? e.message : String(e));
    }
  }, [backend]);

  useEffect(() => {
    if (projectId && school?.isSchool && !school.error) void loadStats(projectId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId, loadStats]);

  useEffect(() => {
    if (!projectId) return;
    let live = true;
    setEventsError("");
    backend
      .events(projectId)
      .then((list) => live && setEvents(list))
      .catch((e) => live && setEventsError(e instanceof Error ? e.message : String(e)));
    return () => {
      live = false;
    };
  }, [projectId, backend, revision]);

  useEffect(() => {
    if (!projectId) setEvents(null);
  }, [projectId]);

  const license = school?.license;
  const status = license ? statusFor(license, nowMs) : null;
  const pill = status ? statusLabel(status) : null;
  const ownSchool = license?.plan === "unlimited";
  const name = school?.profile?.name || school?.displayName || "";

  return (
    <Sheet open={school !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {school && license && status && pill && (
          <div className="space-y-6">
            <SheetHeader className="space-y-1 text-left">
              <SheetTitle className="pr-6 leading-snug">{name}</SheetTitle>
              <SheetDescription className="font-mono text-xs">{school.projectId}</SheetDescription>
              <div className="pt-1">
                <StatusPill {...pill} />
              </div>
            </SheetHeader>

            {school.error && (
              <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                {school.error}
              </p>
            )}

            <section aria-labelledby="lic-h">
              <h3 id="lic-h" className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                License
              </h3>
              <dl className="divide-y rounded-lg border px-3">
                <Row label="Plan">{PLAN_NAMES[license.plan]}</Row>
                {!ownSchool && <Row label="Ends on">{formatDate(license.validUntilMs)}</Row>}
                {status.state === "expiring" || status.state === "active" ? (
                  status.daysLeft !== null && <Row label="Days left">{status.daysLeft}</Row>
                ) : null}
                {status.state === "grace" && (
                  <Row label="Pauses on">
                    {formatDate(status.graceEndsAtMs)} (in {status.daysLeft} day{status.daysLeft === 1 ? "" : "s"})
                  </Row>
                )}
                {!ownSchool && <Row label="Grace days">{license.graceDays}</Row>}
                {license.paused && <Row label="Pause reason">{license.pauseReason || "—"}</Row>}
              </dl>
            </section>

            {ownSchool ? (
              <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                This is your own school. It never expires and can't be paused from here.
              </p>
            ) : (
              <section aria-labelledby="act-h" className="space-y-2">
                <h3 id="act-h" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Actions
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {(license.plan === "none" || license.plan === "trial") && (
                    <Button variant="outline" onClick={() => onAction("trial")}>
                      <Timer className="mr-2 h-4 w-4" />
                      {license.plan === "trial" ? "New trial" : "Start trial"}
                    </Button>
                  )}
                  <Button onClick={() => onAction("extend")}>
                    <CalendarPlus className="mr-2 h-4 w-4" />
                    {license.plan === "paid" ? "Extend plan" : "Start paid"}
                  </Button>
                  <Button variant="outline" onClick={() => onAction("payment")}>
                    <IndianRupee className="mr-2 h-4 w-4" />
                    Record payment
                  </Button>
                  <Button variant="outline" onClick={() => onAction("graceDays")}>
                    <CalendarClock className="mr-2 h-4 w-4" />
                    Grace days
                  </Button>
                </div>
                {license.paused ? (
                  <Button variant="outline" className="w-full border-emerald-600/40 text-emerald-700 dark:text-emerald-300" onClick={() => onAction("resume")}>
                    <CirclePlay className="mr-2 h-4 w-4" />
                    Resume school
                  </Button>
                ) : (
                  <Button variant="destructive" className="w-full" onClick={() => onAction("pause")}>
                    <CirclePause className="mr-2 h-4 w-4" />
                    Pause now
                  </Button>
                )}
              </section>
            )}

            {school.isSchool && !school.error && (
              <section aria-labelledby="use-h">
                <h3 id="use-h" className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Usage
                </h3>
                {statsError ? (
                  <p className="text-sm text-destructive">
                    {statsError}{" "}
                    <button type="button" className="underline" onClick={() => projectId && loadStats(projectId)}>
                      Try again
                    </button>
                  </p>
                ) : !stats ? (
                  <div className="grid grid-cols-3 gap-2">
                    {[0, 1, 2].map((i) => (
                      <Skeleton key={i} className="h-16" />
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { label: "Students", value: stats.students },
                        { label: "Staff", value: stats.staff },
                        { label: "Buses", value: stats.buses },
                      ].map((s) => (
                        <div key={s.label} className="rounded-lg border p-3 text-center">
                          <div className="text-xl font-semibold tabular-nums">{s.value.toLocaleString("en-IN")}</div>
                          <div className="text-xs text-muted-foreground">{s.label}</div>
                        </div>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Admin last active: {stats.lastAdminActivityMs ? ago(stats.lastAdminActivityMs, nowMs) : "never"}
                    </p>
                  </>
                )}
              </section>
            )}

            <section aria-labelledby="his-h">
              <h3 id="his-h" className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                History
              </h3>
              {eventsError ? (
                <p className="text-sm text-destructive">{eventsError}</p>
              ) : events === null ? (
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-label="Loading history" />
              ) : events.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing yet.</p>
              ) : (
                <ol className="space-y-3 border-l pl-4">
                  {events.map((e) => (
                    <li key={e.id} className="relative text-sm">
                      <span aria-hidden className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-primary" />
                      <div className="font-medium">
                        {EVENT_TEXT[e.type] ?? e.type}
                        {e.amount !== null && <span className="ml-1">{formatInr(e.amount)}</span>}
                      </div>
                      <div className="text-muted-foreground">
                        {[
                          e.note,
                          e.endAfterMs !== null ? `until ${formatDate(e.endAfterMs)}` : "",
                          e.reference,
                          e.paidOnMs !== null && e.type === "payment" ? `paid ${formatDate(e.paidOnMs)}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatDateTime(e.atMs)}
                        {e.by ? ` · ${e.by}` : ""}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
