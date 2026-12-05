import { useEffect, useMemo, useState } from "react";
import { BookOpen, Clock, Loader2, Plus, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/contexts/AuthContext";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";
import { cn } from "@/lib/utils";
import {
  deleteHomework, HOMEWORK_KEEP_DAYS, HOMEWORK_LIMITS, HOMEWORK_SUBJECTS, postHomework,
  watchClassHomework, watchClassSections, type HomeworkDoc,
} from "@/lib/homeworkService";

const CUSTOM = "__custom";
type Row = { key: number; subject: string; custom: string; description: string };
let rowKey = 0;
const newRow = (): Row => ({ key: ++rowKey, subject: "", custom: "", description: "" });
const rowSubject = (r: Row) => (r.subject === CUSTOM ? r.custom.trim() : r.subject);

type Post = { key: string; date: string; sections: string[]; items: { subject: string; description: string }[]; ids: string[]; postedBy?: string };

/** One card per post: an admin post (batchId, may span sections) or a teacher post (same minute + section). */
function groupPosts(docs: HomeworkDoc[]): Post[] {
  const map = new Map<string, Post>();
  for (const d of docs) {
    const key = d.batchId ?? `${d.date.slice(0, 16)}_${d.section}`;
    const p = map.get(key) ?? { key, date: d.date, sections: [], items: [], ids: [], postedBy: d.postedBy };
    p.ids.push(d.id);
    if (!p.sections.includes(d.section)) p.sections.push(d.section);
    if (!p.items.some((i) => i.subject === d.subject && i.description === d.description)) {
      p.items.push({ subject: d.subject, description: d.description });
    }
    map.set(key, p);
  }
  return [...map.values()].sort((a, b) => b.date.localeCompare(a.date));
}

function dayLabel(iso: string) {
  const day = iso.slice(0, 10);
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const y = new Date(`${today}T00:00:00Z`);
  y.setUTCDate(y.getUTCDate() - 1);
  if (day === today) return "Today";
  if (day === y.toISOString().slice(0, 10)) return "Yesterday";
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

function timeLabel(iso: string) {
  const [h, m] = iso.slice(11, 16).split(":").map(Number);
  if (Number.isNaN(h)) return "";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export default function HomeworkTab() {
  const { user } = useAuth();
  const [className, setClassName] = useState("");
  const [sections, setSections] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>(() => [newRow()]);
  const [sending, setSending] = useState(false);
  const [sectionMap, setSectionMap] = useState<Map<string, Map<string, number>> | null>(null);
  const [homework, setHomework] = useState<HomeworkDoc[] | undefined>(undefined);
  const [toDelete, setToDelete] = useState<Post | null>(null);

  useEffect(() => watchClassSections(setSectionMap), []);

  useEffect(() => {
    if (!className) return setHomework(undefined);
    setHomework(undefined);
    return watchClassHomework(className, setHomework, (e) => {
      console.error("[Homework] load failed", e);
      toast.error("Could not load homework for this class.");
      setHomework([]);
    });
  }, [className]);

  const classSections = useMemo(
    () => [...(sectionMap?.get(className) ?? new Map<string, number>()).entries()].sort(([a], [b]) => a.localeCompare(b)),
    [sectionMap, className],
  );
  const studentCount = classSections.filter(([s]) => sections.includes(s)).reduce((n, [, c]) => n + c, 0);
  const filled = rows.filter((r) => rowSubject(r) && r.description.trim());
  const posts = useMemo(() => groupPosts(homework ?? []), [homework]);

  const chooseClass = (c: string) => {
    setClassName(c);
    const secs = [...(sectionMap?.get(c)?.keys() ?? [])];
    setSections(secs.length === 1 ? secs : []);
  };
  const toggleSection = (s: string) =>
    setSections((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  const updateRow = (key: number, patch: Partial<Row>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const send = async () => {
    if (!className || sections.length === 0 || filled.length === 0) return;
    setSending(true);
    try {
      const res = await postHomework({
        className,
        sections,
        items: filled.map((r) => ({ subject: rowSubject(r), description: r.description.trim() })),
        postedBy: user?.displayName || user?.email || "Admin",
      });
      toast.success(
        `Homework sent to Class ${className} ${sections.join(", ")}`,
        { description: res.notifiedDevices > 0 ? `Notified ${res.notifiedDevices} parent device${res.notifiedDevices === 1 ? "" : "s"}.` : "Saved. No parent devices to notify yet." },
      );
      setRows([newRow()]);
    } catch (e) {
      console.error("[Homework] send failed", e);
      toast.error("Could not send homework", { description: (e as Error).message });
    } finally {
      setSending(false);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteHomework(toDelete.ids);
      toast.success("Homework deleted. Parents won't see it any more.");
    } catch (e) {
      toast.error("Could not delete homework", { description: (e as Error).message });
    } finally {
      setToDelete(null);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* ── Compose ── */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2"><Send className="h-5 w-5 text-primary" /> Post homework</CardTitle>
          <p className="text-sm text-muted-foreground">Parents of the chosen sections get a notification in the app.</p>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label>Class</Label>
            <Select value={className} onValueChange={chooseClass}>
              <SelectTrigger className="w-full sm:w-56"><SelectValue placeholder="Choose class" /></SelectTrigger>
              <SelectContent>
                {CLASS_OPTIONS.map((c) => <SelectItem key={c} value={c}>Class {c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {className && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Sections</Label>
                {classSections.length > 1 && (
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline"
                    onClick={() => setSections(sections.length === classSections.length ? [] : classSections.map(([s]) => s))}
                  >
                    {sections.length === classSections.length ? "Clear" : "Select all"}
                  </button>
                )}
              </div>
              {sectionMap === null ? (
                <Skeleton className="h-9 w-48" />
              ) : classSections.length === 0 ? (
                <p className="text-sm text-muted-foreground">No students with a section in Class {className}.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {classSections.map(([s, count]) => {
                    const on = sections.includes(s);
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleSection(s)}
                        className={cn(
                          "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                          on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted",
                        )}
                      >
                        {s} <span className={cn("ml-1 text-xs", on ? "opacity-80" : "text-muted-foreground")}>{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <Label>Homework</Label>
            {rows.map((r, i) => (
              <div key={r.key} className="rounded-xl border bg-muted/30 p-3 space-y-2">
                <div className="flex gap-2">
                  <Select value={r.subject} onValueChange={(v) => updateRow(r.key, { subject: v })}>
                    <SelectTrigger className="flex-1"><SelectValue placeholder="Subject" /></SelectTrigger>
                    <SelectContent>
                      {HOMEWORK_SUBJECTS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                      <SelectItem value={CUSTOM}>Other…</SelectItem>
                    </SelectContent>
                  </Select>
                  {rows.length > 1 && (
                    <Button variant="ghost" size="icon" aria-label={`Remove subject ${i + 1}`} onClick={() => setRows((p) => p.filter((x) => x.key !== r.key))}>
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                {r.subject === CUSTOM && (
                  <Input
                    placeholder="Subject name"
                    value={r.custom}
                    maxLength={HOMEWORK_LIMITS.maxSubjectLength}
                    onChange={(e) => updateRow(r.key, { custom: e.target.value })}
                  />
                )}
                <Textarea
                  placeholder="e.g. Write page 24, exercise 3 in the notebook"
                  rows={3}
                  value={r.description}
                  maxLength={HOMEWORK_LIMITS.maxDescriptionLength}
                  onChange={(e) => updateRow(r.key, { description: e.target.value })}
                />
              </div>
            ))}
            {rows.length < HOMEWORK_LIMITS.maxItems && (
              <Button variant="outline" size="sm" onClick={() => setRows((p) => [...p, newRow()])}>
                <Plus className="h-4 w-4 mr-1" /> Add subject
              </Button>
            )}
          </div>

          <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              {!className ? "Choose a class to start."
                : sections.length === 0 ? "Choose at least one section."
                : filled.length === 0 ? "Add a subject and its homework."
                : `${filled.length} subject${filled.length === 1 ? "" : "s"} → Class ${className} ${sections.join(", ")} · ${studentCount} student${studentCount === 1 ? "" : "s"}`}
            </p>
            <Button onClick={send} disabled={sending || !className || sections.length === 0 || filled.length === 0}>
              {sending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
              Send homework
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ── Recent ── */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-lg flex items-center gap-2"><Clock className="h-5 w-5 text-primary" /> Last {HOMEWORK_KEEP_DAYS} days</CardTitle>
          <p className="text-sm text-muted-foreground">Older homework is deleted automatically every night.</p>
        </CardHeader>
        <CardContent>
          {!className ? (
            <Empty text="Choose a class to see its homework." />
          ) : homework === undefined ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
          ) : posts.length === 0 ? (
            <Empty text={`No homework for Class ${className} in the last ${HOMEWORK_KEEP_DAYS} days.`} />
          ) : (
            <ul className="space-y-3">
              {posts.map((p) => (
                <li key={p.key} className="rounded-xl border p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold text-foreground">{dayLabel(p.date)}</span>
                      <span className="text-muted-foreground">{timeLabel(p.date)}</span>
                      {p.sections.sort().map((s) => <Badge key={s} variant="secondary">{className} {s}</Badge>)}
                    </div>
                    <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive" aria-label="Delete homework" onClick={() => setToDelete(p)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <dl className="mt-2 space-y-2">
                    {p.items.map((it, i) => (
                      <div key={i}>
                        <dt className="text-sm font-semibold text-foreground">{it.subject}</dt>
                        <dd className="whitespace-pre-wrap text-sm text-muted-foreground">{it.description}</dd>
                      </div>
                    ))}
                  </dl>
                  {p.postedBy && <p className="mt-2 text-xs text-muted-foreground">by {p.postedBy}</p>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this homework?</AlertDialogTitle>
            <AlertDialogDescription>
              It will be removed from the parent app for Class {className} {toDelete?.sections.join(", ")}. A notification already sent can't be taken back.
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

function Empty({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-center">
      <BookOpen className="h-8 w-8 text-muted-foreground/60" />
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
