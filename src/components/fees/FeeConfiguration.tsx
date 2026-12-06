import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { BookOpen, Bus, Loader2, Save, Search, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";
import { saveFeeStructure, updateFeeStructure, type FeeStructure } from "@/lib/feeService";
import { subscribeStops, updateStop, type BusStop } from "@/lib/transportService";
import { compareClasses } from "@/lib/pendingFeeReport";
import StopFeeApplyDialog from "@/components/fees/StopFeeApplyDialog";
import type { StopFeeChange } from "@/lib/academicYearService";

interface Props {
  structures: FeeStructure[];
  loading?: boolean;
}

const MAX_FEE = 10_000_000;

/** Typed text → a whole rupee amount, or null if it isn't one. */
function parseFee(text: string): number | null {
  const t = text.trim();
  if (t === "") return 0;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 && n <= MAX_FEE && Number.isInteger(n) ? n : null;
}

/**
 * Fees page → Configuration.
 *  • Academic fee per class (feeStructure): pre-fills the academic fee on new admissions.
 *  • Bus fee per stop (the stop's busFee, same value as Transport → Manage Stops):
 *    used as the bus fee when a stop is picked on a new admission. After a change
 *    the students at that stop (current academic year) can be updated in one go.
 * Academic fee changes don't change students already admitted; use Edit Student Fee for them.
 * Unsaved typing is kept even if the saved data refreshes in the background.
 */
export default function FeeConfiguration({ structures, loading }: Props) {
  // ── Academic fee per class ────────────────────────────────────────────────
  const classes = useMemo(() => {
    const extra = structures.map((s) => s.grade).filter((g) => g && !CLASS_OPTIONS.includes(g));
    return [...new Set([...CLASS_OPTIONS, ...extra])].sort(compareClasses);
  }, [structures]);
  const savedAcademic = (grade: string) => {
    const docs = structures.filter((s) => s.grade === grade);
    return docs.length ? docs[0].academicFee ?? 0 : null; // newest first (list is ordered by updatedAt)
  };
  const [academicDraft, setAcademicDraft] = useState<Record<string, string>>({});
  const [savingAcademic, setSavingAcademic] = useState(false);

  // A class counts as changed when its typed fee differs from the saved one
  // (or, for a class with nothing saved yet, when something was typed).
  const academicChanged = (grade: string, text: string) => {
    const n = parseFee(text);
    if (n === null) return false;
    const saved = savedAcademic(grade);
    return saved === null ? text.trim() !== "" : n !== saved;
  };
  const academicChanges = Object.entries(academicDraft).filter(([grade, text]) => academicChanged(grade, text));
  const academicInvalid = Object.values(academicDraft).some((t) => parseFee(t) === null);

  const saveAcademic = async () => {
    if (academicInvalid) return toast.error("Enter whole rupee amounts only.");
    setSavingAcademic(true);
    try {
      for (const [grade, text] of academicChanges) {
        const fee = parseFee(text)!;
        const docs = structures.filter((s) => s.grade === grade && s.id);
        if (docs.length) {
          // Update every saved structure for this class, so lookups agree whichever one they find.
          await Promise.all(docs.map((d) => updateFeeStructure(d.id!, { grade, academicFee: fee })));
        } else {
          await saveFeeStructure({ grade, academicFee: fee, stopFees: [] });
        }
      }
      toast.success(`Academic fee saved for ${academicChanges.length} ${academicChanges.length === 1 ? "class" : "classes"}.`);
      setAcademicDraft({});
    } catch {
      toast.error("Couldn't save the academic fees. Please try again.");
    } finally {
      setSavingAcademic(false);
    }
  };

  // ── Bus fee per stop ──────────────────────────────────────────────────────
  const [stops, setStops] = useState<BusStop[]>([]);
  const [stopsLoading, setStopsLoading] = useState(true);
  const [stopSearch, setStopSearch] = useState("");
  const [busDraft, setBusDraft] = useState<Record<string, string>>({});
  const [savingBus, setSavingBus] = useState(false);

  useEffect(
    () =>
      subscribeStops(
        (list) => { setStops(list); setStopsLoading(false); },
        () => { setStopsLoading(false); toast.error("Unable to load bus stops"); },
      ),
    [],
  );

  const sortedStops = useMemo(
    () => [...stops].filter((s) => s.id).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
    [stops],
  );
  const visibleStops = useMemo(() => {
    const q = stopSearch.trim().toLowerCase();
    return q ? sortedStops.filter((s) => `${s.name} ${s.busNumber ?? ""} ${s.landmark ?? ""}`.toLowerCase().includes(q)) : sortedStops;
  }, [sortedStops, stopSearch]);

  const savedBus = (id: string) => sortedStops.find((s) => s.id === id)?.busFee ?? 0;
  const busChanges = Object.entries(busDraft).filter(([id, text]) => {
    const n = parseFee(text);
    return n !== null && n !== savedBus(id);
  });
  const busInvalid = Object.values(busDraft).some((t) => parseFee(t) === null);

  // After saving, offer to update the students at the changed stops.
  const [stopFeeChanges, setStopFeeChanges] = useState<StopFeeChange[] | null>(null);

  const saveBus = async () => {
    if (busInvalid) return toast.error("Enter whole rupee amounts only.");
    setSavingBus(true);
    try {
      const changes: StopFeeChange[] = busChanges.map(([id, text]) => ({
        stopId: id,
        stopName: sortedStops.find((s) => s.id === id)?.name ?? "",
        oldFee: savedBus(id),
        newFee: parseFee(text)!,
      }));
      await Promise.all(changes.map((c) => updateStop(c.stopId, { busFee: c.newFee })));
      toast.success(`Bus fee saved for ${busChanges.length} ${busChanges.length === 1 ? "stop" : "stops"}.`);
      setBusDraft({});
      setStopFeeChanges(changes);
    } catch {
      toast.error("Couldn't save the bus fees. Please try again.");
    } finally {
      setSavingBus(false);
    }
  };

  const feeInput = (opts: { id: string; label: string; value: string; changed: boolean; invalid: boolean; onChange: (v: string) => void }) => (
    <Input
      id={opts.id}
      aria-label={opts.label}
      type="number"
      min={0}
      step={1}
      inputMode="numeric"
      value={opts.value}
      onChange={(e) => opts.onChange(e.target.value)}
      className={`h-9 w-36 text-right tabular-nums ${opts.invalid ? "border-destructive" : opts.changed ? "border-amber-400 bg-amber-50/60" : ""}`}
    />
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
      {/* Academic fee per class */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-primary" /> Academic fee per class
          </CardTitle>
          <CardDescription>Yearly academic fee filled in for new admissions in each class.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="border rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/50 border-b text-xs text-muted-foreground">
                  <th className="text-left px-4 py-2.5 font-medium">Class</th>
                  <th className="text-right px-4 py-2.5 font-medium">Academic fee (₹ / year)</th>
                </tr>
              </thead>
              <tbody>
                {loading
                  ? CLASS_OPTIONS.map((c) => (
                      <tr key={c} className="border-b last:border-0"><td colSpan={2} className="px-4 py-2"><Skeleton className="h-8 w-full" /></td></tr>
                    ))
                  : classes.map((grade) => {
                      const saved = savedAcademic(grade);
                      const value = academicDraft[grade] ?? (saved === null ? "" : String(saved));
                      const n = parseFee(value);
                      return (
                        <tr key={grade} className="border-b last:border-0">
                          <td className="px-4 py-2">
                            <label htmlFor={`acad-${grade}`} className="font-medium">{grade}</label>
                            {saved === null && <span className="ml-2 text-xs text-muted-foreground">not set</span>}
                          </td>
                          <td className="px-4 py-2">
                            <div className="flex justify-end">
                              {feeInput({
                                id: `acad-${grade}`,
                                label: `Academic fee for class ${grade}`,
                                value,
                                changed: grade in academicDraft && academicChanged(grade, value),
                                invalid: n === null,
                                onChange: (v) => setAcademicDraft((d) => ({ ...d, [grade]: v })),
                              })}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
              </tbody>
            </table>
          </div>
          <SaveBar
            count={academicChanges.length}
            invalid={academicInvalid}
            saving={savingAcademic}
            onSave={saveAcademic}
            onUndo={() => setAcademicDraft({})}
          />
        </CardContent>
      </Card>

      {/* Bus fee per stop */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Bus className="h-4 w-4 text-blue-500" /> Bus fee per stop
          </CardTitle>
          <CardDescription>
            Yearly bus fee for each stop, the same for every class. It's the fee set in Transport → Manage Stops and is used when the stop is picked on a new admission.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              aria-label="Search stops"
              placeholder="Search stop or bus number..."
              className="pl-9 h-9"
              value={stopSearch}
              onChange={(e) => setStopSearch(e.target.value)}
            />
          </div>
          <div className="border rounded-xl overflow-hidden">
            <div className="max-h-[520px] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-muted border-b text-xs text-muted-foreground">
                    <th className="text-left px-4 py-2.5 font-medium">Stop</th>
                    <th className="text-left px-4 py-2.5 font-medium">Bus</th>
                    <th className="text-right px-4 py-2.5 font-medium">Bus fee (₹ / year)</th>
                  </tr>
                </thead>
                <tbody>
                  {stopsLoading ? (
                    [0, 1, 2, 3].map((i) => (
                      <tr key={i} className="border-b last:border-0"><td colSpan={3} className="px-4 py-2"><Skeleton className="h-8 w-full" /></td></tr>
                    ))
                  ) : visibleStops.length === 0 ? (
                    <tr><td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">{sortedStops.length ? "No stop matches your search." : "No bus stops yet. Add them in Transport → Manage Stops."}</td></tr>
                  ) : (
                    visibleStops.map((s) => {
                      const saved = s.busFee ?? 0;
                      const value = busDraft[s.id!] ?? String(saved);
                      const n = parseFee(value);
                      return (
                        <tr key={s.id} className="border-b last:border-0">
                          <td className="px-4 py-2">
                            <label htmlFor={`stop-${s.id}`} className="font-medium">{s.name}</label>
                            {s.landmark && <p className="text-xs text-muted-foreground">{s.landmark}</p>}
                          </td>
                          <td className="px-4 py-2 text-muted-foreground whitespace-nowrap">{s.busNumber || "—"}</td>
                          <td className="px-4 py-2">
                            <div className="flex justify-end">
                              {feeInput({
                                id: `stop-${s.id}`,
                                label: `Bus fee for ${s.name}`,
                                value,
                                changed: s.id! in busDraft && n !== null && n !== saved,
                                invalid: n === null,
                                onChange: (v) => setBusDraft((d) => ({ ...d, [s.id!]: v })),
                              })}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <SaveBar count={busChanges.length} invalid={busInvalid} saving={savingBus} onSave={saveBus} onUndo={() => setBusDraft({})} />
        </CardContent>
      </Card>

      <p className="xl:col-span-2 text-xs text-muted-foreground">
        These fees apply to new admissions and to students when they are promoted to the next academic year.
        When you change a stop's bus fee you can update the students at that stop at once; to change one student's fee use Fee Management → Edit Student Fee.
      </p>

      <StopFeeApplyDialog changes={stopFeeChanges} onClose={() => setStopFeeChanges(null)} />
    </div>
  );
}

function SaveBar({ count, invalid, saving, onSave, onUndo }: { count: number; invalid: boolean; saving: boolean; onSave: () => void; onUndo: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className={`text-xs ${invalid ? "text-destructive" : "text-muted-foreground"}`} aria-live="polite">
        {invalid ? "Enter whole rupee amounts only." : count > 0 ? `${count} unsaved ${count === 1 ? "change" : "changes"} (highlighted).` : "All changes saved."}
      </p>
      <div className="flex gap-2">
        {count > 0 && (
          <Button variant="outline" size="sm" onClick={onUndo} disabled={saving}>
            <Undo2 className="h-4 w-4 mr-1.5" /> Undo
          </Button>
        )}
        <Button size="sm" onClick={onSave} disabled={saving || invalid || count === 0}>
          {saving ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <Save className="h-4 w-4 mr-1.5" />}
          {saving ? "Saving..." : "Save changes"}
        </Button>
      </div>
    </div>
  );
}
