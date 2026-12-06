import { useMemo, useState } from "react";
import { CalendarPlus, Loader2, Percent, Plus, Trash2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { FeeStructure } from "@/lib/feeService";
import StopFeeApplyDialog from "@/components/fees/StopFeeApplyDialog";
import type { BusStop } from "@/lib/transportService";
import {
  cleanFeeParts, currentYearKey, nextYearLabel, previousYearLabel, startAcademicYear, yearLabelForDate,
  MAX_RATE, type AcademicYearSettings, type ClassRate, type StopFeeChange,
} from "@/lib/academicYearService";

interface Props {
  settings: AcademicYearSettings | null;
  classes: string[];
  structures: FeeStructure[];
  stops: BusStop[];
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Typed text → whole rupees, or null when it isn't one. */
function parseFee(text: string): number | null {
  const t = text.trim();
  if (t === "") return 0;
  const n = Number(t);
  return Number.isFinite(n) && Number.isInteger(n) && n >= 0 && n <= MAX_RATE ? n : null;
}

/** Newest saved structure for a class (list is ordered newest first). */
const structureFor = (structures: FeeStructure[], grade: string) => structures.find((s) => s.grade === grade);

interface Draft {
  fromLabel: string;
  toYear: string;
  /** class → academic fee text */
  academic: Record<string, string>;
  /** names of the extra fee parts (columns) */
  parts: string[];
  /** class → part name → amount text */
  partAmounts: Record<string, Record<string, string>>;
  /** stop id → new bus fee text */
  stopFees: Record<string, string>;
}

/**
 * Step 1 of a new year: fee rates for the new academic year (academic fee and
 * extra fee parts per class, bus fee per stop), pre-filled from today's rates.
 * Saving makes it the current year: new admissions use these rates, and
 * students get them when their class is promoted (step 2).
 */
export default function StartYearCard({ settings, classes, structures, stops }: Props) {
  const current = currentYearKey(settings);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mode, setMode] = useState<"start" | "edit">("start");
  const [percent, setPercent] = useState("");
  const [newPart, setNewPart] = useState("");
  const [stopFeeChanges, setStopFeeChanges] = useState<StopFeeChange[] | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  const sortedStops = useMemo(
    () => stops.filter((s) => s.id).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    [stops],
  );

  const openForm = (m: "start" | "edit") => {
    const fromLabel = current || yearLabelForDate(new Date());
    const toYear = m === "edit" ? current : nextYearLabel(fromLabel);
    const parts = [...new Set(structures.flatMap((s) => (s.additionalFees ?? []).map((p) => p.name.trim()).filter(Boolean)))];
    const academic: Draft["academic"] = {};
    const partAmounts: Draft["partAmounts"] = {};
    for (const c of classes) {
      const st = structureFor(structures, c);
      academic[c] = st ? String(st.academicFee ?? 0) : "";
      partAmounts[c] = {};
      for (const p of parts) {
        const hit = st?.additionalFees?.find((x) => x.name.trim() === p);
        partAmounts[c][p] = hit ? String(hit.amount) : "";
      }
    }
    const stopFees: Draft["stopFees"] = {};
    for (const s of sortedStops) stopFees[s.id!] = String(s.busFee ?? 0);
    setMode(m);
    setPercent("");
    setDraft({ fromLabel: m === "edit" ? previousYearLabel(current) : fromLabel, toYear, academic, parts, partAmounts, stopFees });
  };

  const update = (fn: (d: Draft) => Draft) => setDraft((d) => (d ? fn(d) : d));

  const addPart = () => {
    const name = newPart.trim().slice(0, 40);
    if (!name) return;
    if (draft?.parts.some((p) => p.toLowerCase() === name.toLowerCase())) return toast.error(`"${name}" is already listed.`);
    update((d) => ({ ...d, parts: [...d.parts, name] }));
    setNewPart("");
  };
  const removePart = (name: string) =>
    update((d) => ({
      ...d,
      parts: d.parts.filter((p) => p !== name),
      partAmounts: Object.fromEntries(Object.entries(d.partAmounts).map(([c, m]) => {
        const { [name]: _drop, ...rest } = m;
        return [c, rest];
      })),
    }));

  const applyPercent = () => {
    const pct = Number(percent);
    if (!Number.isFinite(pct) || pct <= -100 || pct > 200) return toast.error("Enter a percentage between -99 and 200.");
    update((d) => ({
      ...d,
      academic: Object.fromEntries(Object.entries(d.academic).map(([c, t]) => {
        const n = parseFee(t);
        return [c, n === null || t.trim() === "" ? t : String(Math.round((n * (1 + pct / 100)) / 10) * 10)];
      })),
    }));
    toast.success(`Academic fees changed by ${pct}% (rounded to ₹10). Check them before saving.`);
  };

  // Validate the whole form.
  const built = useMemo(() => {
    if (!draft) return null;
    const classRates: Record<string, ClassRate> = {};
    const problems: string[] = [];
    for (const c of classes) {
      const fee = parseFee(draft.academic[c] ?? "");
      if (fee === null) problems.push(`${c}: academic fee is not a whole rupee amount.`);
      if ((draft.academic[c] ?? "").trim() === "") problems.push(`${c}: enter the academic fee.`);
      const rawParts = draft.parts.map((name) => ({ name, text: draft.partAmounts[c]?.[name] ?? "" }));
      const bad = rawParts.find((p) => parseFee(p.text) === null);
      if (bad) problems.push(`${c}: ${bad.name} is not a whole rupee amount.`);
      try {
        const additionalFees = cleanFeeParts(rawParts.map((p) => ({ name: p.name, amount: parseFee(p.text) ?? 0 })).filter((p) => p.amount > 0));
        classRates[c] = { academicFee: fee ?? 0, additionalFees };
      } catch (e) {
        problems.push(`${c}: ${(e as Error).message}`);
      }
    }
    const stopFees: Record<string, number> = {};
    for (const s of sortedStops) {
      const n = parseFee(draft.stopFees[s.id!] ?? "");
      if (n === null) problems.push(`Stop ${s.name}: bus fee is not a whole rupee amount.`);
      else if (n !== (s.busFee ?? 0)) stopFees[s.id!] = n;
    }
    return { classRates, stopFees, problems };
  }, [draft, classes, sortedStops]);

  const save = async () => {
    if (!draft || !built || built.problems.length) return;
    setSaving(true);
    try {
      const structureIdsByClass: Record<string, string[]> = {};
      for (const s of structures) if (s.id && s.grade) (structureIdsByClass[s.grade] ??= []).push(s.id);
      await startAcademicYear({
        fromLabel: draft.fromLabel,
        toYear: draft.toYear,
        classRates: built.classRates,
        stopFees: built.stopFees,
        structureIdsByClass,
      });
      toast.success(mode === "edit" ? `Fees for ${draft.toYear} saved.` : `${draft.toYear} started. Now promote each class below.`);
      // Changing the current year's bus fees: offer to update students already in it.
      if (mode === "edit" && Object.keys(built.stopFees).length) {
        setStopFeeChanges(Object.entries(built.stopFees).map(([stopId, newFee]) => {
          const stop = sortedStops.find((s) => s.id === stopId);
          return { stopId, stopName: stop?.name ?? "", oldFee: stop?.busFee ?? 0, newFee };
        }));
      }
      setDraft(null);
    } catch (err) {
      console.error("[StartYearCard] save failed", err);
      toast.error((err as Error).message || "Couldn't save. Please try again.");
    } finally {
      setSaving(false);
      setConfirming(false);
    }
  };

  const total = (c: string) => {
    if (!draft) return 0;
    return (parseFee(draft.academic[c] ?? "") ?? 0) + draft.parts.reduce((s, p) => s + (parseFee(draft.partAmounts[c]?.[p] ?? "") ?? 0), 0);
  };
  const changedStops = built ? Object.keys(built.stopFees).length : 0;

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <CalendarPlus className="h-4 w-4 text-primary" /> Step 1 · New academic year and fees
        </CardTitle>
        <CardDescription>
          {current
            ? <>Current academic year: <span className="font-semibold text-foreground">{current}</span>. New admissions join {current}; students join it when their class is promoted.</>
            : <>No academic year has been started yet. All students and bills so far belong to <span className="font-semibold text-foreground">{settings?.legacyLabel || yearLabelForDate(new Date())}</span>.</>}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!draft ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => openForm("start")}>
              <CalendarPlus className="h-4 w-4 mr-1.5" /> Start {nextYearLabel(current || yearLabelForDate(new Date()))}
            </Button>
            {current && (
              <Button variant="outline" onClick={() => openForm("edit")}>
                <Pencil className="h-4 w-4 mr-1.5" /> Change {current} fees
              </Button>
            )}
          </div>
        ) : (
          <>
            {mode === "start" ? (
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1.5">
                  <Label>Year that ends</Label>
                  {current ? (
                    <Input value={draft.fromLabel} disabled className="w-32" />
                  ) : (
                    <Select
                      value={draft.fromLabel}
                      onValueChange={(v) => update((d) => ({ ...d, fromLabel: v, toYear: nextYearLabel(v) }))}
                    >
                      <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[previousYearLabel(yearLabelForDate(new Date())), yearLabelForDate(new Date())].map((y) => (
                          <SelectItem key={y} value={y}>{y}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>
                <span className="pb-2 text-muted-foreground">→</span>
                <div className="space-y-1.5">
                  <Label>New academic year</Label>
                  <Input value={draft.toYear} disabled className="w-32 font-semibold" />
                </div>
              </div>
            ) : (
              <p className="text-sm">
                Changing the fees of <span className="font-semibold">{draft.toYear}</span>. Students already promoted keep the fee they were given; change one student in Fee Management → Edit Student Fee.
                For a changed bus fee you can update the students at that stop right after saving.
              </p>
            )}

            {/* Academic fee + parts per class */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Fees per class for {draft.toYear} (₹ / year)</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    <Input
                      aria-label="Increase academic fees by percent"
                      placeholder="%"
                      inputMode="decimal"
                      value={percent}
                      onChange={(e) => setPercent(e.target.value)}
                      className="h-8 w-16"
                    />
                    <Button size="sm" variant="outline" onClick={applyPercent} disabled={!percent.trim()}>
                      <Percent className="h-3.5 w-3.5 mr-1" /> Apply to academic fee
                    </Button>
                  </div>
                  <div className="flex items-center gap-1">
                    <Input
                      aria-label="New fee part name"
                      placeholder="New fee part, e.g. Exam fee"
                      value={newPart}
                      onChange={(e) => setNewPart(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addPart()}
                      className="h-8 w-48"
                    />
                    <Button size="sm" variant="outline" onClick={addPart} disabled={!newPart.trim()}>
                      <Plus className="h-3.5 w-3.5 mr-1" /> Add
                    </Button>
                  </div>
                </div>
              </div>
              <div className="border rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50 border-b text-xs text-muted-foreground">
                      <th className="text-left px-2 sm:px-3 py-2 font-medium">Class</th>
                      <th className="text-right px-2 sm:px-3 py-2 font-medium">Academic fee</th>
                      {draft.parts.map((p) => (
                        <th key={p} className="text-right px-2 sm:px-3 py-2 font-medium whitespace-nowrap">
                          {p}
                          <button type="button" onClick={() => removePart(p)} className="ml-1 inline-flex align-middle text-muted-foreground hover:text-destructive" aria-label={`Remove fee part ${p}`}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </th>
                      ))}
                      <th className="text-right px-2 sm:px-3 py-2 font-medium">Total (before bus)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {classes.map((c) => {
                      const st = structureFor(structures, c);
                      return (
                        <tr key={c} className="border-b last:border-0">
                          <td className="px-2 sm:px-3 py-1.5 font-medium whitespace-nowrap">
                            {c}
                            {st && <span className="block text-[11px] font-normal text-muted-foreground">now {inr(st.academicFee ?? 0)}</span>}
                          </td>
                          <td className="px-2 sm:px-3 py-1.5">
                            <div className="flex justify-end">
                              <Input
                                aria-label={`Academic fee for ${c}`}
                                inputMode="numeric"
                                value={draft.academic[c] ?? ""}
                                onChange={(e) => update((d) => ({ ...d, academic: { ...d.academic, [c]: e.target.value } }))}
                                className={`h-8 w-24 sm:w-28 text-right tabular-nums ${parseFee(draft.academic[c] ?? "") === null || !(draft.academic[c] ?? "").trim() ? "border-destructive" : ""}`}
                              />
                            </div>
                          </td>
                          {draft.parts.map((p) => (
                            <td key={p} className="px-2 sm:px-3 py-1.5">
                              <div className="flex justify-end">
                                <Input
                                  aria-label={`${p} for ${c}`}
                                  inputMode="numeric"
                                  placeholder="0"
                                  value={draft.partAmounts[c]?.[p] ?? ""}
                                  onChange={(e) => update((d) => ({ ...d, partAmounts: { ...d.partAmounts, [c]: { ...d.partAmounts[c], [p]: e.target.value } } }))}
                                  className={`h-8 w-24 text-right tabular-nums ${parseFee(draft.partAmounts[c]?.[p] ?? "") === null ? "border-destructive" : ""}`}
                                />
                              </div>
                            </td>
                          ))}
                          <td className="px-2 sm:px-3 py-1.5 text-right font-semibold tabular-nums">{inr(total(c))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bus fee per stop */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold">Bus fee per stop for {draft.toYear} (₹ / year)</h3>
              {sortedStops.length === 0 ? (
                <p className="text-sm text-muted-foreground">No bus stops yet.</p>
              ) : (
                <div className="border rounded-xl overflow-hidden">
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0">
                        <tr className="bg-muted border-b text-xs text-muted-foreground">
                          <th className="text-left px-2 sm:px-3 py-2 font-medium">Stop</th>
                          <th className="hidden sm:table-cell text-right px-2 sm:px-3 py-2 font-medium">Now</th>
                          <th className="text-right px-2 sm:px-3 py-2 font-medium">{draft.toYear}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sortedStops.map((s) => {
                          const text = draft.stopFees[s.id!] ?? "";
                          const n = parseFee(text);
                          return (
                            <tr key={s.id} className="border-b last:border-0">
                              <td className="px-2 sm:px-3 py-1.5 [overflow-wrap:anywhere]">
                                {s.name}{s.busNumber && <span className="text-xs text-muted-foreground"> · {s.busNumber}</span>}
                                <span className="block sm:hidden text-xs text-muted-foreground tabular-nums">now {inr(s.busFee ?? 0)}</span>
                              </td>
                              <td className="hidden sm:table-cell px-2 sm:px-3 py-1.5 text-right text-muted-foreground tabular-nums">{inr(s.busFee ?? 0)}</td>
                              <td className="px-2 sm:px-3 py-1.5">
                                <div className="flex justify-end">
                                  <Input
                                    aria-label={`Bus fee for ${s.name}`}
                                    inputMode="numeric"
                                    value={text}
                                    onChange={(e) => update((d) => ({ ...d, stopFees: { ...d.stopFees, [s.id!]: e.target.value } }))}
                                    className={`h-8 w-20 sm:w-28 text-right tabular-nums ${n === null ? "border-destructive" : n !== (s.busFee ?? 0) ? "border-amber-400 bg-amber-50/60 dark:bg-amber-950/30" : ""}`}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {built && built.problems.length > 0 && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive space-y-0.5" role="alert">
                {built.problems.slice(0, 6).map((p) => <p key={p}>{p}</p>)}
                {built.problems.length > 6 && <p>… and {built.problems.length - 6} more</p>}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setDraft(null)} disabled={saving}>Cancel</Button>
              <Button onClick={() => setConfirming(true)} disabled={saving || !built || built.problems.length > 0}>
                {mode === "edit" ? `Save ${draft.toYear} fees` : `Start ${draft.toYear}`}
              </Button>
            </div>
          </>
        )}
      </CardContent>

      <AlertDialog open={confirming} onOpenChange={(o) => !saving && setConfirming(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{mode === "edit" ? `Save the ${draft?.toYear} fees?` : `Start academic year ${draft?.toYear}?`}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                {mode === "start" && (
                  <>
                    <p>New admissions will join {draft?.toYear} with these fees.</p>
                    <p>No student changes yet: each class keeps its {draft?.fromLabel} fee and balance until you promote it in step 2. Fee collection for {draft?.fromLabel} continues as normal until then.</p>
                  </>
                )}
                <p>Fees for {classes.length} classes{changedStops ? ` and new bus fee for ${changedStops} ${changedStops === 1 ? "stop" : "stops"}` : ""} will be saved in Fee Management → Configuration.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); save(); }} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              {mode === "edit" ? "Save fees" : `Start ${draft?.toYear}`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <StopFeeApplyDialog changes={stopFeeChanges} onClose={() => setStopFeeChanges(null)} />
    </Card>
  );
}
