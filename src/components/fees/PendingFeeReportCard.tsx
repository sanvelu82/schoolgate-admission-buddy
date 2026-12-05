import { useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import {
  ALL, buildPendingFeeCsv, buildPendingFeeRows, compareClasses, pendingFeeFileName, sumRows,
  type ReportBill, type ReportStudent,
} from "@/lib/pendingFeeReport";

interface Props {
  students: ReportStudent[];
  bills: ReportBill[];
  loading?: boolean;
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Class / section wise pending-fee report, downloaded as CSV (opens in Excel). */
export default function PendingFeeReportCard({ students, bills, loading }: Props) {
  const [className, setClassName] = useState(ALL);
  const [section, setSection] = useState(ALL);
  const [columns, setColumns] = useState<"split" | "total">("split");
  const [includeTotals, setIncludeTotals] = useState(true);
  const [includeBills, setIncludeBills] = useState(false);
  const [onlyPending, setOnlyPending] = useState(false);

  const classOptions = useMemo(
    () => [...new Set(students.map((s) => (s.classApplyingFor ?? "").trim()).filter(Boolean))].sort(compareClasses),
    [students],
  );
  const sectionOptions = useMemo(
    () =>
      [...new Set(
        students
          .filter((s) => className === ALL || (s.classApplyingFor ?? "").trim() === className)
          .map((s) => (s.section ?? "").trim())
          .filter(Boolean),
      )].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [students, className],
  );

  const filter = { className, section, onlyPending };
  const rows = useMemo(
    () => buildPendingFeeRows(students, bills, { className, section, onlyPending }),
    [students, bills, className, section, onlyPending],
  );
  const totals = useMemo(() => sumRows(rows), [rows]);

  const handleDownload = () => {
    if (rows.length === 0) {
      toast.error("No students match this class and section.");
      return;
    }
    const csv = buildPendingFeeCsv(rows, { columns, includeTotals, includeBills });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = pendingFeeFileName(filter);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success(`Pending fee report downloaded (${rows.length} students).`);
  };

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-primary" /> Pending Fee Report
        </CardTitle>
        <CardDescription>
          Class and section wise fee, paid and balance for each student, as a CSV file that opens in Excel.
          Figures match the Collect Fee screen.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <Label htmlFor="pending-class" className="text-xs">Class</Label>
            <Select value={className} onValueChange={(v) => { setClassName(v); setSection(ALL); }}>
              <SelectTrigger id="pending-class" className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All classes</SelectItem>
                {classOptions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pending-section" className="text-xs">Section</Label>
            <Select value={section} onValueChange={setSection}>
              <SelectTrigger id="pending-section" className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All sections</SelectItem>
                {sectionOptions.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pending-columns" className="text-xs">Fee columns</Label>
            <Select value={columns} onValueChange={(v) => setColumns(v as "split" | "total")}>
              <SelectTrigger id="pending-columns" className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="split">Split up: academic, bus and total</SelectItem>
                <SelectItem value="total">Total fee, paid and balance only</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-6">
          <div className="flex items-center gap-2">
            <Switch id="pending-totals" checked={includeTotals} onCheckedChange={setIncludeTotals} />
            <Label htmlFor="pending-totals" className="text-sm font-normal">Subtotal per class &amp; section, and grand total</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="pending-bills" checked={includeBills} onCheckedChange={setIncludeBills} />
            <Label htmlFor="pending-bills" className="text-sm font-normal">Bill-wise paid details (all bills on the student's row)</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="pending-only" checked={onlyPending} onCheckedChange={(v) => setOnlyPending(v === true)} />
            <Label htmlFor="pending-only" className="text-sm font-normal">Only students with a balance</Label>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-xl border bg-slate-50 px-4 py-3">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-live="polite">
            {loading ? (
              <span className="text-muted-foreground">Loading students and bills…</span>
            ) : (
              <>
                <span>Students: <strong>{totals.students}</strong></span>
                <span>Total fee: <strong>{rupees(totals.totalFee)}</strong></span>
                <span>Paid: <strong>{rupees(totals.totalPaid)}</strong></span>
                <span className="text-destructive">Balance: <strong>{rupees(totals.totalBalance)}</strong></span>
              </>
            )}
          </div>
          <Button onClick={handleDownload} disabled={loading} size="sm" className="h-9 bg-emerald-600 hover:bg-emerald-700">
            <Download className="h-3.5 w-3.5 mr-1.5" /> Download CSV
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
