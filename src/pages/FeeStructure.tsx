import { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BookOpen, Save, IndianRupee, Bus, Printer, CalendarRange, Search, Download, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import {
  subscribeFeeStructures, saveFeeStructure, updateFeeStructure, subscribeAllFeeBills, checkBillNumberExists,
  getFeeBillsByRegNo, saveFeeBill, searchStudentsForFeeCollection, getFeeStructureByGrade,
  type FeeStructure, type StopFee, type FeeBill,
} from "@/lib/feeService";
import { fetchStops, type BusStop } from "@/lib/transportService";
import { fetchStudents } from "@/lib/firestoreService";
import { CLASS_OPTIONS, type StudentFormData } from "@/lib/admissionTypes";

const FeeStructurePage = () => {
  const [stops, setStops] = useState<BusStop[]>([]);
  const [structures, setStructures] = useState<FeeStructure[]>([]);
  const [bills, setBills] = useState<FeeBill[]>([]);
  const [allStudents, setAllStudents] = useState<(StudentFormData & { id: string })[]>([]);
  const [isFetchingData, setIsFetchingData] = useState(true);

  // Tab 3: Config State
  const [selectedGrade, setSelectedGrade] = useState("");
  const [academicFee, setAcademicFee] = useState(0);
  const [stopFees, setStopFees] = useState<StopFee[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Tab 2: History State
  const [billFilterMode, setBillFilterMode] = useState<"all" | "today" | "yesterday" | "range">("today");
  const [billFromDate, setBillFromDate] = useState("");
  const [billToDate, setBillToDate] = useState("");

  // Tab 1: Collection State
  const [searchRegNo, setSearchRegNo] = useState("");
  const [searchingStudent, setSearchingStudent] = useState(false);
  const [foundStudent, setFoundStudent] = useState<(StudentFormData & { id: string }) | null>(null);
  const [matchingStudents, setMatchingStudents] = useState<any[]>([]);
  
  const [academicTotalDue, setAcademicTotalDue] = useState(0);
  const [busTotalDue, setBusTotalDue] = useState(0);
  const [academicPreviouslyPaid, setAcademicPreviouslyPaid] = useState(0);
  const [busPreviouslyPaid, setBusPreviouslyPaid] = useState(0);
  
  const [currentAcademicPaid, setCurrentAcademicPaid] = useState<number | "">("");
  const [currentBusPaid, setCurrentBusPaid] = useState<number | "">("");
  const [paymentMode, setPaymentMode] = useState<"cash" | "upi" | "card" | "bank-transfer">("cash");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [customBillNumber, setCustomBillNumber] = useState("");
  const [customBillDate, setCustomBillDate] = useState(new Date().toISOString().split("T")[0]);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Load stops and students once on mount
  useEffect(() => {
    fetchStops().then(setStops).catch(() => {});
    fetchStudents().then(setAllStudents).catch(() => {});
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

  // =========================================================================
  // LOGIC: CONFIGURATION (TAB 3)
  // =========================================================================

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

  const handleSaveStructure = async () => {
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

  // =========================================================================
  // LOGIC: COLLECTION (TAB 1)
  // =========================================================================

  const selectStudentForFee = async (student: any) => {
    setMatchingStudents([]);
    setFoundStudent(student);
    try {
      const baseBusFee = Number(student.vanFee || 0);
      const totalFinalFee = Number(student.finalFee || student.totalFee || 0);
      const baseAcademicFee = Math.max(0, totalFinalFee - baseBusFee);

      const feeStruct = await getFeeStructureByGrade(student.classApplyingFor);
      if (!feeStruct) {
        toast.warning(`Note: No global fee structure defined for class ${student.classApplyingFor}.`);
      }
      
      const regNoToUse = student.registrationNumber || student.admissionNumber;
      const previousBills = await getFeeBillsByRegNo(regNoToUse);
      
      let pastAcPaid = 0;
      let pastBusPaid = 0;
      previousBills.forEach(b => {
        pastAcPaid += Number(b.academicPaid || 0);
        pastBusPaid += Number(b.busPaid || 0);
      });
      
      setAcademicTotalDue(baseAcademicFee);
      setBusTotalDue(baseBusFee);
      setAcademicPreviouslyPaid(pastAcPaid);
      setBusPreviouslyPaid(pastBusPaid);
    } catch (err) {
      toast.error("Error loading student details");
    }
  };

  const handleSearchStudent = async () => {
    if (!searchRegNo.trim()) return;
    setSearchingStudent(true);
    setFoundStudent(null);
    setMatchingStudents([]);
    setCurrentAcademicPaid("");
    setCurrentBusPaid("");
    setPaymentNotes("");
    setCustomBillNumber("");
    setCustomBillDate(new Date().toISOString().split("T")[0]);
    
    try {
      const students = await searchStudentsForFeeCollection(searchRegNo);
      if (!students || students.length === 0) {
        toast.error("No student found with that Name or ID.");
        setSearchingStudent(false);
        return;
      }
      
      if (students.length === 1) {
        await selectStudentForFee(students[0]);
      } else {
        setMatchingStudents(students);
      }
    } catch (err) {
      toast.error("Error searching for student");
    } finally {
      setSearchingStudent(false);
    }
  };

  const handleProcessPayment = async () => {
    if (!foundStudent) return;
    const acPaid = Number(currentAcademicPaid) || 0;
    const bsPaid = Number(currentBusPaid) || 0;
    
    if (acPaid <= 0 && bsPaid <= 0) {
      toast.error("Please enter an amount to pay.");
      return;
    }

    if (!customBillNumber.trim()) {
      toast.error("Bill Number is required.");
      return;
    }

    if (customBillNumber) {
      const exists = await checkBillNumberExists(customBillNumber);
      if (exists) {
        toast.error("This bill number has already been entered.");
        return;
      }
    }
    setSubmittingPayment(true);
    try {
      const regNo = foundStudent.registrationNumber || foundStudent.admissionNumber || "UNKNOWN";
      
      const academicBalanceBeforeThis = Math.max(0, academicTotalDue - academicPreviouslyPaid);
      const busBalanceBeforeThis = Math.max(0, busTotalDue - busPreviouslyPaid);
      
      const totalDueBeforeThis = academicBalanceBeforeThis + busBalanceBeforeThis;
      const totalPaidThisTime = acPaid + bsPaid;
      const balanceAfterThis = Math.max(0, totalDueBeforeThis - totalPaidThisTime);
      
      const billData: Omit<FeeBill, "id" | "createdAt" | "updatedAt"> = {
        billDate: customBillDate || new Date().toISOString().split("T")[0],
        billNumber: customBillNumber || undefined,
        regNo,
        studentName: foundStudent.studentFullName,
        className: foundStudent.classApplyingFor,
        section: foundStudent.section || "",
        academicDue: academicBalanceBeforeThis,
        busDue: busBalanceBeforeThis,
        academicPaid: acPaid,
        busPaid: bsPaid,
        totalPaid: totalPaidThisTime,
        totalDue: totalDueBeforeThis,
        balanceAmount: balanceAfterThis,
        paymentMode,
        notes: paymentNotes
      };
      
      await saveFeeBill(billData);
      toast.success("Payment processed successfully!");
      
      // Reset form and re-search to update dues
      setCurrentAcademicPaid("");
      setCurrentBusPaid("");
      setPaymentNotes("");
      
      const previousBills = await getFeeBillsByRegNo(regNo);
      let pastAcPaid = 0;
      let pastBusPaid = 0;
      previousBills.forEach(b => {
        pastAcPaid += Number(b.academicPaid || 0);
        pastBusPaid += Number(b.busPaid || 0);
      });
      setAcademicPreviouslyPaid(pastAcPaid);
      setBusPreviouslyPaid(pastBusPaid);
      
      // Ask user to print receipt
      const latestBill = previousBills[0]; // because it's sorted desc
      if (latestBill) {
          handlePrintReceipt(latestBill);
      }
      
    } catch (err) {
      toast.error("Failed to process payment");
    } finally {
      setSubmittingPayment(false);
    }
  };

  const academicCurrentBalance = Math.max(0, academicTotalDue - academicPreviouslyPaid);
  const busCurrentBalance = Math.max(0, busTotalDue - busPreviouslyPaid);

  // =========================================================================
  // LOGIC: HISTORY & EXPORT (TAB 2)
  // =========================================================================

  const getBillDateKey = (timestampOrBill: any): string => {
    if (timestampOrBill && timestampOrBill.billDate) return timestampOrBill.billDate;
    const timestamp = timestampOrBill && timestampOrBill.createdAt ? timestampOrBill.createdAt : timestampOrBill;
    const rawMillis = (timestamp as { toMillis?: () => number } | undefined)?.toMillis?.() ?? Number(timestamp);
    const date = new Date(rawMillis);
    if (Number.isNaN(date.getTime())) return "";

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const formatBillDateTime = (billOrTimestamp: any): { date: string; time: string } => {
    let dateStr = "";
    let timeStr = "";
    
    if (billOrTimestamp && billOrTimestamp.billDate) {
      const parts = billOrTimestamp.billDate.split("-");
      if (parts.length === 3) dateStr = parts[2] + "/" + parts[1] + "/" + parts[0];
    }
    
    const timestamp = billOrTimestamp && billOrTimestamp.createdAt ? billOrTimestamp.createdAt : billOrTimestamp;
    const rawMillis = (timestamp as { toMillis?: () => number } | undefined)?.toMillis?.() ?? Number(timestamp);
    const date = new Date(rawMillis);
    
    if (!Number.isNaN(date.getTime())) {
      if (!dateStr) dateStr = date.toLocaleDateString("en-IN");
      timeStr = date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } else {
      if (!dateStr) dateStr = "N/A";
      timeStr = "N/A";
    }

    return { date: dateStr, time: timeStr };
  };

  const filteredBills = useMemo(() => {
    const todayKey = getBillDateKey(new Date());
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = getBillDateKey(yesterday);

    return bills.filter((bill) => {
      const billKey = getBillDateKey(bill);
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

  const handleExportCSV = () => {
    if (filteredBills.length === 0) {
      toast.error("No bills to export for the selected filter.");
      return;
    }

    const headers = [
      "Bill No", "Student Name", "Reg No", "Class", "Section", "Date", "Time", "Mode", 
      "Academic Paid", "Bus Paid", "Total Paid", "Total Due", "Balance", "Notes"
    ];

    const rows = filteredBills.map(bill => {
      const { date, time } = formatBillDateTime(bill);
      const billNumber = bill.billNumber ? `BL-${String(bill.billNumber).padStart(4, "0")}` : "N/A";
      return [
        billNumber,
        `"${bill.studentName || ""}"`,
        bill.regNo,
        bill.className,
        bill.section || "",
        date,
        time,
        bill.paymentMode,
        bill.academicPaid || 0,
        bill.busPaid || 0,
        bill.totalPaid || 0,
        bill.totalDue || 0,
        bill.balanceAmount || 0,
        `"${bill.notes || ""}"`
      ].join(",");
    });

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Fee_Collection_Export_${new Date().toLocaleDateString('en-IN').replace(/\//g, '-')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Export successful!");
  };

  const handlePrintReceipt = (bill: FeeBill) => {
    const billNumber = bill.billNumber ? String(bill.billNumber).padStart(4, "0") : "N/A";
    const { date, time } = formatBillDateTime(bill);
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
              <div class="row"><span><strong>Class:</strong> ${bill.className}</span><span><strong>Section:</strong> ${bill.section || "N/A"}</span></div>
              <div class="row"><span><strong>Date:</strong> ${date}</span><span><strong>Time:</strong> ${time}</span></div>

              <div class="box">
                <table>
                  <thead>
                    <tr><th>Fee Type</th><th>Due Before Payment (₹)</th><th>Paid (₹)</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>Academic Fee</td><td>${Math.max(0, Number(bill.academicDue || 0)).toLocaleString("en-IN")}</td><td>${Math.max(0, Number(bill.academicPaid || 0)).toLocaleString("en-IN")}</td></tr>
                    <tr><td>Bus Fee</td><td>${Math.max(0, Number(bill.busDue || 0)).toLocaleString("en-IN")}</td><td>${Math.max(0, Number(bill.busPaid || 0)).toLocaleString("en-IN")}</td></tr>
                  </tbody>
                </table>

                <div class="totals">
                  <div class="total-card"><div class="label">Total Paid</div><div class="value">₹${Math.max(0, Number(bill.totalPaid || 0)).toLocaleString("en-IN")}</div></div>
                  <div class="total-card"><div class="label">Remaining Balance</div><div class="value">₹${Math.max(0, Number(bill.balanceAmount || 0)).toLocaleString("en-IN")}</div></div>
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
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Fee Management</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Collect student fees, manage fee structures, and export collection reports.
        </p>
      </div>

      <Tabs defaultValue="collect" className="space-y-6">
        <TabsList className="grid w-full grid-cols-3 max-w-[500px]">
          <TabsTrigger value="collect">Collect Fee</TabsTrigger>
          <TabsTrigger value="history">History & Export</TabsTrigger>
          <TabsTrigger value="config">Configuration</TabsTrigger>
        </TabsList>

        {/* ========================================================= */}
        {/* TAB 1: COLLECT FEE */}
        {/* ========================================================= */}
        <TabsContent value="collect" className="space-y-4 outline-none">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-4">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <Search className="h-4 w-4 text-primary" /> Search Student
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col sm:flex-row gap-3 max-w-lg">
                <Input 
                  placeholder="Search by Name, Reg No or Admission No..." 
                  value={searchRegNo}
                  onChange={(e) => setSearchRegNo(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleSearchStudent() }}
                  className="flex-1"
                />
                <Button onClick={handleSearchStudent} disabled={searchingStudent || !searchRegNo.trim()}>
                  {searchingStudent ? "Searching..." : "Find"}
                </Button>
              </div>
            </CardContent>
          </Card>

          
          {matchingStudents.length > 0 && (
            <Card className="border-0 shadow-sm border-t-4 border-t-orange-500 mb-4">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">Multiple Students Found</CardTitle>
                <CardDescription>Please select the correct student from the list below:</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-2">
                  {matchingStudents.map(s => (
                    <Button 
                      key={s.id} 
                      variant="outline" 
                      className="justify-start h-auto py-3 px-4 flex flex-col items-start gap-1"
                      onClick={() => selectStudentForFee(s)}
                    >
                      <div className="font-semibold text-slate-800">{s.studentFullName}</div>
                      <div className="text-xs text-slate-500 flex gap-2">
                        <span>Reg: {s.registrationNumber || "N/A"}</span>
                        <span>•</span>
                        <span>Class: {s.classApplyingFor} {s.section || ""}</span>
                        <span>•</span>
                        <span>Father: {s.fatherName}</span>
                      </div>
                    </Button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
          {foundStudent && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Card className="border-0 shadow-sm border-t-4 border-t-primary">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold">Student & Due Details</CardTitle>
                  <CardDescription>
                    {foundStudent.studentFullName} ({foundStudent.registrationNumber || foundStudent.admissionNumber})
                    <br/>
                    Class: {foundStudent.classApplyingFor} {foundStudent.section ? ` - ${foundStudent.section}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-lg space-y-3">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-600 font-medium">Total Academic Fee:</span>
                      <span className="font-semibold text-slate-900">₹{academicTotalDue.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-600 font-medium text-emerald-600">Paid Previously:</span>
                      <span className="font-semibold text-emerald-700">- ₹{academicPreviouslyPaid.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between items-center text-base pt-2 border-t border-slate-200">
                      <span className="text-slate-800 font-bold">Academic Balance:</span>
                      <span className="font-bold text-amber-600">₹{academicCurrentBalance.toLocaleString('en-IN')}</span>
                    </div>
                  </div>

                  <div className="bg-slate-50 p-4 rounded-lg space-y-3">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-600 font-medium">Total Bus Fee:</span>
                      <span className="font-semibold text-slate-900">₹{busTotalDue.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-600 font-medium text-emerald-600">Paid Previously:</span>
                      <span className="font-semibold text-emerald-700">- ₹{busPreviouslyPaid.toLocaleString('en-IN')}</span>
                    </div>
                    <div className="flex justify-between items-center text-base pt-2 border-t border-slate-200">
                      <span className="text-slate-800 font-bold">Bus Balance:</span>
                      <span className="font-bold text-amber-600">₹{busCurrentBalance.toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                  
                  <div className="p-4 bg-red-50 rounded-lg flex justify-between items-center">
                    <span className="font-bold text-red-800">Total Outstanding:</span>
                    <span className="text-xl font-bold text-red-700">₹{(academicCurrentBalance + busCurrentBalance).toLocaleString('en-IN')}</span>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-0 shadow-sm">
                 <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <IndianRupee className="h-4 w-4 text-emerald-600" /> Process Payment
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Academic Fee Payment (₹)</Label>
                    <Input 
                      type="number" min={0} max={academicCurrentBalance}
                      placeholder={`Max ₹${academicCurrentBalance}`}
                      value={currentAcademicPaid}
                      onChange={(e) => setCurrentAcademicPaid(e.target.value ? Number(e.target.value) : "")}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Bus Fee Payment (₹)</Label>
                    <Input 
                      type="number" min={0} max={busCurrentBalance}
                      placeholder={`Max ₹${busCurrentBalance}`}
                      value={currentBusPaid}
                      onChange={(e) => setCurrentBusPaid(e.target.value ? Number(e.target.value) : "")}
                      disabled={busTotalDue === 0}
                    />
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                    <div className="space-y-2">
                      <Label>Date</Label>
                      <Input 
                        type="date"
                        value={customBillDate}
                        onChange={(e) => setCustomBillDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Bill Number *</Label>
                      <Input 
                        placeholder="Enter Bill Number"
                        value={customBillNumber}
                        onChange={(e) => setCustomBillNumber(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label>Mode</Label>
                      <Select value={paymentMode} onValueChange={(val: any) => setPaymentMode(val)}>
                        <SelectTrigger><SelectValue/></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cash">Cash</SelectItem>
                          <SelectItem value="upi">UPI</SelectItem>
                          <SelectItem value="card">Card</SelectItem>
                          <SelectItem value="bank-transfer">Bank Transfer</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  
                  <div className="space-y-2 pt-2">
                    <Label>Notes (Optional)</Label>
                    <Input 
                      placeholder="e.g. Paid via GPay ID xyz..."
                      value={paymentNotes}
                      onChange={(e) => setPaymentNotes(e.target.value)}
                    />
                  </div>

                  <div className="pt-4">
                    <Button className="w-full h-12 bg-emerald-600 hover:bg-emerald-700" onClick={handleProcessPayment} disabled={submittingPayment}>
                      <CheckCircle2 className="h-4 w-4 mr-2" />
                      {submittingPayment ? "Processing..." : `Pay ₹${((Number(currentAcademicPaid)||0) + (Number(currentBusPaid)||0)).toLocaleString('en-IN')}`}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {foundStudent && (
            <div className="mt-8">
              <Card className="border-0 shadow-sm border-t-4 border-t-slate-800">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Printer className="h-4 w-4" /> Previous Receipts
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 border-y text-slate-500">
                        <tr>
                          <th className="text-left px-4 py-3 font-medium w-28">Bill No</th>
                          <th className="text-left px-4 py-3 font-medium">Date</th>
                          <th className="text-left px-4 py-3 font-medium">Mode</th>
                          <th className="text-right px-4 py-3 font-medium">Paid (₹)</th>
                          <th className="text-right px-4 py-3 font-medium">Bal (₹)</th>
                          <th className="text-center px-4 py-3 font-medium w-16">Receipt</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const studentBills = bills
                            .filter(b => b.regNo === foundStudent.registrationNumber || b.regNo === foundStudent.admissionNumber)
                            .sort((a, b) => {
                               const aDate = a.billDate || "";
                               const bDate = b.billDate || "";
                               if (aDate !== bDate) return bDate.localeCompare(aDate);
                               const ta = a.createdAt?.seconds || 0;
                               const tb = b.createdAt?.seconds || 0;
                               return tb - ta;
                            });
                            
                          if (studentBills.length === 0) {
                            return <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No previous payments found.</td></tr>;
                          }

                          // Compute dynamic running balance backward from the CURRENT live outstanding balance
                          let runningBalance = (academicTotalDue + busTotalDue) - (academicPreviouslyPaid + busPreviouslyPaid);
                          runningBalance = Math.max(0, runningBalance);

                          return studentBills.map((bill, index) => {
                            const { date } = formatBillDateTime(bill);
                            const billNumber = bill.billNumber ? `BL-${String(bill.billNumber).padStart(4, "0")}` : "N/A";
                            const modeLabel = bill.paymentMode ? bill.paymentMode.charAt(0).toUpperCase() + bill.paymentMode.slice(1).replace("-", " ") : "N/A";
                            const paidThisTime = Math.max(0, Number(bill.totalPaid || 0));
                            
                            const displayBalance = runningBalance;
                            // Add this payment back for the next older bill in the iteration
                            runningBalance += paidThisTime;

                            return (
                              <tr key={bill.id} className="border-b last:border-0 hover:bg-muted/20">
                                <td className="px-4 py-3 font-semibold text-slate-900">{billNumber}</td>
                                <td className="px-4 py-3">{date}</td>
                                <td className="px-4 py-3"><span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{modeLabel}</span></td>
                                <td className="px-4 py-3 text-right font-medium text-emerald-700">₹{paidThisTime.toLocaleString("en-IN")}</td>
                                <td className="px-4 py-3 text-right font-medium text-amber-700">₹{displayBalance.toLocaleString("en-IN")}</td>
                                <td className="px-4 py-3 text-center">
                                  <button type="button" onClick={() => handlePrintReceipt(bill)} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-600 transition-colors hover:bg-blue-100 hover:text-blue-800" title="Print Receipt">
                                    <Printer className="h-4 w-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabsContent>


        {/* ========================================================= */}
        {/* TAB 2: HISTORY & EXPORT */}
        {/* ========================================================= */}
        <TabsContent value="history" className="space-y-4 outline-none">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3 space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <IndianRupee className="h-4 w-4 text-primary" /> Fee Collection History
                </CardTitle>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="rounded-full bg-muted px-3 py-1">Bills: {filteredBills.length}</span>
                  <span className="rounded-full bg-muted px-3 py-1">Total collection: ₹{billTotals.totalCollection.toLocaleString("en-IN")}</span>
                  <Button onClick={handleExportCSV} variant="outline" size="sm" className="h-8 ml-2 text-emerald-700 border-emerald-200 bg-emerald-50 hover:bg-emerald-100 hover:text-emerald-800">
                    <Download className="h-3.5 w-3.5 mr-1.5" /> Export to CSV
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-[1.1fr_auto] gap-3 items-end">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <Button variant={billFilterMode === "all" ? "default" : "outline"} onClick={() => setBillFilterMode("all")} className="justify-start">All</Button>
                  <Button variant={billFilterMode === "today" ? "default" : "outline"} onClick={() => setBillFilterMode("today")} className="justify-start">Today</Button>
                  <Button variant={billFilterMode === "yesterday" ? "default" : "outline"} onClick={() => setBillFilterMode("yesterday")} className="justify-start">Yesterday</Button>
                  <Button variant={billFilterMode === "range" ? "default" : "outline"} onClick={() => setBillFilterMode("range")} className="justify-start">Between Dates</Button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs flex items-center gap-1.5"><CalendarRange className="h-3.5 w-3.5" /> From</Label>
                    <Input type="date" value={billFromDate} onChange={(e) => { setBillFromDate(e.target.value); setBillFilterMode("range"); }} className="h-9"/>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs flex items-center gap-1.5"><CalendarRange className="h-3.5 w-3.5" /> To</Label>
                    <Input type="date" value={billToDate} onChange={(e) => { setBillToDate(e.target.value); setBillFilterMode("range"); }} className="h-9"/>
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

              <div className="border rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[1100px]">
                    <thead>
                      <tr className="bg-muted/50 border-b text-xs text-muted-foreground">
                        <th className="text-left px-4 py-2.5 font-medium w-28">Bill No</th>
                        <th className="text-left px-4 py-2.5 font-medium">Student Name</th>
                        <th className="text-left px-4 py-2.5 font-medium">Reg No</th>
                        <th className="text-left px-4 py-2.5 font-medium">Class</th>
                        <th className="text-left px-4 py-2.5 font-medium">Date</th>
                        <th className="text-left px-4 py-2.5 font-medium">Mode</th>
                        <th className="text-right px-4 py-2.5 font-medium">Paid (₹)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Bal (₹)</th>
                        <th className="text-center px-4 py-2.5 font-medium w-16">Receipt</th>
                      </tr>
                    </thead>
                    <tbody>
                      {isFetchingData ? (
                        <tr>
                          <td colSpan={9} className="px-4 py-4">
                            <div className="space-y-3"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
                          </td>
                        </tr>
                      ) : filteredBills.length === 0 ? (
                        <tr><td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">No bills found for the selected interval.</td></tr>
                      ) : (
                        (() => {
                          return filteredBills.map((bill) => {
                            const { date } = formatBillDateTime(bill);
                            const billNumber = bill.billNumber ? `BL-${String(bill.billNumber).padStart(4, "0")}` : "N/A";
                            const modeLabel = bill.paymentMode ? bill.paymentMode.charAt(0).toUpperCase() + bill.paymentMode.slice(1).replace("-", " ") : "N/A";
                            const paidThisTime = Math.max(0, Number(bill.totalPaid || 0));
                            
                            let displayBalance = Math.max(0, Number(bill.balanceAmount || 0)); // fallback
                            
                            const student = allStudents.find(s => s.registrationNumber === bill.regNo || s.admissionNumber === bill.regNo);
                            if (student) {
                               const baseBusFee = Number(student.vanFee || 0);
                               const totalFinalFee = Number(student.finalFee || student.totalFee || 0);
                               const baseAcademicFee = Math.max(0, totalFinalFee - baseBusFee);
                               const currentTotalDue = baseAcademicFee + baseBusFee;
                               
                               const allTheirBills = bills.filter(b => b.regNo === bill.regNo).sort((a, b) => {
                                  const aDate = a.billDate || "";
                               const bDate = b.billDate || "";
                               if (aDate !== bDate) return bDate.localeCompare(aDate);
                               const ta = a.createdAt?.seconds || 0;
                               const tb = b.createdAt?.seconds || 0;
                               return tb - ta; // newest first
                               });
                               
                               let totalPaidAllTime = 0;
                               allTheirBills.forEach(b => totalPaidAllTime += Number(b.totalPaid || 0));
                               
                               let runningBalance = Math.max(0, currentTotalDue - totalPaidAllTime);
                               
                               for (let i = 0; i < allTheirBills.length; i++) {
                                  const b = allTheirBills[i];
                                  if (b.id === bill.id) {
                                     displayBalance = runningBalance;
                                     break;
                                  }
                                  runningBalance += Number(b.totalPaid || 0);
                               }
                            }

                            return (
                              <tr key={bill.id} className="border-b last:border-0 hover:bg-muted/20">
                                <td className="px-4 py-2.5 font-semibold text-slate-900">{billNumber}</td>
                                <td className="px-4 py-2.5 font-medium">{bill.studentName}</td>
                                <td className="px-4 py-2.5 text-muted-foreground">{bill.regNo}</td>
                                <td className="px-4 py-2.5">{bill.className}</td>
                                <td className="px-4 py-2.5">{date}</td>
                                <td className="px-4 py-2.5"><span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{modeLabel}</span></td>
                                <td className="px-4 py-2.5 text-right font-medium text-emerald-700">₹{paidThisTime.toLocaleString("en-IN")}</td>
                                <td className="px-4 py-2.5 text-right font-medium text-amber-700">₹{displayBalance.toLocaleString("en-IN")}</td>
                                <td className="px-4 py-2.5 text-center">
                                  <button type="button" onClick={() => handlePrintReceipt(bill)} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-600 transition-colors hover:bg-blue-100 hover:text-blue-800" title="Print Receipt">
                                    <Printer className="h-4 w-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          });
                        })()
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ========================================================= */}
        {/* TAB 3: CONFIGURATION */}
        {/* ========================================================= */}
        <TabsContent value="config" className="space-y-4 outline-none">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2">
              <Card className="border-0 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-primary" />
                    {editingId ? "Edit Fee Structure" : "New Fee Structure"}
                  </CardTitle>
                  <CardDescription>Configure standard academic and transport fees per class.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="space-y-1 max-w-xs">
                    <Label>Grade / Class *</Label>
                    <Select value={selectedGrade} onValueChange={setSelectedGrade}>
                      <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                      <SelectContent>
                        {CLASS_OPTIONS.map((grade) => (
                          <SelectItem key={grade} value={grade}>{grade}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label className="flex items-center gap-1.5"><IndianRupee className="h-3.5 w-3.5 text-primary" /> Academic Fee (₹ per year)</Label>
                      <Input type="number" min={0} value={academicFee} onChange={(e) => setAcademicFee(Math.max(0, Number(e.target.value)))}/>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5"><Bus className="h-3.5 w-3.5 text-blue-500" /> Bus Stop Fees (₹ per year)</Label>
                    {stopFees.length === 0 ? (
                      <div className="border rounded-lg py-8 text-center">
                        <p className="text-sm text-muted-foreground">No bus stops configured yet.</p>
                      </div>
                    ) : (
                      <div className="border rounded-lg overflow-hidden">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-muted/50 border-b">
                              <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">Stop Name</th>
                              <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground w-44">Yearly Bus Fee (₹)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {stopFees.map((sf) => (
                              <tr key={sf.stopId} className="border-b last:border-0 hover:bg-muted/20">
                                <td className="px-4 py-2 font-medium">{sf.stopName}</td>
                                <td className="px-4 py-2">
                                  <Input type="number" min={0} className="h-8 text-sm max-w-[130px]" value={sf.fee} onChange={(e) => updateStopFee(sf.stopId, Number(e.target.value))}/>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <Button onClick={handleSaveStructure} disabled={saving}>
                    <Save className="h-4 w-4 mr-1.5" />
                    {saving ? "Saving…" : editingId ? "Update Structure" : "Save Structure"}
                  </Button>
                </CardContent>
              </Card>
            </div>

            <div>
              <Card className="border-0 shadow-sm">
                <CardHeader className="pb-3"><CardTitle className="text-base font-semibold">Saved Structures</CardTitle></CardHeader>
                <CardContent>
                  {isFetchingData ? (
                    <div className="space-y-3"><Skeleton className="h-20 w-full" /><Skeleton className="h-20 w-full" /></div>
                  ) : structures.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">No structures saved yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {structures.map((s) => (
                        <button key={s.id} onClick={() => setSelectedGrade(s.grade)} className={`w-full text-left px-3 py-2.5 rounded-lg border text-sm transition-colors ${selectedGrade === s.grade ? "border-primary bg-primary/5 text-primary font-medium" : "border-border hover:bg-muted"}`}>
                          <p className="font-medium">{s.grade}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">Academic: ₹{s.academicFee.toLocaleString()}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default FeeStructurePage;
