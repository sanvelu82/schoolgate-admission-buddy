import { useEffect, useMemo, useState } from "react";
import { Bus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  applyStopFeeChanges, previewStopFeeChanges, type StopFeeChange, type StopFeePreviewRow,
} from "@/lib/academicYearService";

interface Props {
  /** Stops whose bus fee was just changed; null = closed. */
  changes: StopFeeChange[] | null;
  onClose: () => void;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * After a stop's bus fee changes: show the students at that stop and update
 * their bus fee (and total / final fee) in one go. Students who had their own
 * bus fee (different from the stop's old fee) are listed but not ticked.
 * Students not yet promoted into the current academic year are left alone.
 */
export default function StopFeeApplyDialog({ changes, onClose }: Props) {
  const [rows, setRows] = useState<StopFeePreviewRow[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const open = !!changes && changes.length > 0;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setRows(null);
    previewStopFeeChanges(changes!)
      .then(({ rows: r }) => {
        if (!active) return;
        setRows(r);
        setSelected(new Set(r.filter((x) => x.plan.ok && !x.plan.custom).map((x) => x.student.id)));
      })
      .catch((err) => {
        console.error("[StopFeeApplyDialog] preview failed", err);
        if (active) {
          toast.error("Couldn't load the students of this stop.");
          onClose();
        }
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changes]);

  const applicable = useMemo(() => (rows ?? []).filter((r) => r.plan.ok), [rows]);
  const skipped = useMemo(() => (rows ?? []).filter((r) => !r.plan.ok), [rows]);
  const skipSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of skipped) if (r.plan.skip) counts.set(r.plan.skip, (counts.get(r.plan.skip) ?? 0) + 1);
    return [...counts.entries()];
  }, [skipped]);

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const apply = async () => {
    const chosen = applicable.filter((r) => selected.has(r.student.id));
    if (chosen.length === 0) return onClose();
    setSaving(true);
    try {
      const n = await applyStopFeeChanges(chosen);
      toast.success(`Bus fee updated for ${n} ${n === 1 ? "student" : "students"}.`);
      onClose();
    } catch (err) {
      console.error("[StopFeeApplyDialog] apply failed", err);
      toast.error("Couldn't update the students. Nothing or only part was saved; open this again to finish.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Bus className="h-5 w-5 text-blue-500" /> Update students' bus fee?</DialogTitle>
          <DialogDescription>
            {changes?.map((c) => `${c.stopName}: ${inr(c.oldFee)} → ${inr(c.newFee)}`).join(" · ")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-3 min-h-0">
          {rows === null ? (
            <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
          ) : applicable.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No student at {changes && changes.length > 1 ? "these stops" : "this stop"} needs a change.</p>
          ) : (
            <div className="border rounded-lg divide-y">
              <label className="flex items-center gap-3 px-3 py-2 bg-muted/50 text-xs font-medium text-muted-foreground">
                <Checkbox
                  checked={selected.size === applicable.length ? true : selected.size === 0 ? false : "indeterminate"}
                  onCheckedChange={(v) => setSelected(v ? new Set(applicable.map((r) => r.student.id)) : new Set())}
                  aria-label="Select all students"
                />
                {applicable.length} {applicable.length === 1 ? "student" : "students"} · {selected.size} selected
              </label>
              {applicable.map((r) => {
                const p = r.plan.ok ? r.plan : null;
                return (
                  <label key={r.student.id} className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer hover:bg-muted/30">
                    <Checkbox checked={selected.has(r.student.id)} onCheckedChange={(v) => toggle(r.student.id, !!v)} aria-label={`Update ${String(r.student.studentFullName ?? "")}`} />
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{String(r.student.studentFullName ?? r.student.id)}</p>
                      <p className="text-xs text-muted-foreground">
                        {String(r.student.classApplyingFor ?? "")} {r.student.section ? `- ${String(r.student.section)}` : ""} · {r.change.stopName}
                        {p?.custom && <span className="ml-1 text-amber-700 dark:text-amber-400">· had their own bus fee</span>}
                      </p>
                    </div>
                    {p && (
                      <span className="text-xs tabular-nums whitespace-nowrap">
                        {inr(p.oldVanFee)} → <span className="font-semibold">{inr(p.update.vanFee)}</span>
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          )}
          {skipSummary.length > 0 && (
            <div className="text-xs text-muted-foreground space-y-0.5">
              <p className="font-medium">Not changed:</p>
              {skipSummary.map(([reason, n]) => <p key={reason}>• {n} {n === 1 ? "student" : "students"}: {reason}</p>)}
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Payments already made stay as they are; the bus balance is worked out again from the new fee. Each change is logged.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Not now</Button>
          <Button onClick={apply} disabled={saving || rows === null || selected.size === 0}>
            {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
            Update {selected.size} {selected.size === 1 ? "student" : "students"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
