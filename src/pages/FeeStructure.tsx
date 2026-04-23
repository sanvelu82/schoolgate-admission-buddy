import { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { BookOpen, Save, IndianRupee, Bus, Printer, CalendarRange } from "lucide-react";
import { toast } from "sonner";
import {
  subscribeFeeStructures, saveFeeStructure, updateFeeStructure, subscribeAllFeeBills,
  type FeeStructure, type StopFee, type FeeBill,
} from "@/lib/feeService";
import { fetchStops, type BusStop } from "@/lib/transportService";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";

const FeeStructurePage = () => {
  const [stops, setStops] = useState<BusStop[]>([]);
  const [structures, setStructures] = useState<FeeStructure[]>([]);
  const [bills, setBills] = useState<FeeBill[]>([]);
  const [selectedGrade, setSelectedGrade] = useState("");
  const [academicFee, setAcademicFee] = useState(0);
  const [stopFees, setStopFees] = useState<StopFee[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [billFilterMode, setBillFilterMode] = useState<"all" | "today" | "yesterday" | "range">("all");
  const [billFromDate, setBillFromDate] = useState("");
  const [billToDate, setBillToDate] = useState("");
  const [isFetchingData, setIsFetchingData] = useState(true);

  // Load stops once on mount
  useEffect(() => {
    fetchStops().then(setStops).catch(() => {});
  }, []);

  // Subscribe to saved fee structures
  useEffect(() => {
    let u1_done = false;
    let u2_done = false;
    const checkDone = () => { if (u1_done && u2_done) setIsFetchingData(false); };

    const unsub = subscribeFeeStructures((data) => {
      setStructures(data);
      u1_done = true;
      checkDone();
    });
    const unsubBills = subscribeAllFeeBills((data) => {
      setBills(data);
      u2_done = true;
      checkDone();
    }, () => {
      toast.error("Unable to load fee bills");
    });
    return () => {
      unsub();
      unsubBills();
    };
  }, []);

  // Whenever the selected year or loaded data changes, populate the form
  const populateForm = useCallback(
    (grade: string, allStops: BusStop[], allStructures: FeeStructure[]) => {
      const existing = allStructures.find((s) => s.grade === grade);
      const baseStopFees: StopFee[] = allStops.map((s) => {
        const found = existing?.stopFees?.find((sf) => sf.stopId === s.id);
        return found ?? { stopId: s.id!, stopName: s.name, fee: 0 };
      });
      if (existing) {
        setEditingId(existing.id!);
        setAcademicFee(existing.academicFee);
        setStopFees(baseStopFees);
      } else {
        setEditingId(null);
        setAcademicFee(0);
        setStopFees(baseStopFees);
      }
    },
    [],
  );

  useEffect(() => {
    populateForm(selectedGrade, stops, structures);
  }, [selectedGrade, stops, structures, populateForm]);

  const updateStopFee = (stopId: string, fee: number) =>
    setStopFees((prev) =>
      prev.map((sf) => (sf.stopId === stopId ? { ...sf, fee: Math.max(0, fee) } : sf)),
    );

  const handleSave = async () => {
    if (!selectedGrade) {
      toast.error("Grade is required");
      return;
    }
    setSaving(true);
    try {
      const payload = { grade: selectedGrade, academicFee, stopFees };
      if (editingId) {
        await updateFeeStructure(editingId, payload);
        toast.success("Fee structure updated");
      } else {
        await saveFeeStructure(payload);
        toast.success("Fee structure saved");
      }
    } catch {
      toast.error("Failed to save fee structure");
    } finally {
      setSaving(false);
    }
  };

  const getBillDateKey = (timestamp: unknown): string => {
    const rawMillis = (timestamp as { toMillis?: () => number } | undefined)?.toMillis?.() ?? Number(timestamp);
    const date = new Date(rawMillis);
    if (Number.isNaN(date.getTime())) return "";

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const formatBillDateTime = (timestamp: unknown): { date: string; time: string } => {
    const rawMillis = (timestamp as { toMillis?: () => number } | undefined)?.toMillis?.() ?? Number(timestamp);
    const date = new Date(rawMillis);
    if (Number.isNaN(date.getTime())) {
      return { date: "N/A", time: "N/A" };
    }

    return {
      date: date.toLocaleDateString("en-IN"),
      time: date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    };
  };

  const filteredBills = useMemo(() => {
    const todayKey = getBillDateKey(new Date());
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = getBillDateKey(yesterday);

    return bills.filter((bill) => {
      const billKey = getBillDateKey(bill.createdAt);
      if (!billKey) return false;

      if (billFilterMode === "today") {
        return billKey === todayKey;
      }

      if (billFilterMode === "yesterday") {
        return billKey === yesterdayKey;
      }

      if (billFilterMode === "range") {
        if (!billFromDate || !billToDate) return true;
        return billKey >= billFromDate && billKey <= billToDate;
      }

      return true;
    });
  }, [bills, billFilterMode, billFromDate, billToDate]);

  const billTotals = useMemo(() => {
    return filteredBills.reduce(
      (acc, bill) => {
        const totalPaid = Math.max(0, Number(bill.totalPaid || 0));
        acc.totalCollection += totalPaid;

        const mode = bill.paymentMode;
        if (mode === "cash") acc.cash += totalPaid;
        if (mode === "upi") acc.upi += totalPaid;
        if (mode === "card") acc.card += totalPaid;
        if (mode === "bank-transfer") acc.bankTransfer += totalPaid;

        return acc;
      },
      { totalCollection: 0, cash: 0, upi: 0, card: 0, bankTransfer: 0 },
    );
  }, [filteredBills]);

  const handlePrintReceipt = (bill: FeeBill) => {
    const billNumber = bill.billNumber ? String(bill.billNumber).padStart(4, "0") : "N/A";
    const { date, time } = formatBillDateTime(bill.createdAt);
    const printWindow = window.open("", "", "height=650,width=850");

    if (!printWindow) {
      toast.error("Failed to open print window");
      return;
    }

    const paymentMode = bill.paymentMode ? bill.paymentMode.replace("-", " ") : "N/A";
    const receiptHtml = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Receipt ${billNumber}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 24px; color: #111827; }
            .sheet { max-width: 720px; margin: 0 auto; border: 1px solid #d1d5db; border-radius: 16px; overflow: hidden; }
            .head { padding: 18px 20px; background: #f8fafc; border-bottom: 1px solid #e5e7eb; }
            .head h1 { margin: 0; font-size: 20px; }
            .sub { margin-top: 4px; font-size: 12px; color: #6b7280; }
            .body { padding: 20px; }
            .row { display: flex; justify-content: space-between; gap: 16px; margin-bottom: 10px; font-size: 13px; }
            .box { border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px; margin-top: 14px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #e5e7eb; padding: 10px; font-size: 13px; }
            th { background: #f9fafb; text-align: left; }
            .totals { margin-top: 14px; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
            .total-card { border: 1px solid #e5e7eb; border-radius: 12px; padding: 12px; }
            .label { font-size: 11px; color: #6b7280; text-transform: uppercase; letter-spacing: 0.06em; }
            .value { font-size: 15px; font-weight: 700; margin-top: 4px; }
            .footer { margin-top: 18px; font-size: 11px; color: #6b7280; text-align: center; }
          </style>
        </head>
        <body>
          <div class="sheet">
            <div class="head">
              <h1>Fee Receipt</h1>
              <div class="sub">Bill No: BL-${billNumber}</div>
            </div>
            <div class="body">
              <div class="row"><span><strong>Student:</strong> ${bill.studentName}</span><span><strong>Reg No:</strong> ${bill.regNo}</span></div>
              <div class="row"><span><strong>Class:</strong> ${bill.className}</span><span><strong>Section:</strong> ${bill.section}</span></div>
              <div class="row"><span><strong>Date:</strong> ${date}</span><span><strong>Time:</strong> ${time}</span></div>

              <div class="box">
                <table>
                  <thead>
                    <tr><th>Fee Type</th><th>Due (₹)</th><th>Paid (₹)</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>Academic Fee</td><td>${Math.max(0, Number(bill.academicDue || 0)).toLocaleString("en-IN")}</td><td>${Math.max(0, Number(bill.academicPaid || 0)).toLocaleString("en-IN")}</td></tr>
                    <tr><td>Bus Fee</td><td>${Math.max(0, Number(bill.busDue || 0)).toLocaleString("en-IN")}</td><td>${Math.max(0, Number(bill.busPaid || 0)).toLocaleString("en-IN")}</td></tr>
                  </tbody>
                </table>

                <div class="totals">
                  <div class="total-card"><div class="label">Total Due</div><div class="value">₹${Math.max(0, Number(bill.totalDue || 0)).toLocaleString("en-IN")}</div></div>
                  <div class="total-card"><div class="label">Total Paid</div><div class="value">₹${Math.max(0, Number(bill.totalPaid || 0)).toLocaleString("en-IN")}</div></div>
                  <div class="total-card"><div class="label">Balance</div><div class="value">₹${Math.max(0, Number(bill.balanceAmount || 0)).toLocaleString("en-IN")}</div></div>
                  <div class="total-card"><div class="label">Mode</div><div class="value">${paymentMode}</div></div>
                </div>
              </div>

              ${bill.notes ? `<div class="box"><div class="label">Notes</div><div class="value" style="font-size: 13px; font-weight: 500;">${bill.notes}</div></div>` : ""}

              <div class="footer">Generated automatically by Schoolgate Admission Buddy</div>
            </div>
          </div>
          <script>
            window.print();
            setTimeout(() => window.close(), 300);
          </script>
        </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(receiptHtml);
    printWindow.document.close();
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Fee Structure</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Define academic fees and bus stop fees class-wise.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

        {/* ── Left: edit form ── */}
        <div className="lg:col-span-2">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-primary" />
                {editingId ? "Edit Fee Structure" : "New Fee Structure"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">

              {/* Grade */}
              <div className="space-y-1 max-w-xs">
                <Label>Grade / Class *</Label>
                <Select value={selectedGrade} onValueChange={setSelectedGrade}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select class" />
                  </SelectTrigger>
                  <SelectContent>
                    {CLASS_OPTIONS.map((grade) => (
                      <SelectItem key={grade} value={grade}>{grade}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* General fees */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="flex items-center gap-1.5">
                    <IndianRupee className="h-3.5 w-3.5 text-primary" /> Academic Fee (₹ per year)
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    value={academicFee}
                    onChange={(e) => setAcademicFee(Math.max(0, Number(e.target.value)))}
                  />
                </div>
              </div>

              {/* Bus stop fees table */}
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <Bus className="h-3.5 w-3.5 text-blue-500" /> Bus Stop Fees (₹ per year)
                </Label>
                {stopFees.length === 0 ? (
                  <div className="border rounded-lg py-8 text-center">
                    <p className="text-sm text-muted-foreground">
                      No bus stops configured yet.
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Add stops in <strong>Transport Management</strong> first, then come back here.
                    </p>
                  </div>
                ) : (
                  <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/50 border-b">
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">
                            Stop Name
                          </th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground w-44">
                            Yearly Bus Fee (₹)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {stopFees.map((sf) => (
                          <tr key={sf.stopId} className="border-b last:border-0 hover:bg-muted/20">
                            <td className="px-4 py-2 font-medium">{sf.stopName}</td>
                            <td className="px-4 py-2">
                              <Input
                                type="number"
                                min={0}
                                className="h-8 text-sm max-w-[130px]"
                                value={sf.fee}
                                onChange={(e) => updateStopFee(sf.stopId, Number(e.target.value))}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <Button onClick={handleSave} disabled={saving}>
                <Save className="h-4 w-4 mr-1.5" />
                {saving ? "Saving…" : editingId ? "Update Structure" : "Save Structure"}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* ── Right: saved structures list ── */}
        <div>
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">Saved Structures</CardTitle>
            </CardHeader>
            <CardContent>
              {isFetchingData ? (
                <div className="space-y-3">
                  <Skeleton className="h-20 w-full rounded-lg" />
                  <Skeleton className="h-20 w-full rounded-lg" />
                  <Skeleton className="h-20 w-full rounded-lg" />
                </div>
              ) : structures.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  No structures saved yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {structures.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setSelectedGrade(s.grade)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg border text-sm transition-colors ${
                        selectedGrade === s.grade
                          ? "border-primary bg-primary/5 text-primary font-medium"
                          : "border-border hover:bg-muted"
                      }`}
                    >
                      <p className="font-medium">{s.grade}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Academic: ₹{s.academicFee.toLocaleString()}
                      </p>
                      {!!s.stopFees?.length && (
                        <p className="text-xs text-muted-foreground">
                          {s.stopFees.length} stop fee{s.stopFees.length > 1 ? "s" : ""} configured
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <IndianRupee className="h-4 w-4 text-primary" /> Fee Collection
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="rounded-full bg-muted px-3 py-1">Bills: {filteredBills.length}</span>
              <span className="rounded-full bg-muted px-3 py-1">Total collection: ₹{billTotals.totalCollection.toLocaleString("en-IN")}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_auto] gap-3 items-end">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Button
                variant={billFilterMode === "all" ? "default" : "outline"}
                onClick={() => setBillFilterMode("all")}
                className="justify-start"
              >
                All
              </Button>
              <Button
                variant={billFilterMode === "today" ? "default" : "outline"}
                onClick={() => setBillFilterMode("today")}
                className="justify-start"
              >
                Today
              </Button>
              <Button
                variant={billFilterMode === "yesterday" ? "default" : "outline"}
                onClick={() => setBillFilterMode("yesterday")}
                className="justify-start"
              >
                Yesterday
              </Button>
              <Button
                variant={billFilterMode === "range" ? "default" : "outline"}
                onClick={() => setBillFilterMode("range")}
                className="justify-start"
              >
                Between Days
              </Button>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="space-y-1">
                <Label className="text-xs flex items-center gap-1.5">
                  <CalendarRange className="h-3.5 w-3.5" /> From
                </Label>
                <Input
                  type="date"
                  value={billFromDate}
                  onChange={(e) => {
                    setBillFromDate(e.target.value);
                    setBillFilterMode("range");
                  }}
                  className="h-9"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs flex items-center gap-1.5">
                  <CalendarRange className="h-3.5 w-3.5" /> To
                </Label>
                <Input
                  type="date"
                  value={billToDate}
                  onChange={(e) => {
                    setBillToDate(e.target.value);
                    setBillFilterMode("range");
                  }}
                  className="h-9"
                />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border bg-slate-50 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-slate-500">Total Collection</p>
              <p className="mt-1 text-lg font-semibold text-slate-900">₹{billTotals.totalCollection.toLocaleString("en-IN")}</p>
            </div>
            <div className="rounded-xl border bg-emerald-50 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-emerald-700">Cash</p>
              <p className="mt-1 text-lg font-semibold text-emerald-800">₹{billTotals.cash.toLocaleString("en-IN")}</p>
            </div>
            <div className="rounded-xl border bg-sky-50 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-sky-700">UPI</p>
              <p className="mt-1 text-lg font-semibold text-sky-800">₹{billTotals.upi.toLocaleString("en-IN")}</p>
            </div>
            <div className="rounded-xl border bg-violet-50 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-violet-700">Card</p>
              <p className="mt-1 text-lg font-semibold text-violet-800">₹{billTotals.card.toLocaleString("en-IN")}</p>
            </div>
          </div>

          <div className="rounded-xl border bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <p className="text-xs uppercase tracking-wide text-amber-700">Bank Transfer</p>
              <p className="text-sm font-semibold text-amber-900">₹{billTotals.bankTransfer.toLocaleString("en-IN")}</p>
            </div>
            <p className="text-xs text-amber-700">Filtered collection totals update instantly for the selected interval.</p>
          </div>

          <div className="border rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[1100px]">
                <thead>
                  <tr className="bg-muted/50 border-b text-xs text-muted-foreground">
                    <th className="text-left px-4 py-2.5 font-medium w-28">Bill No</th>
                    <th className="text-left px-4 py-2.5 font-medium">Student Name</th>
                    <th className="text-left px-4 py-2.5 font-medium">Reg No</th>
                    <th className="text-left px-4 py-2.5 font-medium">Class</th>
                    <th className="text-left px-4 py-2.5 font-medium w-20">Section</th>
                    <th className="text-left px-4 py-2.5 font-medium">Date</th>
                    <th className="text-left px-4 py-2.5 font-medium">Time</th>
                    <th className="text-left px-4 py-2.5 font-medium">Mode</th>
                    <th className="text-right px-4 py-2.5 font-medium">Total Paid (₹)</th>
                    <th className="text-right px-4 py-2.5 font-medium">Total Balance (₹)</th>
                    <th className="text-center px-4 py-2.5 font-medium w-16">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {isFetchingData ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-4">
                        <div className="space-y-3">
                          <Skeleton className="h-12 w-full" />
                          <Skeleton className="h-12 w-full" />
                          <Skeleton className="h-12 w-full" />
                        </div>
                      </td>
                    </tr>
                  ) : filteredBills.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">
                        No bills found for the selected interval.
                      </td>
                    </tr>
                  ) : (
                    filteredBills.map((bill) => {
                      const { date, time } = formatBillDateTime(bill.createdAt);
                      const billNumber = bill.billNumber ? `BL-${String(bill.billNumber).padStart(4, "0")}` : "N/A";
                      const modeLabel = bill.paymentMode
                        ? bill.paymentMode.charAt(0).toUpperCase() + bill.paymentMode.slice(1).replace("-", " ")
                        : "N/A";

                      return (
                        <tr key={bill.id} className="border-b last:border-0 hover:bg-muted/20">
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{billNumber}</td>
                          <td className="px-4 py-2.5 font-medium">{bill.studentName}</td>
                          <td className="px-4 py-2.5 text-muted-foreground">{bill.regNo}</td>
                          <td className="px-4 py-2.5">{bill.className}</td>
                          <td className="px-4 py-2.5">{bill.section}</td>
                          <td className="px-4 py-2.5">{date}</td>
                          <td className="px-4 py-2.5">{time}</td>
                          <td className="px-4 py-2.5">
                            <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                              {modeLabel}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium text-emerald-700">
                            ₹{Math.max(0, Number(bill.totalPaid || 0)).toLocaleString("en-IN")}
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium text-amber-700">
                            ₹{Math.max(0, Number(bill.balanceAmount || 0)).toLocaleString("en-IN")}
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handlePrintReceipt(bill)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-600 transition-colors hover:bg-blue-100 hover:text-blue-800"
                              title="Print Receipt"
                            >
                              <Printer className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default FeeStructurePage;
