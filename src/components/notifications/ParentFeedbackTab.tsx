import { useEffect, useMemo, useState } from "react";
import { Bus, Check, CheckCheck, Eye, GraduationCap, Inbox, MessageSquareHeart, Phone, Search, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import {
  deleteFeedback, FEEDBACK_KEEP_DAYS, FEEDBACK_TOPIC_INFO, FEEDBACK_TOPICS, setFeedbackStatus, watchFeedback,
  type FeedbackStatus, type FeedbackTopic, type ParentFeedback,
} from "@/lib/feedbackService";

type Filter = "open" | FeedbackStatus | "all";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "open", label: "To handle" },
  { key: "new", label: "New" },
  { key: "seen", label: "Seen" },
  { key: "resolved", label: "Resolved" },
  { key: "all", label: "All" },
];

const STATUS_STYLE: Record<FeedbackStatus, { label: string; cls: string }> = {
  new: { label: "New", cls: "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200" },
  seen: { label: "Seen", cls: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200" },
  resolved: { label: "Resolved", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-200" },
};

function dayLabel(d: Date | null) {
  if (!d) return "Just now";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - day.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
}

const timeOf = (d: Date | null) => (d ? d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");

export default function ParentFeedbackTab() {
  const { user } = useAuth();
  const [items, setItems] = useState<ParentFeedback[] | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<Filter>("open");
  const [topic, setTopic] = useState<FeedbackTopic | "all">("all");
  const [q, setQ] = useState("");
  const [toDelete, setToDelete] = useState<ParentFeedback | null>(null);

  useEffect(
    () =>
      watchFeedback(
        (list) => { setItems(list); setError(false); },
        () => setError(true),
      ),
    [],
  );

  const counts = useMemo(() => {
    const c = { open: 0, new: 0, seen: 0, resolved: 0, all: 0 } as Record<Filter, number>;
    for (const f of items ?? []) {
      c.all++;
      c[f.status]++;
      if (f.status !== "resolved") c.open++;
    }
    return c;
  }, [items]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (items ?? []).filter((f) => {
      if (filter === "open" ? f.status === "resolved" : filter !== "all" && f.status !== filter) return false;
      if (topic !== "all" && f.topic !== topic) return false;
      if (!needle) return true;
      return [f.parentName, f.parentPhone, f.studentName, f.className, f.message].some((s) => s.toLowerCase().includes(needle));
    });
  }, [items, filter, topic, q]);

  const grouped = useMemo(() => {
    const out: { label: string; list: ParentFeedback[] }[] = [];
    for (const f of shown) {
      const label = dayLabel(f.createdAt);
      if (out.at(-1)?.label === label) out.at(-1)!.list.push(f);
      else out.push({ label, list: [f] });
    }
    return out;
  }, [shown]);

  const by = user?.displayName || user?.email || "Office";

  async function mark(f: ParentFeedback, status: FeedbackStatus) {
    try {
      await setFeedbackStatus(f.id, status, by);
      if (status === "resolved") toast.success(`Marked as resolved: ${f.parentName}`);
    } catch {
      toast.error("Could not update. Please try again.");
    }
  }

  async function confirmDelete() {
    const f = toDelete;
    setToDelete(null);
    if (!f) return;
    try {
      await deleteFeedback(f.id);
      toast.success("Message deleted");
    } catch {
      toast.error("Could not delete. Please try again.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-bold flex items-center gap-2">
          <MessageSquareHeart className="h-5 w-5 text-primary" /> Parent messages
        </h2>
        <p className="text-sm text-muted-foreground">
          Feedback and requests parents send from the app ("Share with School"). Kept for {FEEDBACK_KEEP_DAYS} days, then deleted automatically.
        </p>
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Status">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="radio"
              aria-checked={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                filter === f.key ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {f.label}
              <span className={cn("rounded-full px-1.5 text-xs", filter === f.key ? "bg-white/20" : "bg-muted")}>{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search parent, student, phone or text" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Topic">
        {(["all", ...FEEDBACK_TOPICS] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={topic === t}
            onClick={() => setTopic(t)}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
              topic === t ? "border-primary/40 bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {t === "all" ? "All topics" : `${FEEDBACK_TOPIC_INFO[t].emoji} ${FEEDBACK_TOPIC_INFO[t].label}`}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-destructive">Could not load parent messages. Check your connection and refresh.</p>}

      {!items && !error && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 w-full rounded-xl" />)}
        </div>
      )}

      {items && shown.length === 0 && (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <Inbox className="h-9 w-9 text-muted-foreground" />
            <p className="font-medium">{items.length === 0 ? "No messages from parents yet" : "Nothing here"}</p>
            <p className="text-sm text-muted-foreground">
              {items.length === 0 ? "When a parent uses “Share with School” in the app, it appears here." : "Try another filter."}
            </p>
          </CardContent>
        </Card>
      )}

      {grouped.map((g) => (
        <section key={g.label} className="space-y-2">
          <h3 className="px-1 text-sm font-semibold text-muted-foreground">
            {g.label} <span className="ml-1 text-xs font-medium opacity-70">{g.list.length}</span>
          </h3>
          {g.list.map((f) => {
            const info = FEEDBACK_TOPIC_INFO[f.topic];
            const st = STATUS_STYLE[f.status];
            return (
              <Card key={f.id} className={cn("overflow-hidden", f.status === "new" && "border-l-4 border-l-rose-500")}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">
                      {info.emoji} {info.label}
                    </span>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", st.cls)}>{st.label}</span>
                    <span className="ml-auto text-xs text-muted-foreground">{timeOf(f.createdAt)}</span>
                  </div>

                  <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{f.message}</p>

                  <div className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <User className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{f.parentName}</p>
                        {f.parentPhone ? (
                          <a href={`tel:${f.parentPhone}`} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                            <Phone className="h-3 w-3" /> {f.parentPhone}
                          </a>
                        ) : (
                          <p className="text-xs text-muted-foreground">Parent</p>
                        )}
                      </div>
                    </div>
                    <div className="flex min-w-0 items-start gap-2">
                      <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{f.studentName || "—"}</p>
                        <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          {f.className && <span>Class {f.className}{f.section ? ` - ${f.section}` : ""}</span>}
                          {f.busNumber && <span className="inline-flex items-center gap-1"><Bus className="h-3 w-3" />{f.busNumber}</span>}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {f.status === "new" && (
                      <Button size="sm" variant="outline" onClick={() => mark(f, "seen")} className="gap-1.5">
                        <Eye className="h-4 w-4" /> Mark as seen
                      </Button>
                    )}
                    {f.status !== "resolved" ? (
                      <Button size="sm" onClick={() => mark(f, "resolved")} className="gap-1.5">
                        <CheckCheck className="h-4 w-4" /> Resolved
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" onClick={() => mark(f, "seen")} className="gap-1.5">
                        <Check className="h-4 w-4" /> Reopen
                      </Button>
                    )}
                    {f.handledBy && f.status !== "new" && (
                      <span className="text-xs text-muted-foreground">by {f.handledBy}</span>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setToDelete(f)} className="ml-auto gap-1.5 text-muted-foreground hover:text-destructive" aria-label="Delete message">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </section>
      ))}

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this message?</AlertDialogTitle>
            <AlertDialogDescription>
              The message from {toDelete?.parentName} will be removed now instead of after {FEEDBACK_KEEP_DAYS} days. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
