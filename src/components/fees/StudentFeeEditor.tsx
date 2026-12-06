import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, Save, Search, Trash2, UserPen, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { authService } from "@/lib/authService";
import { studentFeeSplit, sumPaid } from "@/lib/feeBillLogic";
import { matchStudents } from "@/lib/studentSearch";
import { billsOfCurrentYear } from "../../../functions/src/academicYearLogic";
import {
  computeFeeTotals, prepareFeeUpdate, readFeeDetails, saveStudentFeeDetails, storedTotalsDiffer,
  type StoredStudentFee, type StudentFeeDetails,
} from "@/lib/studentFeeEdit";

export type EditableStudent = StoredStudentFee & {
  id: string;
  studentFullName?: string;
  registrationNumber?: string;
  admissionNumber?: string;
  classApplyingFor?: string;
  section?: string;
  fatherName?: string;
};

interface Props {
  students: EditableStudent[];
  bills: { regNo: string; academicPaid?: unknown; busPaid?: unknown }[];
  loading?: boolean;
  /** Called after a save with the fields that were written. */
  onSaved: (studentId: string, update: Record<string, unknown>) => void;
}

type FormState = {
  academicFee: string;
  vanFee: string;
  additionalFees: { name: string; amount: string }[];
  scholarshipAmount: string;
  rteAmount: string;
  oldBalance: string;
  oldBalanceNote: string;
};

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

const toForm = (d: StudentFeeDetails): FormState => ({
  academicFee: String(d.academicFee),
  vanFee: String(d.vanFee),
  additionalFees: d.additionalFees.map((f) => ({ name: f.name, amount: String(f.amount) })),
  scholarshipAmount: String(d.scholarshipAmount),
  rteAmount: String(d.rteAmount),
  oldBalance: d.oldBalance ? String(d.oldBalance) : "",
  oldBalanceNote: d.oldBalanceNote,
});

const fromForm = (f: FormState): StudentFeeDetails => ({
  academicFee: num(f.academicFee),
  vanFee: num(f.vanFee),
  additionalFees: f.additionalFees.map((a) => ({ name: a.name, amount: num(a.amount) })),
  scholarshipAmount: num(f.scholarshipAmount),
  rteAmount: num(f.rteAmount),
  oldBalance: num(f.oldBalance),
  oldBalanceNote: f.oldBalanceNote,
});

function currentActor(): string {
  const u = authService.getUser();
  return u ? `${u.displayName} (${u.email})` : "Unknown staff";
}

