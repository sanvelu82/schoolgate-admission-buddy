import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, GraduationCap, Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { FeeStructure } from "@/lib/feeService";
import type { BusStop } from "@/lib/transportService";
import { compareClasses } from "@/lib/pendingFeeReport";
import {
  currentYearKey, feeYearKey, nextClassOf, planPromotion, promoteStudents, specialFeeWarning, usualAcademicFee, yearLabelOf,
  PromotionChangedError, PROMOTION_ACTION_LABELS, MAX_STUDENTS_PER_PROMOTION,
  type AcademicYearSettings, type ClassRate, type PromotionAction, type PromotionPlan, type PromotionStudent, type YearBill,
} from "@/lib/academicYearService";

interface Props {
  settings: AcademicYearSettings | null;
  classes: string[];
  students: PromotionStudent[];
  bills: YearBill[];
  structures: FeeStructure[];
  stops: BusStop[];
  loading: boolean;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const str = (v: unknown) => String(v ?? "").trim();
const groupKey = (c: string, s: string) => `${c}\u0000${s}`;

/** Rate of a class from the fee configuration (newest structure first), or null if not set. */
function rateFor(structures: FeeStructure[], grade: string): ClassRate | null {
  const st = structures.find((s) => s.grade === grade);
  if (!st) return null;
  return {
    academicFee: Number(st.academicFee) || 0,
    additionalFees: (st.additionalFees ?? []).filter((p) => p && p.name).map((p) => ({ name: String(p.name), amount: Number(p.amount) || 0 })),
  };
}

/** New bus fee of the student's stop (by stop id, else by stop name), or null if the stop is unknown. */
function stopFeeFor(stops: BusStop[], student: PromotionStudent & { pickupLocation?: unknown }): number | null {
  const id = str(student.stopId);
  const byId = id ? stops.find((s) => s.id === id) : undefined;
  if (byId) return Number(byId.busFee) || 0;
  const name = str(student.pickupLocation).toLowerCase();
  const byName = name ? stops.find((s) => s.name.trim().toLowerCase() === name) : undefined;
  return byName ? Number(byName.busFee) || 0 : null;
}

/**
 * Step 2: promote one class + section at a time. For each student the office
 * picks Promote / Repeat class / Ready to leave (and, for the last class,
 * Remove now), sees this year's pending fee (carried as old balance) and the
 * new fee, then confirms. Students already in the new year are not listed, so
 * a section can never be promoted twice.
 */
export default function PromoteSection({ settings, classes, students, bills, structures, stops, loading }: Props) {
  const toYear = currentYearKey(settings);
  const [selected, setSelected] = useState<{ fromClass: string; fromSection: string } | null>(null);

  // Class + section groups with how many students still wait for the new year.
  const groups = useMemo(() => {
    const map = new Map<string, { fromClass: string; fromSection: string; waiting: number; done: number }>();
    for (const s of students) {
      const c = str(s.classApplyingFor);
      const sec = str(s.section);
      const key = groupKey(c, sec);
      const g = map.get(key) ?? { fromClass: c, fromSection: sec, waiting: 0, done: 0 };
      if (toYear && feeYearKey(s) === toYear) g.done++;
      else g.waiting++;
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => compareClasses(a.fromClass, b.fromClass) || a.fromSection.localeCompare(b.fromSection, undefined, { numeric: true }));
  }, [students, toYear]);

  const totalWaiting = groups.reduce((n, g) => n + g.waiting, 0);

  if (!toYear) {
    return (
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2"><GraduationCap className="h-4 w-4 text-primary" /> Step 2 · Promote students</CardTitle>
          <CardDescription>Start the new academic year in step 1 first. Promotion uses its fees.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2"><GraduationCap className="h-4 w-4 text-primary" /> Step 2 · Promote students to {toYear}</CardTitle>
        <CardDescription>
          Pick a class and section. Any order works: students already moved to {toYear} are never listed again.
          {totalWaiting === 0 && !loading && " Every student is in " + toYear + "."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading students and fees…</p>
        ) : groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No students.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2" role="radiogroup" aria-label="Class and section to promote">
            {groups.map((g) => {
              const active = selected?.fromClass === g.fromClass && selected?.fromSection === g.fromSection;
              const finished = g.waiting === 0;
              return (
                <button
                  key={groupKey(g.fromClass, g.fromSection)}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={finished}
                  onClick={() => setSelected({ fromClass: g.fromClass, fromSection: g.fromSection })}
                  className={`rounded-xl border px-3 py-2 text-left transition-colors ${active ? "border-primary bg-primary/10" : finished ? "bg-muted/40 opacity-70" : "hover:bg-muted/50"}`}
                >
                  <p className="font-semibold text-sm">{g.fromClass || "No class"}{g.fromSection ? ` - ${g.fromSection}` : ""}</p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1">
                    {finished ? <><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> done</> : <><Users className="h-3.5 w-3.5" /> {g.waiting} to promote</>}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {selected && (
          <PromoteGroup
            key={groupKey(selected.fromClass, selected.fromSection)}
            fromClass={selected.fromClass}
            fromSection={selected.fromSection}
            toYear={toYear}
            settings={settings}
            classes={classes}
            students={students.filter((s) => str(s.classApplyingFor) === selected.fromClass && str(s.section) === selected.fromSection && feeYearKey(s) !== toYear)}
            bills={bills}
            structures={structures}
            stops={stops}
            onDone={() => setSelected(null)}
          />
        )}
      </CardContent>
    </Card>
  );
}

interface GroupProps {
  fromClass: string;
  fromSection: string;
  toYear: string;
  settings: AcademicYearSettings | null;
  classes: string[];
  students: PromotionStudent[];
  bills: YearBill[];
  structures: FeeStructure[];
  stops: BusStop[];
  onDone: () => void;
}

function PromoteGroup({ fromClass, fromSection, toYear, settings, classes, students, bills, structures, stops, onDone }: GroupProps) {
  const next = nextClassOf(fromClass, classes);
  const isFinal = next.kind === "final";
  const [toClass, setToClass] = useState(next.kind === "promote" ? next.toClass : "");
  const [toSection, setToSection] = useState(fromSection);
  const [keepScholarship, setKeepScholarship] = useState(true);
  const [keepRte, setKeepRte] = useState(true);
  const defaultAction: PromotionAction = isFinal ? "leave" : "promote";
  const [actions, setActions] = useState<Record<string, PromotionAction>>({});
  const [included, setIncluded] = useState<Set<string>>(() => new Set(students.map((s) => s.id)));
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  // Students added / removed while open (e.g. a new admission): tick new ones, drop gone ones.
  const seenRef = useRef(new Set(students.map((s) => s.id)));
  useEffect(() => {
    const ids = new Set(students.map((s) => s.id));
    const fresh = students.map((s) => s.id).filter((id) => !seenRef.current.has(id));
    fresh.forEach((id) => seenRef.current.add(id));
    setIncluded((prev) => {
      const kept = [...prev].filter((id) => ids.has(id));
      if (fresh.length === 0 && kept.length === prev.size) return prev;
      return new Set([...kept, ...fresh]);
    });
  }, [students]);

  const actionOf = (id: string): PromotionAction => actions[id] ?? defaultAction;
  const actionOptions: PromotionAction[] = isFinal ? ["leave", "remove", "repeat"] : ["promote", "repeat", "leave"];

  const sorted = useMemo(() => [...students].sort((a, b) => str(a.studentFullName).localeCompare(str(b.studentFullName))), [students]);

  const usualFee = useMemo(() => usualAcademicFee(students), [students]);

  const rows = useMemo(() => {
    const nowIso = new Date().toISOString();
    return sorted.map((s) => {
      const action = actionOf(s.id);
      const target = action === "repeat" ? fromClass : toClass;
      const plan: PromotionPlan = planPromotion(s, bills, {
        action,
        toClass: target,
        toSection: toSection.trim(),
        fromLabel: yearLabelOf(feeYearKey(s), settings),
        toYear,
        rate: action === "promote" || action === "repeat" ? rateFor(structures, target) : null,
        stopFee: stopFeeFor(stops, s),
        keepScholarship,
        keepRte,
        batchId: "preview",
        nowIso,
      });
      const special = plan.newFee && !plan.error ? specialFeeWarning(s, usualFee, plan.newFee.academicFee) : null;
      return { s, action, plan: special ? { ...plan, warnings: [...plan.warnings, special] } : plan };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted, bills, actions, toClass, toSection, keepScholarship, keepRte, structures, stops, settings, toYear, usualFee]);

  const chosen = rows.filter((r) => included.has(r.s.id));
  const errors = chosen.filter((r) => r.plan.error);
  const needsTarget = chosen.some((r) => r.action === "promote") && !toClass;
  const counts = chosen.reduce<Record<PromotionAction, number>>((acc, r) => ({ ...acc, [r.action]: acc[r.action] + 1 }), { promote: 0, repeat: 0, leave: 0, remove: 0 });
  const carried = chosen.filter((r) => r.action === "promote" || r.action === "repeat").reduce((n, r) => n + r.plan.pending.totalPending, 0);
  const leavingPending = chosen.filter((r) => r.action === "leave" || r.action === "remove").reduce((n, r) => n + r.plan.pending.totalPending, 0);
  const tooMany = chosen.length > MAX_STUDENTS_PER_PROMOTION;
  const canSubmit = chosen.length > 0 && errors.length === 0 && !needsTarget && !tooMany && !saving;

  const setAll = (a: PromotionAction) => setActions(Object.fromEntries(students.map((s) => [s.id, a])));

  const submit = async () => {
    setSaving(true);
    try {
      const res = await promoteStudents({
        fromClass,
        fromSection,
        toYear,
        keepScholarship,
        keepRte,
        choices: chosen.map(({ s, action, plan }) => {
          const target = action === "repeat" ? fromClass : toClass;
          return {
            studentId: s.id,
            action,
            toClass: target,
            toSection: toSection.trim(),
            fromLabel: yearLabelOf(feeYearKey(s), settings),
            rate: action === "promote" || action === "repeat" ? rateFor(structures, target) : null,
            stopFee: stopFeeFor(stops, s),
            expectedOldBalance: plan.pending.totalPending,
            leavingReason: isFinal ? `Completed ${fromClass}` : "Left school",
          };
        }),
      });
      const parts = [
        res.promoted && `${res.promoted} promoted`,
        res.repeated && `${res.repeated} repeating`,
        res.leaving && `${res.leaving} moved to Ready to Leave`,
        res.removed && `${res.removed - res.removeFailed.length} removed`,
      ].filter(Boolean);
      toast.success(`${fromClass}${fromSection ? ` - ${fromSection}` : ""}: ${parts.join(", ")}. You can undo it in Promotion History.`);
      if (res.removeFailed.length) toast.error(`${res.removeFailed.length} student(s) couldn't be removed; they are on the Ready to Leave list. Remove them there.`);
      setConfirming(false);
      onDone();
    } catch (err) {
      console.error("[PromoteGroup] promote failed", err);
      toast.error(err instanceof PromotionChangedError ? err.message : `Nothing was changed. ${(err as Error).message || "Please try again."}`);
      setConfirming(false);
    } finally {
      setSaving(false);
    }
  };

  const targetRate = toClass ? rateFor(structures, toClass) : null;

  return (
    <div className="rounded-xl border p-3 sm:p-4 space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <p className="text-xs text-muted-foreground">From</p>
          <p className="font-semibold">{fromClass}{fromSection ? ` - ${fromSection}` : ""}</p>
        </div>
        <ArrowRight className="h-4 w-4 mb-1 text-muted-foreground" />
        {isFinal ? (
          <div>
            <p className="text-xs text-muted-foreground">To</p>
            <p className="font-semibold">Last class — leaving school</p>
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <Label className="text-xs">Class</Label>
              <Select value={toClass} onValueChange={setToClass}>
                <SelectTrigger className="h-9 w-28" aria-label="Class to promote to"><SelectValue placeholder="Choose" /></SelectTrigger>
                <SelectContent>
                  {classes.filter((c) => c !== fromClass).map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="to-section" className="text-xs">Section</Label>
              <Input id="to-section" value={toSection} onChange={(e) => setToSection(e.target.value.toUpperCase().slice(0, 10))} className="h-9 w-20" />
            </div>
          </>
        )}
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <label className="flex items-center gap-2"><Checkbox checked={keepScholarship} onCheckedChange={(v) => setKeepScholarship(!!v)} /> Keep scholarship</label>
          <label className="flex items-center gap-2"><Checkbox checked={keepRte} onCheckedChange={(v) => setKeepRte(!!v)} /> Keep RTE amount</label>
        </div>
      </div>

      {!isFinal && toClass && (
        targetRate
          ? <p className="text-xs text-muted-foreground">{toClass} fee for {toYear}: academic {inr(targetRate.academicFee)}{targetRate.additionalFees.map((p) => ` + ${p.name} ${inr(p.amount)}`).join("")} + bus fee of the student's stop.</p>
          : <p className="text-xs text-destructive">No fee is set for {toClass}. Set it in step 1 (Change {toYear} fees) first.</p>
      )}
      {isFinal && (
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Ready to leave</span> keeps the student (and any pending fee) on the Ready to Leave list until the TC is issued.
          <span className="font-medium text-foreground"> Remove now</span> deletes the student straight away (fee bills are kept). Use <span className="font-medium text-foreground">Repeat class</span> for a student staying in {fromClass}.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">Set all to:</span>
        {actionOptions.map((a) => (
          <Button key={a} size="sm" variant="outline" className="h-7 text-xs" onClick={() => setAll(a)}>{PROMOTION_ACTION_LABELS[a]}</Button>
        ))}
      </div>

      <div className="border rounded-xl overflow-x-auto">
        <table className="w-full text-sm min-w-[860px]">
          <thead>
            <tr className="bg-muted/50 border-b text-xs text-muted-foreground">
              <th className="px-3 py-2 w-8">
                <Checkbox
                  checked={included.size === students.length ? true : included.size === 0 ? false : "indeterminate"}
                  onCheckedChange={(v) => setIncluded(v ? new Set(students.map((s) => s.id)) : new Set())}
                  aria-label="Select all"
                />
              </th>
              <th className="text-left px-3 py-2 font-medium">Student</th>
              <th className="text-left px-3 py-2 font-medium">Action</th>
              <th className="text-right px-3 py-2 font-medium">This year's fee</th>
              <th className="text-right px-3 py-2 font-medium">Paid</th>
              <th className="text-right px-3 py-2 font-medium">Pending → old balance</th>
              <th className="text-right px-3 py-2 font-medium">New fee ({toYear})</th>
              <th className="text-right px-3 py-2 font-medium">Due in {toYear}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, action, plan }) => {
              const inc = included.has(s.id);
              const p = plan.pending;
              return (
                <tr key={s.id} className={`border-b last:border-0 align-top ${inc ? "" : "opacity-50"}`}>
                  <td className="px-3 py-2">
                    <Checkbox
                      checked={inc}
                      onCheckedChange={(v) => setIncluded((prev) => { const n = new Set(prev); if (v) n.add(s.id); else n.delete(s.id); return n; })}
                      aria-label={`Include ${str(s.studentFullName)}`}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-medium">{str(s.studentFullName) || s.id}</p>
                    <p className="text-xs text-muted-foreground">{str(s.registrationNumber) || str(s.admissionNumber)} · {yearLabelOf(feeYearKey(s), settings)}</p>
                    {inc && (plan.error || plan.warnings.length > 0) && (
                      <div className="mt-1 space-y-0.5">
                        {plan.error && <p className="text-xs text-destructive">{plan.error}</p>}
                        {plan.warnings.map((w) => (
                          <p key={w} className="text-xs text-amber-700 dark:text-amber-400 flex gap-1"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{w}</p>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Select value={action} onValueChange={(v) => setActions((prev) => ({ ...prev, [s.id]: v as PromotionAction }))}>
                      <SelectTrigger className="h-8 w-44 text-xs" aria-label={`Action for ${str(s.studentFullName)}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {actionOptions.map((a) => <SelectItem key={a} value={a}>{PROMOTION_ACTION_LABELS[a]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {(action === "promote" || action === "repeat") && (
                      <p className="mt-1 text-xs text-muted-foreground">→ {action === "repeat" ? fromClass : toClass || "?"}{toSection ? ` - ${toSection}` : ""}</p>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{inr(p.academicDue + p.busDue)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-emerald-700 dark:text-emerald-400">{inr(p.academicPaid + p.busPaid)}</td>
                  <td className={`px-3 py-2 text-right tabular-nums font-medium ${p.totalPending > 0 ? "text-amber-700 dark:text-amber-400" : ""}`}>{inr(p.totalPending)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {plan.newFee ? (
                      <>
                        {inr(plan.newFee.finalFee)}
                        <span className="block text-[11px] text-muted-foreground">
                          bus {inr(plan.newFee.vanFee)}{plan.newFee.scholarshipAmount + plan.newFee.rteAmount > 0 ? ` · less ${inr(plan.newFee.scholarshipAmount + plan.newFee.rteAmount)}` : ""}
                        </span>
                      </>
                    ) : "—"}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">
                    {plan.newFee ? inr(plan.newFee.finalFee + plan.newFee.oldBalance) : p.totalPending > 0 ? <span className="text-amber-700 dark:text-amber-400">{inr(p.totalPending)} pending</span> : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {chosen.length} selected
          {counts.promote ? ` · ${counts.promote} promote` : ""}{counts.repeat ? ` · ${counts.repeat} repeat` : ""}
          {counts.leave ? ` · ${counts.leave} ready to leave` : ""}{counts.remove ? ` · ${counts.remove} remove now` : ""}
          {carried > 0 ? ` · ${inr(carried)} carried as old balance` : ""}
          {errors.length > 0 && <span className="text-destructive"> · fix {errors.length} {errors.length === 1 ? "row" : "rows"} first</span>}
          {needsTarget && <span className="text-destructive"> · choose the class to promote to</span>}
          {tooMany && <span className="text-destructive"> · at most {MAX_STUDENTS_PER_PROMOTION} at a time</span>}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onDone} disabled={saving}>Close</Button>
          <Button onClick={() => setConfirming(true)} disabled={!canSubmit}>
            <GraduationCap className="h-4 w-4 mr-1.5" /> Confirm {chosen.length} {chosen.length === 1 ? "student" : "students"}
          </Button>
        </div>
      </div>

      <AlertDialog open={confirming} onOpenChange={(o) => !saving && setConfirming(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move {fromClass}{fromSection ? ` - ${fromSection}` : ""} to {toYear}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <ul className="list-disc pl-5 space-y-0.5">
                  {counts.promote > 0 && <li>{counts.promote} promoted to {toClass}{toSection ? ` - ${toSection}` : ""} with the {toYear} fee.</li>}
                  {counts.repeat > 0 && <li>{counts.repeat} repeating {fromClass} with the {toYear} fee.</li>}
                  {counts.leave > 0 && <li>{counts.leave} moved to the Ready to Leave list.</li>}
                  {counts.remove > 0 && <li className="text-destructive">{counts.remove} removed for good (cannot be undone; fee bills are kept).</li>}
                </ul>
                {carried > 0 && <p>{inr(carried)} still unpaid this year becomes their old balance in {toYear}.</p>}
                {leavingPending > 0 && <p className="text-amber-700 dark:text-amber-400">Leaving students still owe {inr(leavingPending)}. Ready to Leave keeps it collectable; Remove now does not.</p>}
                <p>Last year's bills stay in History; they no longer count against the new fee. You can undo this from Promotion History until a {toYear} payment is taken.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); submit(); }} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
