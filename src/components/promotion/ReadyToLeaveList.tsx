import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { DoorOpen, Loader2, Search, Trash2, Undo2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  removeLeavingStudent, restoreLeavingStudent, yearPending, type LeavingStudent, type YearBill,
} from "@/lib/academicYearService";

interface Props {
  leavers: LeavingStudent[];
  bills: YearBill[];
  loading: boolean;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const str = (v: unknown) => String(v ?? "").trim();

type Pending = { kind: "remove" | "restore"; ids: string[] } | null;

/**
 * Students who finished the last class (or left), kept here until their TC is
 * issued. Their pending fee can still be collected (Collect Fee finds them).
 * Remove deletes the student for good; fee bills stay in History.
 */
export default function ReadyToLeaveList({ leavers, bills, loading }: Props) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leavers
      .map((l) => ({ l, due: yearPending(l, bills).totalPending }))
      .filter(({ l }) => !q || `${str(l.studentFullName)} ${str(l.registrationNumber)} ${str(l.admissionNumber)} ${str(l.fatherName)} ${str(l.fatherMobile)}`.toLowerCase().includes(q))
      .sort((a, b) => str(b.l.leavingYearLabel).localeCompare(str(a.l.leavingYearLabel)) || str(a.l.leftFromClass).localeCompare(str(b.l.leftFromClass)) || str(a.l.studentFullName).localeCompare(str(b.l.studentFullName)));
  }, [leavers, bills, search]);

  // Group by the year they left.
  const groups = useMemo(() => {
    const out: { year: string; items: typeof rows }[] = [];
    for (const r of rows) {
      const year = str(r.l.leavingYearLabel) || "Earlier";
      const last = out[out.length - 1];
      if (last && last.year === year) last.items.push(r);
      else out.push({ year, items: [r] });
    }
    return out;
  }, [rows]);

  const totalDue = rows.reduce((n, r) => n + r.due, 0);
  const byId = new Map(rows.map((r) => [r.l.id, r]));
  const pendingRows = (pending?.ids ?? []).map((id) => byId.get(id)).filter(Boolean) as typeof rows;
  const pendingDue = pendingRows.reduce((n, r) => n + r.due, 0);

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  const run = async () => {
    if (!pending) return;
    setBusy(true);
    let done = 0;
    const failed: string[] = [];
    for (const id of pending.ids) {
      try {
        if (pending.kind === "remove") await removeLeavingStudent(id);
        else await restoreLeavingStudent(id);
        done++;
      } catch (err) {
        console.error("[ReadyToLeave] action failed", id, err);
        failed.push(str(byId.get(id)?.l.studentFullName) || id);
      }
    }
    if (done) toast.success(pending.kind === "remove" ? `${done} ${done === 1 ? "student" : "students"} removed. Fee bills are kept in History.` : `${done} ${done === 1 ? "student" : "students"} moved back to the student list.`);
    if (failed.length) toast.error(`Couldn't ${pending.kind === "remove" ? "remove" : "restore"}: ${failed.slice(0, 4).join(", ")}${failed.length > 4 ? " …" : ""}. Please try again.`);
    setSelected((prev) => new Set([...prev].filter((id) => !pending.ids.includes(id))));
    setBusy(false);
    setPending(null);
  };

  const allVisible = rows.map((r) => r.l.id);
  const allChecked = allVisible.length > 0 && allVisible.every((id) => selected.has(id));

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2"><DoorOpen className="h-4 w-4 text-primary" /> Ready to Leave</CardTitle>
        <CardDescription>
          Students who finished school, waiting for their TC. They are not in class lists, attendance, buses or the parent app.
          Collect any pending fee in Fee Management → Collect Fee, then remove them once the TC is issued.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search leaving students" placeholder="Search name, reg no or father…" className="pl-9 h-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {selected.size > 0 && (
            <>
              <Button size="sm" variant="outline" onClick={() => setPending({ kind: "restore", ids: [...selected] })}>
                <Undo2 className="h-4 w-4 mr-1.5" /> Back to students ({selected.size})
              </Button>
              <Button size="sm" variant="destructive" onClick={() => setPending({ kind: "remove", ids: [...selected] })}>
                <Trash2 className="h-4 w-4 mr-1.5" /> Remove ({selected.size})
              </Button>
            </>
          )}
        </div>

        {loading ? (
          <div className="space-y-2"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">{leavers.length ? "No student matches your search." : "No students are waiting to leave."}</p>
        ) : (
          <div className="border rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="bg-muted/50 border-b text-xs text-muted-foreground">
                  <th className="px-3 py-2 w-8">
                    <Checkbox checked={allChecked} onCheckedChange={(v) => setSelected(v ? new Set(allVisible) : new Set())} aria-label="Select all" />
                  </th>
                  <th className="text-left px-3 py-2 font-medium">Student</th>
                  <th className="text-left px-3 py-2 font-medium">Left from</th>
                  <th className="text-left px-3 py-2 font-medium">Parent</th>
                  <th className="text-right px-3 py-2 font-medium">Fee pending</th>
                  <th className="text-right px-3 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <GroupRows key={g.year} year={g.year} items={g.items} selected={selected} toggle={toggle} onAction={(kind, id) => setPending({ kind, ids: [id] })} />
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-muted/30 text-xs">
                  <td colSpan={4} className="px-3 py-2 font-medium">{rows.length} {rows.length === 1 ? "student" : "students"}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{inr(totalDue)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>

      <AlertDialog open={!!pending} onOpenChange={(o) => !busy && !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === "remove"
                ? `Remove ${pendingRows.length === 1 ? str(pendingRows[0]?.l.studentFullName) : `${pendingRows.length} students`} for good?`
                : `Move ${pendingRows.length === 1 ? str(pendingRows[0]?.l.studentFullName) : `${pendingRows.length} students`} back to the student list?`}
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                {pending?.kind === "remove" ? (
                  <>
                    <p>Use this after the TC is issued. The student record, photo and (if no other child) the parent's app login are deleted. This cannot be undone.</p>
                    <p>Fee bills are kept in Fee Management → History.</p>
                    {pendingDue > 0 && <p className="font-medium text-destructive">{inr(pendingDue)} fee is still pending and can no longer be collected after removing.</p>}
                  </>
                ) : (
                  <p>They return to their class ({pendingRows.map((r) => `${str(r.l.leftFromClass)}${r.l.leftFromSection ? ` - ${str(r.l.leftFromSection)}` : ""}`).filter((v, i, a) => a.indexOf(v) === i).join(", ")}) with their fee and balance unchanged. Promote them again if needed.</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); run(); }}
              disabled={busy}
              className={pending?.kind === "remove" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
            >
              {busy && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              {pending?.kind === "remove" ? "Remove" : "Move back"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function GroupRows({ year, items, selected, toggle, onAction }: {
  year: string;
  items: { l: LeavingStudent; due: number }[];
  selected: Set<string>;
  toggle: (id: string, on: boolean) => void;
  onAction: (kind: "remove" | "restore", id: string) => void;
}) {
  return (
    <>
      <tr className="bg-muted/30 border-b">
        <td colSpan={6} className="px-3 py-1.5 text-xs font-semibold text-muted-foreground">Left in {year} · {items.length}</td>
      </tr>
      {items.map(({ l, due }) => (
        <tr key={l.id} className="border-b last:border-0">
          <td className="px-3 py-2">
            <Checkbox checked={selected.has(l.id)} onCheckedChange={(v) => toggle(l.id, !!v)} aria-label={`Select ${str(l.studentFullName)}`} />
          </td>
          <td className="px-3 py-2">
            <p className="font-medium">{str(l.studentFullName) || l.id}</p>
            <p className="text-xs text-muted-foreground">{str(l.registrationNumber) || str(l.admissionNumber)}{l.leavingReason ? ` · ${l.leavingReason}` : ""}</p>
          </td>
          <td className="px-3 py-2 whitespace-nowrap">{str(l.leftFromClass)}{l.leftFromSection ? ` - ${str(l.leftFromSection)}` : ""}</td>
          <td className="px-3 py-2">
            <p>{str(l.fatherName) || "—"}</p>
            {l.fatherMobile && <p className="text-xs text-muted-foreground">{str(l.fatherMobile)}</p>}
          </td>
          <td className={`px-3 py-2 text-right tabular-nums font-medium ${due > 0 ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}`}>
            {due > 0 ? inr(due) : "Paid"}
          </td>
          <td className="px-3 py-2">
            <div className="flex justify-end gap-1">
              {due > 0 && (
                <Button asChild size="sm" variant="outline" className="h-8">
                  <Link to={`/fees?tab=collect&student=${encodeURIComponent(l.id)}`}><Wallet className="h-3.5 w-3.5 mr-1" /> Collect</Link>
                </Button>
              )}
              <Button size="sm" variant="ghost" className="h-8" onClick={() => onAction("restore", l.id)} title="Move back to the student list">
                <Undo2 className="h-3.5 w-3.5" /><span className="sr-only">Move back</span>
              </Button>
              <Button size="sm" variant="ghost" className="h-8 text-destructive hover:text-destructive" onClick={() => onAction("remove", l.id)}>
                <Trash2 className="h-3.5 w-3.5 mr-1" /> Remove
              </Button>
            </div>
          </td>
        </tr>
      ))}
    </>
  );
}