/** Fees page → Edit Student Fee: change a student's fee and enter old balance. */
export default function StudentFeeEditor({ students, bills, loading, onSaved }: Props) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const oldBalanceInputRef = useRef<HTMLInputElement>(null);

  const student = useMemo(() => students.find((s) => s.id === selectedId) ?? null, [students, selectedId]);

  const matches = useMemo(() => matchStudents(students, search), [students, search]);

  const selectStudent = (s: EditableStudent) => {
    setSelectedId(s.id);
    setForm(toForm(readFeeDetails(s)));
    setReason("");
    setSearch("");
    // Old balance is the field most often entered: put the cursor there.
    setTimeout(() => oldBalanceInputRef.current?.focus(), 0);
  };

  // Keep the form if the same student's record refreshes, but drop it if they disappear.
  useEffect(() => {
    if (selectedId && !loading && !student) {
      setSelectedId(null);
      setForm(null);
    }
  }, [selectedId, student, loading]);

  const before = useMemo(() => (student ? readFeeDetails(student) : null), [student]);
  const paid = useMemo(() => {
    if (!student) return { academic: 0, bus: 0 };
    // Only this academic year's bills (earlier years' dues are in the old balance).
    return sumPaid(billsOfCurrentYear(student, bills));
  }, [bills, student]);

  const after = form ? fromForm(form) : null;
  const prepared = before && after ? prepareFeeUpdate(before, after) : null;
  const hasError = !!prepared && "error" in prepared && prepared.error !== "Nothing has changed.";
  const canSave = !!prepared && "update" in prepared && !saving;

  // Balances now and after the change, worked out exactly like Collect Fee.
  const balances = (s: StoredStudentFee) => {
    const { academicFee, busFee } = studentFeeSplit(s);
    const academic = Math.max(0, academicFee - paid.academic);
    const bus = Math.max(0, busFee - paid.bus);
    return { academicDue: academicFee, busDue: busFee, academic, bus, total: academic + bus };
  };
  const nowBal = student ? balances(student) : null;
  const newBal = student && prepared && "update" in prepared ? balances({ ...student, ...prepared.update }) : null;
  const newTotals = after ? computeFeeTotals(after) : null;

  const setField = (key: keyof Omit<FormState, "additionalFees">, value: string) =>
    setForm((f) => (f ? { ...f, [key]: value } : f));

  const handleSave = async () => {
    if (!student || !after || savingRef.current) return;
    if (!prepared || "error" in prepared) {
      if (prepared && "error" in prepared) toast.error(prepared.error);
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const update = await saveStudentFeeDetails({ studentId: student.id, after, actor: currentActor(), reason });
      onSaved(student.id, update);
      setReason("");
      toast.success(`Fee details saved for ${student.studentFullName || "the student"}.`);
    } catch (err) {
      toast.error((err as Error)?.message || "Couldn't save the fee details. Please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <UserPen className="h-4 w-4 text-primary" /> Edit Student Fee
          </CardTitle>
          <CardDescription>
            Find a student to change their fee or enter an old balance (unpaid fee from earlier years).
            Old balance is added to the academic fee and collected on Collect Fee as usual.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="fee-edit-search" className="sr-only">Search student</Label>
          <div className="relative max-w-xl">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="fee-edit-search"
              className="pl-9"
              placeholder={loading ? "Loading students…" : "Search by Name, Reg No or Admission No..."}
              value={search}
              disabled={loading}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && matches.length === 1) selectStudent(matches[0]); }}
              autoComplete="off"
            />
          </div>
          {search.trim() && (
            <div className="max-w-xl border rounded-lg divide-y max-h-72 overflow-y-auto" role="listbox" aria-label="Matching students">
              {matches.length === 0 ? (
                <p className="px-3 py-2 text-sm text-muted-foreground">No student found.</p>
              ) : (
                matches.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="option"
                    aria-selected={s.id === selectedId}
                    className="w-full text-left px-3 py-2 hover:bg-muted focus:bg-muted focus:outline-none"
                    onClick={() => selectStudent(s)}
                  >
                    <div className="font-semibold text-slate-800">{s.studentFullName || "Unnamed"}</div>
                    <div className="text-xs text-muted-foreground flex flex-wrap gap-x-2 gap-y-0.5">
                      <span>Reg: {s.registrationNumber || s.admissionNumber || "N/A"}</span>
                      <span>•</span>
                      <span>Class: {s.classApplyingFor} {s.section || ""}</span>
                      <span>•</span>
                      <span>Father: {s.fatherName || "—"}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {student && form && before && nowBal && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.3fr] gap-4">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">{student.studentFullName}</CardTitle>
              <CardDescription>
                Class {student.classApplyingFor}{student.section ? ` - ${student.section}` : ""} · Reg No {student.registrationNumber || student.admissionNumber}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="bg-slate-50 p-4 rounded-lg space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current fee</p>
                <Row label="Academic fee" value={rupees(before.academicFee)} />
                <Row label="Bus fee" value={rupees(before.vanFee)} />
                {before.additionalFees.map((f, i) => <Row key={i} label={f.name || "Additional fee"} value={rupees(f.amount)} />)}
                {before.scholarshipAmount > 0 && <Row label="Scholarship" value={`- ${rupees(before.scholarshipAmount)}`} />}
                {before.rteAmount > 0 && <Row label="RTE amount" value={`- ${rupees(before.rteAmount)}`} />}
                <Row label="Final fee" value={rupees(computeFeeTotals(before).finalFee)} strong />
                <Row label="Old balance" value={rupees(before.oldBalance)} />
              </div>
              <div className="bg-slate-50 p-4 rounded-lg space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Paid and balance</p>
                <Row label="Academic due (incl. old balance)" value={rupees(nowBal.academicDue)} />
                <Row label="Academic paid" value={`- ${rupees(paid.academic)}`} />
                <Row label="Bus due" value={rupees(nowBal.busDue)} />
                <Row label="Bus paid" value={`- ${rupees(paid.bus)}`} />
                <Row label="Total paid" value={rupees(paid.academic + paid.bus)} strong />
                <Row label="Total balance" value={rupees(nowBal.total)} strong />
              </div>
              {storedTotalsDiffer(student) && (
                <p className="flex gap-2 text-xs text-amber-700 bg-amber-50 rounded-md p-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  This student's saved total doesn't match the fee parts (often older records). Changing only the old balance keeps it as it is; changing any fee part recalculates it from the parts.
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">Change fee details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <div className="space-y-1">
                  <Label htmlFor="fee-old-balance">Old balance (₹)</Label>
                  <Input
                    id="fee-old-balance"
                    ref={oldBalanceInputRef}
                    type="number" min={0} inputMode="numeric"
                    placeholder="0"
                    value={form.oldBalance}
                    onChange={(e) => setField("oldBalance", e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fee-old-balance-note">Old balance note (optional)</Label>
                  <Input
                    id="fee-old-balance-note"
                    placeholder="e.g. 2025-26 dues"
                    value={form.oldBalanceNote}
                    maxLength={200}
                    onChange={(e) => setField("oldBalanceNote", e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <AmountField id="fee-academic" label="Academic fee (₹)" value={form.academicFee} onChange={(v) => setField("academicFee", v)} />
                <AmountField id="fee-bus" label="Bus fee (₹)" value={form.vanFee} onChange={(v) => setField("vanFee", v)} />
                <AmountField id="fee-scholarship" label="Scholarship (₹)" value={form.scholarshipAmount} onChange={(v) => setField("scholarshipAmount", v)} />
                <AmountField id="fee-rte" label="RTE amount (₹)" value={form.rteAmount} onChange={(v) => setField("rteAmount", v)} />
              </div>

              <div className="space-y-2">
                <Label>Additional fees</Label>
                {form.additionalFees.map((f, i) => (
                  <div key={i} className="flex gap-2">
                    <Input
                      aria-label={`Additional fee ${i + 1} name`}
                      placeholder="Name, e.g. Books"
                      value={f.name}
                      onChange={(e) => setForm((s) => s && { ...s, additionalFees: s.additionalFees.map((a, j) => (j === i ? { ...a, name: e.target.value } : a)) })}
                    />
                    <Input
                      aria-label={`Additional fee ${i + 1} amount`}
                      type="number" min={0} className="w-32"
                      value={f.amount}
                      onChange={(e) => setForm((s) => s && { ...s, additionalFees: s.additionalFees.map((a, j) => (j === i ? { ...a, amount: e.target.value } : a)) })}
                    />
                    <Button
                      type="button" variant="ghost" size="icon" aria-label={`Remove additional fee ${i + 1}`}
                      onClick={() => setForm((s) => s && { ...s, additionalFees: s.additionalFees.filter((_, j) => j !== i) })}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button" variant="outline" size="sm"
                  onClick={() => setForm((s) => s && { ...s, additionalFees: [...s.additionalFees, { name: "", amount: "" }] })}
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Add fee
                </Button>
              </div>

              <div className="space-y-1">
                <Label htmlFor="fee-edit-reason">Reason (optional, saved in the change log)</Label>
                <Input id="fee-edit-reason" placeholder="e.g. Old dues from last year" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
              </div>

              {newTotals && (
                <div className="rounded-lg bg-slate-50 p-3 text-sm space-y-1" aria-live="polite">
                  {prepared && "update" in prepared && "finalFee" in prepared.update && (
                    <Row label="New final fee" value={rupees(newTotals.finalFee)} />
                  )}
                  {newBal ? (
                    <Row label="Total balance after saving" value={`${rupees(nowBal.total)} → ${rupees(newBal.total)}`} strong />
                  ) : (
                    <p className={hasError ? "text-destructive" : "text-muted-foreground"}>
                      {prepared && "error" in prepared ? prepared.error : ""}
                    </p>
                  )}
                </div>
              )}

              <div className="flex gap-2">
                <Button className="flex-1 bg-emerald-600 hover:bg-emerald-700" onClick={handleSave} disabled={!canSave} aria-busy={saving}>
                  {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                  {saving ? "Saving..." : "Save fee details"}
                </Button>
                <Button variant="outline" onClick={() => { setForm(toForm(before)); setReason(""); }} disabled={saving}>
                  Reset
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? "pt-2 border-t border-slate-200 font-semibold text-slate-900" : "text-slate-600"}`}>
      <span>{label}</span>
      <span className={strong ? "" : "font-medium text-slate-900"}>{value}</span>
    </div>
  );
}

function AmountField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" min={0} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
