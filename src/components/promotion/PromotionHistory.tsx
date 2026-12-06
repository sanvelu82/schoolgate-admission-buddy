import { useEffect, useState } from "react";
import { ChevronDown, History, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  subscribePromotionBatches, undoPromotion, PROMOTION_ACTION_LABELS, type PromotionBatch,
} from "@/lib/academicYearService";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function when(ts?: { toMillis?: () => number }): string {
  const ms = ts?.toMillis?.();
  if (!ms) return "";
  return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Every promotion (one per class + section), newest first, with undo. */
export default function PromotionHistory() {
  const [batches, setBatches] = useState<PromotionBatch[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [undoing, setUndoing] = useState<PromotionBatch | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => subscribePromotionBatches(setBatches, () => {
    setBatches([]);
    toast.error("Unable to load promotion history");
  }), []);

  const runUndo = async () => {
    if (!undoing) return;
    setBusy(true);
    try {
      const { skipped } = await undoPromotion(undoing.id);
      toast.success(`Promotion of ${undoing.fromClass}${undoing.fromSection ? ` - ${undoing.fromSection}` : ""} undone.`);
      if (skipped.length) toast.warning(`Already removed (TC issued), not brought back: ${skipped.slice(0, 5).join(", ")}${skipped.length > 5 ? " …" : ""}`);
      setUndoing(null);
    } catch (err) {
      console.error("[PromotionHistory] undo failed", err);
      toast.error((err as Error).message || "Couldn't undo. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2"><History className="h-4 w-4 text-primary" /> Promotion History</CardTitle>
        <CardDescription>Each promotion with who did it. Undo puts every student back exactly as before (class, fee, old balance), as long as no fee was collected for them in the new year.</CardDescription>
      </CardHeader>
      <CardContent>
        {batches === null ? (
          <div className="space-y-2"><Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" /></div>
        ) : batches.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">No promotions yet.</p>
        ) : (
          <ul className="divide-y border rounded-xl">
            {batches.map((b) => {
              const c = b.counts ?? { promoted: 0, repeated: 0, leaving: 0, removed: 0 };
              const expanded = open === b.id;
              const carried = (b.students ?? []).reduce((n, s) => n + (s.action === "promote" || s.action === "repeat" ? s.pendingCarried || 0 : 0), 0);
              return (
                <li key={b.id} className="p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setOpen(expanded ? null : b.id)} className="flex-1 min-w-[220px] text-left" aria-expanded={expanded}>
                      <p className="font-medium text-sm flex items-center gap-1.5">
                        <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
                        {b.fromClass}{b.fromSection ? ` - ${b.fromSection}` : ""} → {b.toYear}
                        {b.undone && <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">undone</span>}
                      </p>
                      <p className="text-xs text-muted-foreground pl-5">
                        {[c.promoted && `${c.promoted} promoted`, c.repeated && `${c.repeated} repeat`, c.leaving && `${c.leaving} ready to leave`, c.removed && `${c.removed} removed`].filter(Boolean).join(" · ")}
                        {carried > 0 && ` · ${inr(carried)} carried`}
                        {" · "}{when(b.createdAt)}{b.createdBy ? ` · ${b.createdBy}` : ""}
                        {b.undone && b.undoneBy ? ` · undone by ${b.undoneBy} ${when(b.undoneAt)}` : ""}
                      </p>
                    </button>
                    {!b.undone && (
                      <Button size="sm" variant="outline" onClick={() => setUndoing(b)}>
                        <Undo2 className="h-4 w-4 mr-1.5" /> Undo
                      </Button>
                    )}
                  </div>
                  {expanded && (
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full text-xs min-w-[520px]">
                        <thead>
                          <tr className="text-muted-foreground border-b">
                            <th className="text-left py-1.5 pr-2 font-medium">Student</th>
                            <th className="text-left py-1.5 pr-2 font-medium">Action</th>
                            <th className="text-left py-1.5 pr-2 font-medium">To</th>
                            <th className="text-right py-1.5 font-medium">Pending carried</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(b.students ?? []).map((s) => (
                            <tr key={s.id} className="border-b last:border-0">
                              <td className="py-1.5 pr-2">{s.name} <span className="text-muted-foreground">{s.regNo}</span></td>
                              <td className="py-1.5 pr-2">{PROMOTION_ACTION_LABELS[s.action] ?? s.action}</td>
                              <td className="py-1.5 pr-2">{s.toClass ? `${s.toClass}${s.toSection ? ` - ${s.toSection}` : ""}` : "—"}</td>
                              <td className="py-1.5 text-right tabular-nums">{s.action === "promote" || s.action === "repeat" ? inr(s.pendingCarried || 0) : "—"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={!!undoing} onOpenChange={(o) => !busy && !o && setUndoing(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Undo promotion of {undoing?.fromClass}{undoing?.fromSection ? ` - ${undoing.fromSection}` : ""}?</AlertDialogTitle>
            <AlertDialogDescription>
              All {undoing?.students?.length ?? 0} students go back to their class, section, fee and old balance from before.
              Students moved to Ready to Leave come back to the student list. Students already removed (TC issued) can't come back.
              If any student already paid a {undoing?.toYear} fee, nothing is changed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); runUndo(); }} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Undo promotion
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
