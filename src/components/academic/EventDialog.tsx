import { useEffect, useState } from "react";
import { BellRing, CalendarClock, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";
import { cn } from "@/lib/utils";
import {
  CALENDAR_LIMITS, deleteEvent, EVENT_TYPE_INFO, EVENT_TYPES, newEventId, normalizeEvent, notifyEvent,
  saveEvent, yearRange, type CalendarEvent, type EventType,
} from "@/lib/calendarService";
import { TYPE_STYLE } from "./calendarUi";

export type EventDraft = Partial<CalendarEvent> & { start: string };

interface Props {
  year: string;
  draft: EventDraft | null; // null = closed; has id = editing
  onClose: () => void;
  author: string;
}

/** Types parents usually need reminding about. */
const REMIND_BY_DEFAULT: EventType[] = ["holiday", "exam", "ptm"];

export default function EventDialog({ year, draft, onClose, author }: Props) {
  const editing = !!draft?.id;
  const [form, setForm] = useState<EventDraft | null>(draft);
  const [notify, setNotify] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setForm(draft ? { type: "event", classes: [], remind: REMIND_BY_DEFAULT.includes(draft.type ?? "event"), ...draft, end: draft.end ?? draft.start } : null);
    setNotify(!draft?.id); // new events notify by default; edits don't
  }, [draft]);

  if (!form) return null;
  const [minDay, maxDay] = yearRange(year);
  const set = (patch: Partial<EventDraft>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const classes = form.classes ?? [];
  const allClasses = classes.length === 0;
  const multiDay = form.end && form.end !== form.start;

  const chooseType = (type: EventType) =>
    set({ type, remind: editing ? form.remind : REMIND_BY_DEFAULT.includes(type) });

  const toggleClass = (c: string) =>
    set({ classes: classes.includes(c) ? classes.filter((x) => x !== c) : CLASS_OPTIONS.filter((x) => x === c || classes.includes(x)) });

  const save = async () => {
    let event: CalendarEvent;
    try {
      event = normalizeEvent({
        ...form,
        id: form.id ?? newEventId(),
        createdBy: form.createdBy ?? author,
        updatedAt: Date.now(),
      }, year);
    } catch (e) {
      toast.error((e as Error).message);
      return;
    }

    setSaving(true);
    try {
      await saveEvent(year, event);
      if (notify) {
        try {
          const res = await notifyEvent(year, event.id, editing ? "updated" : "new");
          toast.success(editing ? "Event updated" : "Event added", {
            description: res.notifiedDevices > 0 ? `Notified ${res.notifiedDevices} parent device${res.notifiedDevices === 1 ? "" : "s"}.` : "Saved. No parent devices to notify.",
          });
        } catch (e) {
          toast.warning("Saved, but parents could not be notified", { description: (e as Error).message });
        }
      } else {
        toast.success(editing ? "Event updated" : "Event added to the calendar");
      }
      onClose();
    } catch (e) {
      toast.error("Could not save the event", { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!form.id) return;
    try {
      await deleteEvent(year, form.id);
      toast.success("Event deleted");
      setConfirmDelete(false);
      onClose();
    } catch (e) {
      toast.error("Could not delete the event", { description: (e as Error).message });
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit event" : "Add to calendar"}</DialogTitle>
            <DialogDescription>Academic year {year.replace("-", "–")} · June to April</DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-1">
            <div className="space-y-2">
              <Label htmlFor="ev-title">Title</Label>
              <Input
                id="ev-title"
                autoFocus
                placeholder="e.g. Parent-Teacher Meeting, Diwali, Quarterly Exams"
                value={form.title ?? ""}
                maxLength={CALENDAR_LIMITS.maxTitle}
                onChange={(e) => set({ title: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label>Type</Label>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Event type">
                {EVENT_TYPES.map((t) => {
                  const on = form.type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => chooseType(t)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-all",
                        on ? cn(TYPE_STYLE[t].chip, "border-transparent ring-2 ring-offset-1 ring-offset-background", TYPE_STYLE[t].ring) : "border-border hover:bg-muted",
                      )}
                    >
                      <span aria-hidden>{EVENT_TYPE_INFO[t].emoji}</span> {EVENT_TYPE_INFO[t].label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="ev-start">{multiDay ? "From" : "Date"}</Label>
                <Input
                  id="ev-start"
                  type="date"
                  min={minDay}
                  max={maxDay}
                  value={form.start}
                  onChange={(e) => {
                    const start = e.target.value;
                    if (!start) return;
                    set({ start, end: !form.end || form.end < start ? start : form.end });
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ev-end">To <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Input
                  id="ev-end"
                  type="date"
                  min={form.start}
                  max={maxDay}
                  value={form.end ?? form.start}
                  onChange={(e) => set({ end: e.target.value || form.start })}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ev-time">Time <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <div className="flex items-center gap-2">
                <Input id="ev-time" type="time" className="w-36" value={form.time ?? ""} onChange={(e) => set({ time: e.target.value })} />
                {form.time && <Button variant="ghost" size="sm" onClick={() => set({ time: "" })}>Clear</Button>}
              </div>
            </div>

            <div className="space-y-2">
              <Label>For</Label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={allClasses}
                  onClick={() => set({ classes: [] })}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                    allClasses ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted",
                  )}
                >
                  All classes
                </button>
                {CLASS_OPTIONS.map((c) => {
                  const on = classes.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleClass(c)}
                      className={cn(
                        "min-w-11 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                        on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted",
                      )}
                    >
                      {c}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ev-desc">Details <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Textarea
                id="ev-desc"
                rows={3}
                placeholder="What parents should know: venue, what to bring, timings…"
                value={form.description ?? ""}
                maxLength={CALENDAR_LIMITS.maxDescription}
                onChange={(e) => set({ description: e.target.value })}
              />
            </div>

            <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
              <label className="flex items-start justify-between gap-4">
                <span className="flex gap-3">
                  <BellRing className="mt-0.5 h-4 w-4 text-primary" />
                  <span>
                    <span className="block text-sm font-medium">{editing ? "Notify parents of this change" : "Notify parents now"}</span>
                    <span className="block text-xs text-muted-foreground">
                      {allClasses ? "All parents" : `Parents of Class ${classes.join(", ")}`} get a notification in the app.
                    </span>
                  </span>
                </span>
                <Switch checked={notify} onCheckedChange={setNotify} />
              </label>
              <label className="flex items-start justify-between gap-4">
                <span className="flex gap-3">
                  <CalendarClock className="mt-0.5 h-4 w-4 text-primary" />
                  <span>
                    <span className="block text-sm font-medium">Remind the day before</span>
                    <span className="block text-xs text-muted-foreground">Sent at 6 PM the evening before it starts.</span>
                  </span>
                </span>
                <Switch checked={!!form.remind} onCheckedChange={(v) => set({ remind: v })} />
              </label>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            {editing ? (
              <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)} disabled={saving}>
                <Trash2 className="mr-2 h-4 w-4" /> Delete
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
              <Button onClick={save} disabled={saving || !form.title?.trim()}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editing ? "Save changes" : notify ? "Add & notify" : "Add event"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{form.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              It disappears from the parent app straight away. Notifications already sent can't be taken back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
