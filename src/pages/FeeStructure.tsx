import { Fragment, useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { IndianRupee, Printer, CalendarRange, Search, Download, CheckCircle2, Loader2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  subscribeFeeStructures, subscribeAllFeeBills, checkBillNumberExists,
  getFeeBillsByRegNo, saveFeeBill, searchStudentsForFeeCollection, getFeeStructureByGrade,
  describeFeeError, DuplicateBillNumberError, getSuggestedBillNumber,
  type FeeStructure, type FeeBill, type FeeBillChangeAction,
} from "@/lib/feeService";
import {
  newPaymentAttemptKey, studentFeeSplit, sumPaid, toAmount, billNumberKey, billNumberMatches, usedBillNumberKeys,
  validateFeePayment,
} from "@/lib/feeBillLogic";
import {
  describeReceiptError,
  getStoredReceiptLayout,
  printFeeReceipt,
  setStoredReceiptLayout,
  type ReceiptPrintLayout,
} from "@/lib/feeReceiptService";
import { authService } from "@/lib/authService";
import FeeBillChangeDialog from "@/components/fees/FeeBillChangeDialog";
import PendingFeeReportCard from "@/components/fees/PendingFeeReportCard";
import StudentFeeEditor from "@/components/fees/StudentFeeEditor";
import FeeConfiguration from "@/components/fees/FeeConfiguration";
import { matchStudents } from "@/lib/studentSearch";
import { subscribeStudents } from "@/lib/firestoreService";
import { type StudentFormData } from "@/lib/admissionTypes";
import {
  billsOfCurrentYear, billsOfEarlierYears, feeYearKey, yearLabelOf, studentRegKeys,
  fetchLeavingStudents, getStudentRecord, subscribeAcademicYearSettings, type AcademicYearSettings,
} from "@/lib/academicYearService";

/** A student on this page; `leaving` = on the Ready to Leave list (finished school, fee may still be due). */
type FeeStudent = StudentFormData & { id: string; leaving?: boolean; leavingYearLabel?: string };

// Sections of this page, opened from the sidebar with /fees?tab=<value>.
const FEE_TAB_INFO = {
  collect: { title: "Collect Fee", description: "Find a student, take a payment and print the receipt." },
  history: { title: "History & Export", description: "All bills by date or bill number, with CSV export." },
  pending: { title: "Pending Fees", description: "Class and section wise fee, paid and balance report." },
  "edit-fee": { title: "Edit Student Fee", description: "Change a student's fee or enter an old balance." },
  config: { title: "Configuration", description: "Academic and bus stop fees for each class." },
} as const;
type FeeTab = keyof typeof FEE_TAB_INFO;

/** Who is taking the payment, for the receipt ("" until the user has entered a name). */
const officeUserName = () => {
  const name = authService.getUser()?.displayName?.trim() ?? "";
  return name === "School User" ? "" : name;
};

const FeeStructurePage = () => {
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: FeeTab = tabParam && tabParam in FEE_TAB_INFO ? (tabParam as FeeTab) : "collect";
  const [structures, setStructures] = useState<FeeStructure[]>([]);
  const [bills, setBills] = useState<FeeBill[]>([]);
  const [allStudents, setAllStudents] = useState<FeeStudent[]>([]);
  const [yearSettings, setYearSettings] = useState<AcademicYearSettings | null>(null);
  // Edit Student Fee and the Pending report cover students still in school.
  const activeStudents = useMemo(() => allStudents.filter((s) => !s.leaving), [allStudents]);
  const [isFetchingData, setIsFetchingData] = useState(true);
  const [studentsLoaded, setStudentsLoaded] = useState(false);

  // Tab 3: Config State

  // Tab 2: History State
  const [billFilterMode, setBillFilterMode] = useState<"all" | "today" | "yesterday" | "range">("today");
  const [billFromDate, setBillFromDate] = useState("");
  const [billToDate, setBillToDate] = useState("");
  const [billNumberSearch, setBillNumberSearch] = useState("");

  // Tab 1: Collection State
  const [searchRegNo, setSearchRegNo] = useState("");
  const [searchingStudent, setSearchingStudent] = useState(false);
  const [foundStudent, setFoundStudent] = useState<FeeStudent | null>(null);
  const [matchingStudents, setMatchingStudents] = useState<any[]>([]);
  
  const [academicTotalDue, setAcademicTotalDue] = useState(0);
  const [busTotalDue, setBusTotalDue] = useState(0);
  
  const [currentAcademicPaid, setCurrentAcademicPaid] = useState<number | "">("");
  const [currentBusPaid, setCurrentBusPaid] = useState<number | "">("");
  const [paymentMode, setPaymentMode] = useState<"cash" | "upi" | "card" | "bank-transfer">("cash");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [customBillNumber, setCustomBillNumber] = useState("");
  const [customBillDate, setCustomBillDate] = useState(new Date().toISOString().split("T")[0]);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  // Guards against double clicks (state updates are async, a ref is not).
  const submittingRef = useRef(false);
  const printingRef = useRef(false);
  // One key per Pay attempt; a retry of the same attempt can't create a second bill.
  const paymentAttemptKeyRef = useRef<string | null>(null);
  const [receiptLayout, setReceiptLayout] = useState<ReceiptPrintLayout>(() => getStoredReceiptLayout());
  const updateReceiptLayout = (next: ReceiptPrintLayout) => {
    setReceiptLayout(next);
    setStoredReceiptLayout(next);
  };

  // Edit / delete with OTP
  const [changeBill, setChangeBill] = useState<FeeBill | null>(null);
  const [changeAction, setChangeAction] = useState<FeeBillChangeAction | null>(null);
  const openBillChange = (bill: FeeBill, action: FeeBillChangeAction) => {
    setChangeBill(bill);
    setChangeAction(action);
  };

  // Keep active students live via sharedStudentsQuery so edits in Students or
  // Edit Student Fee stay in sync without refreshing the page, plus Ready to Leave students.
  useEffect(() => {
    let activeRows: FeeStudent[] = [];
    let leavingRows: FeeStudent[] = [];
    let activeDone = false;
    let leavingDone = false;
    const publish = () => {
      setAllStudents([...activeRows, ...leavingRows]);
      if (activeDone && leavingDone) setStudentsLoaded(true);
    };

    const unsubStudents = subscribeStudents(
      (rows) => {
        activeRows = rows;
        activeDone = true;
        publish();
      },
      () => {
        activeDone = true;
        publish();
      },
    );

    fetchLeavingStudents()
      .then((leaving) => {
        leavingRows = leaving.map((l) => ({
          ...(l as unknown as StudentFormData),
          id: l.id,
          leaving: true,
          leavingYearLabel: l.leavingYearLabel,
        }));
      })
      .catch(() => {})
      .finally(() => {
        leavingDone = true;
        publish();
      });

    return () => unsubStudents();
  }, []);

  useEffect(() => subscribeAcademicYearSettings(setYearSettings), []);

  // Opened with ?student=<id> (e.g. "Collect" on the Ready to Leave list): show that student.
  const studentParam = searchParams.get("student");
  const openedStudentParam = useRef<string | null>(null);
  useEffect(() => {
    if (!studentsLoaded || !studentParam || openedStudentParam.current === studentParam) return;
    openedStudentParam.current = studentParam;
    const target = allStudents.find((s) => s.id === studentParam);
    if (target) void pickStudent(target);
    else toast.error("That student was not found.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentsLoaded, studentParam, allStudents]);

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

  // Paid-so-far comes from the live bill list, so it updates by itself after
  // a payment, an edit or a delete (same rule as the mobile app's Fees tab).
  // Only bills of the student's current academic year count: what was left
  // unpaid in earlier years is already in the old balance.
  const { academic: academicPreviouslyPaid, bus: busPreviouslyPaid } = useMemo(() => {
    if (!foundStudent) return { academic: 0, bus: 0 };
    return sumPaid(billsOfCurrentYear(foundStudent, bills));
  }, [bills, foundStudent]);

  // Any change to the payment form starts a new attempt.
  useEffect(() => {
    paymentAttemptKeyRef.current = null;
  }, [foundStudent, currentAcademicPaid, currentBusPaid, customBillNumber, customBillDate, paymentMode, paymentNotes]);

  // ─── Automatic bill number ───────────────────────────────────────────────
  // Every bill number already used (worked out from the bill list this page
  // already loads, so it costs no extra reads).
  const usedNumberKeys = useMemo(() => usedBillNumberKeys(bills), [bills]);
  // The next automatic number, pre-filled in the form. Staff may overwrite it
  // (e.g. with an old paper bill's number). If they leave it, the number is
  // fixed when the bill is saved, so two people paying at once can't clash.
  const [suggestedBillNumber, setSuggestedBillNumber] = useState("");
  const [suggestionRefresh, setSuggestionRefresh] = useState(0);
  const suggestionRef = useRef("");
  const suggestionSeq = useRef(0);

  useEffect(() => {
    if (!foundStudent || isFetchingData) return;
    // Don't touch the form while a payment is saving, or after a Pay attempt
    // that may still have gone through (pressing Pay again must reuse it).
    if (submittingRef.current || paymentAttemptKeyRef.current) return;
    const seq = ++suggestionSeq.current;
    getSuggestedBillNumber(usedNumberKeys)
      .then((n) => {
        if (seq !== suggestionSeq.current || submittingRef.current || paymentAttemptKeyRef.current) return;
        const next = String(n);
        const previous = suggestionRef.current;
        suggestionRef.current = next;
        setSuggestedBillNumber(next);
        // Replace the number only if staff haven't typed their own.
        setCustomBillNumber((current) => (current.trim() === "" || current === previous ? next : current));
      })
      .catch((err) => console.error("[getSuggestedBillNumber] failed", err));
  }, [foundStudent, isFetchingData, usedNumberKeys, suggestionRefresh]);

  const typedBillKey = billNumberKey(customBillNumber);
  const isAutoBillNumber = !!suggestedBillNumber && typedBillKey === billNumberKey(suggestedBillNumber);
  const typedBillNumberTaken = !isAutoBillNumber && !!typedBillKey && usedNumberKeys.has(typedBillKey);

  // Configuration (academic fee per class, bus fee per stop) lives in FeeConfiguration.

  // =========================================================================
  // LOGIC: COLLECTION (TAB 1)
  // =========================================================================

  const selectStudentForFee = async (student: any) => {
    setMatchingStudents([]);
    setFoundStudent(student);
    try {
      const { academicFee: baseAcademicFee, busFee: baseBusFee } = studentFeeSplit(student);

      const feeStruct = await getFeeStructureByGrade(student.classApplyingFor);
      if (!feeStruct) {
        toast.warning(`Note: No global fee structure defined for class ${student.classApplyingFor}.`);
      }

      setAcademicTotalDue(baseAcademicFee);
      setBusTotalDue(baseBusFee);
    } catch (err) {
      toast.error("Error loading student details");
    }
  };

  // After Edit Student Fee saves, show the new fee everywhere on this page.
  const handleStudentFeeSaved = (studentId: string, update: Record<string, unknown>) => {
    setAllStudents((prev) => prev.map((s) => (s.id === studentId ? { ...s, ...update } : s)));
    if (foundStudent?.id === studentId) {
      const updated = { ...foundStudent, ...update };
      setFoundStudent(updated);
      const { academicFee, busFee } = studentFeeSplit(updated);
      setAcademicTotalDue(academicFee);
      setBusTotalDue(busFee);
    }
  };

  // Clear the payment form before showing a different student.
  const resetPaymentForm = () => {
    setCurrentAcademicPaid("");
    setCurrentBusPaid("");
    setPaymentNotes("");
    setCustomBillNumber("");
    setCustomBillDate(new Date().toISOString().split("T")[0]);
  };

  // List matching students while typing (from the already-loaded student list, no reads).
  const handleSearchInput = (value: string) => {
    setSearchRegNo(value);
    setMatchingStudents(studentsLoaded ? matchStudents(allStudents, value) : []);
  };

  const pickStudent = async (student: FeeStudent) => {
    if (foundStudent?.id !== student.id) resetPaymentForm();
    setSearchRegNo("");
    await selectStudentForFee(student);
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
        setSearchRegNo("");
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
    // Ignore repeat clicks while a save is in progress.
    if (submittingRef.current) return;

    const acPaid = Number(currentAcademicPaid) || 0;
    const bsPaid = Number(currentBusPaid) || 0;

    const initialCheck = validateFeePayment({
      academicPaid: acPaid,
      busPaid: bsPaid,
      academicBalance: academicCurrentBalance,
      busBalance: busCurrentBalance,
    });
    if (!initialCheck.ok) {
      toast.error(initialCheck.error);
      return;
    }

    const billNumberInput = customBillNumber.trim();
    if (!billNumberInput) {
      toast.error("Bill Number is required.");
      return;
    }
    if (typedBillNumberTaken) {
      toast.error("This bill number has already been entered.");
      return;
    }
    // Left as the pre-filled number → the next free automatic number is
    // assigned while saving. Typed by staff → saved exactly as typed.
    const useAutoNumber = isAutoBillNumber;

    submittingRef.current = true;
    setSubmittingPayment(true);
    if (!paymentAttemptKeyRef.current) paymentAttemptKeyRef.current = newPaymentAttemptKey();
    const attemptKey = paymentAttemptKeyRef.current;

    try {
      const regNo = foundStudent.registrationNumber || foundStudent.admissionNumber || "UNKNOWN";

      // Re-read the student: if the fee or the academic year changed since the
      // student was opened (e.g. promoted on another computer), show it first.
      const fresh = await getStudentRecord(foundStudent.id, !!foundStudent.leaving);
      if (!fresh) {
        toast.error("This student was moved or removed. Search for the student again.");
        return;
      }
      const freshSplit = studentFeeSplit(fresh);
      if (feeYearKey(fresh) !== feeYearKey(foundStudent) || freshSplit.academicFee !== academicTotalDue || freshSplit.busFee !== busTotalDue) {
        setFoundStudent({ ...foundStudent, ...(fresh as Partial<FeeStudent>) });
        setAcademicTotalDue(freshSplit.academicFee);
        setBusTotalDue(freshSplit.busFee);
        toast.warning("This student's fee was just changed. Check the balance and press Pay again.");
        return;
      }

      // Use the latest bills from the server for the dues on this receipt
      // (bills may be saved under the registration or the admission number).
      const regKeys = studentRegKeys(fresh);
      const previousBills = (await Promise.all((regKeys.length ? regKeys : [regNo]).map((k) => getFeeBillsByRegNo(k)))).flat();
      if (previousBills.some((b) => b.id === attemptKey)) {
        // This exact attempt already went through (e.g. a retry after a timeout).
        toast.success("Payment was already saved.");
      } else {
        if (!useAutoNumber && (await checkBillNumberExists(billNumberInput))) {
          toast.error("This bill number has already been entered.");
          return;
        }

        const paidBefore = sumPaid(billsOfCurrentYear(fresh, previousBills).filter((b) => b.id !== attemptKey));
        const academicBalanceBeforeThis = Math.max(0, academicTotalDue - paidBefore.academic);
        const busBalanceBeforeThis = Math.max(0, busTotalDue - paidBefore.bus);

        const freshCheck = validateFeePayment({
          academicPaid: acPaid,
          busPaid: bsPaid,
          academicBalance: academicBalanceBeforeThis,
          busBalance: busBalanceBeforeThis,
        });
        if (!freshCheck.ok) {
          toast.error(freshCheck.error);
          return;
        }

        const totalDueBeforeThis = academicBalanceBeforeThis + busBalanceBeforeThis;
        const totalPaidThisTime = acPaid + bsPaid;
        const balanceAfterThis = Math.max(0, totalDueBeforeThis - totalPaidThisTime);

        const billData: Omit<FeeBill, "id" | "createdAt" | "updatedAt"> = {
          billDate: customBillDate || new Date().toISOString().split("T")[0],
          billNumber: billNumberInput,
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
          notes: paymentNotes,
          receivedBy: officeUserName(),
        };

        const result = await saveFeeBill(billData, attemptKey, {
          autoNumber: useAutoNumber,
          usedBillNumberKeys: usedNumberKeys,
          // The bill gets the student's academic year; refused if the student was promoted meanwhile.
          student: { collection: foundStudent.leaving ? "leavingStudents" : "students", id: foundStudent.id, expectedYearKey: feeYearKey(fresh) },
        });
        if (result.alreadySaved) {
          toast.success("Payment was already saved.");
        } else if (billNumberKey(result.billNumber) !== billNumberKey(billNumberInput)) {
          toast.success(`Payment processed successfully! Saved as bill no. ${result.billNumber} (${billNumberInput} was just used by another bill).`);
        } else {
          toast.success(`Payment processed successfully! Bill no. ${result.billNumber}.`);
        }
      }

      // Reset form (this also starts a fresh payment attempt)
      setCurrentAcademicPaid("");
      setCurrentBusPaid("");
      setPaymentNotes("");
      setCustomBillNumber("");
      paymentAttemptKeyRef.current = null;
      setSuggestionRefresh((n) => n + 1); // pre-fill the next automatic number

      // Print the receipt for the bill that was just saved
      const savedBills = await getFeeBillsByRegNo(regNo);
      const savedBill = savedBills.find((b) => b.id === attemptKey);
      if (savedBill) handlePrintReceipt(savedBill);
    } catch (err) {
      if (err instanceof DuplicateBillNumberError) {
        toast.error("This bill number has already been entered.");
      } else {
        toast.error(describeFeeError(err, "Failed to process payment. Please check your connection and press Pay again; it will not be saved twice."));
      }
    } finally {
      submittingRef.current = false;
      setSubmittingPayment(false);
    }
  };

  const academicCurrentBalance = Math.max(0, academicTotalDue - academicPreviouslyPaid);
  const busCurrentBalance = Math.max(0, busTotalDue - busPreviouslyPaid);
  const acTypedAmount = currentAcademicPaid === "" ? 0 : Number(currentAcademicPaid);
  const bsTypedAmount = currentBusPaid === "" ? 0 : Number(currentBusPaid);
  const paymentCheck = validateFeePayment({
    academicPaid: acTypedAmount,
    busPaid: bsTypedAmount,
    academicBalance: academicCurrentBalance,
    busBalance: busCurrentBalance,
    allowZeroTotal: true,
  });
  const paymentHasAmount = Number.isFinite(acTypedAmount) && Number.isFinite(bsTypedAmount) && acTypedAmount + bsTypedAmount > 0;
  const academicPaymentError = !paymentCheck.ok ? paymentCheck.academicError : undefined;
  const busPaymentError = !paymentCheck.ok ? paymentCheck.busError : undefined;

  // Max limits when editing an existing current-year bill in FeeBillChangeDialog.
  const changeBillCaps = useMemo(() => {
    if (!changeBill || changeAction !== "edit") return undefined;
    const billStudent = allStudents.find(
      (s) => s.registrationNumber === changeBill.regNo || s.admissionNumber === changeBill.regNo || s.id === changeBill.regNo,
    );
    if (!billStudent || feeYearKey(billStudent) !== feeYearKey(changeBill)) return undefined;
    const split = studentFeeSplit(billStudent);
    const otherPaid = sumPaid(billsOfCurrentYear(billStudent, bills).filter((b) => b.id !== changeBill.id));
    return {
      academicMax: Math.max(0, split.academicFee - otherPaid.academic),
      busMax: Math.max(0, split.busFee - otherPaid.bus),
    };
  }, [changeBill, changeAction, allStudents, bills]);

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
    // Searching by bill number looks through every bill, whatever the date filter.
    if (billNumberSearch.trim()) {
      return bills.filter((bill) => billNumberMatches(bill.billNumber, billNumberSearch));
    }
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
  }, [bills, billFilterMode, billFromDate, billToDate, billNumberSearch]);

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

  // The receipt is made on the server (its code and QR can't be made here).
  const handlePrintReceipt = async (bill: FeeBill) => {
    if (!bill.id || printingRef.current) return;
    printingRef.current = true;
    const preparing = toast.loading("Preparing the receipt...");
    try {
      await printFeeReceipt(bill.id, receiptLayout);
      toast.dismiss(preparing);
    } catch (err) {
      console.error("[handlePrintReceipt]", err);
      toast.error(`Receipt not printed. ${describeReceiptError(err)} The payment is saved; use the print button in the list to print it.`, { id: preparing });
    } finally {
      printingRef.current = false;
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Fee Management</p>
          <h1 className="text-2xl font-bold tracking-tight">{FEE_TAB_INFO[activeTab].title}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{FEE_TAB_INFO[activeTab].description}</p>
        </div>

        {(activeTab === "collect" || activeTab === "history") && (
          <div className="flex flex-col items-start sm:items-end gap-1">
            <div className="inline-flex items-center rounded-lg border bg-muted/40 p-1 gap-1" role="group" aria-label="Receipt print paper layout">
              <span className="px-2 text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                <Printer className="h-3.5 w-3.5" /> Bill Print:
              </span>
              <Button
                type="button"
                size="sm"
                variant={receiptLayout === "a4" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                aria-pressed={receiptLayout === "a4"}
                onClick={() => updateReceiptLayout("a4")}
              >
                A4 / Half A4
              </Button>
              <Button
                type="button"
                size="sm"
                variant={receiptLayout === "strip" ? "default" : "ghost"}
                className="h-7 px-2.5 text-xs"
                aria-pressed={receiptLayout === "strip"}
                onClick={() => updateReceiptLayout("strip")}
              >
                1/3 Cut (Center)
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {receiptLayout === "strip"
                ? "Rotated 90° & centered for cut 1/3 A4 strip (short edge at top)"
                : "Horizontal top layout for full A4 or half A4 sheet"}
            </p>
          </div>
        )}
      </div>

      {/* Sections are chosen from the sidebar (Fee Management → …), which links to /fees?tab=<value>. */}
      <Tabs value={activeTab} className="space-y-6">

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
              <div className="max-w-lg space-y-1.5">
                <Input 
                  placeholder={studentsLoaded ? "Type a Name, Reg No or Admission No..." : "Loading students..."}
                  value={searchRegNo}
                  onChange={(e) => handleSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    // One match in the list: open it. Otherwise search the database (exact reg/admission no).
                    if (matchingStudents.length === 1) pickStudent(matchingStudents[0]);
                    else handleSearchStudent();
                  }}
                  aria-label="Search student"
                  autoComplete="off"
                />
                {searchingStudent ? (
                  <p className="text-xs text-muted-foreground">Searching...</p>
                ) : studentsLoaded && searchRegNo.trim() && matchingStudents.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No student found. Press Enter to search by the exact Reg No or Admission No.</p>
                ) : null}
              </div>
            </CardContent>
          </Card>

          
          {matchingStudents.length > 0 && (
            <Card className="border-0 shadow-sm border-t-4 border-t-orange-500 mb-4">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">
                  {matchingStudents.length === 1 ? "1 student found" : `${matchingStudents.length} students found`}
                </CardTitle>
                <CardDescription>Select the student from the list below:</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-2">
                  {matchingStudents.map(s => (
                    <Button 
                      key={s.id} 
                      variant="outline" 
                      className="justify-start h-auto py-3 px-4 flex flex-col items-start gap-1"
                      onClick={() => pickStudent(s)}
                    >
                      <div className="font-semibold text-slate-800">
                        {s.studentFullName}
                        {s.leaving && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">Ready to leave</span>}
                      </div>
                      <div className="text-xs text-slate-500 flex flex-wrap gap-x-2 gap-y-0.5">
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
                    Father: {foundStudent.fatherName || "—"}
                    <br/>
                    Class: {foundStudent.classApplyingFor} {foundStudent.section ? ` - ${foundStudent.section}` : ""}
                    <br/>
                    Academic year: {yearLabelOf(feeYearKey(foundStudent), yearSettings)}
                    {foundStudent.leaving && (
                      <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">Ready to leave</span>
                    )}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="bg-slate-50 p-4 rounded-lg space-y-3">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-600 font-medium">Total Academic Fee:</span>
                      <span className="font-semibold text-slate-900">₹{academicTotalDue.toLocaleString('en-IN')}</span>
                    </div>
                    {toAmount(foundStudent.oldBalance) > 0 && (
                      <p className="text-xs text-slate-500 -mt-2">
                        Includes old balance ₹{toAmount(foundStudent.oldBalance).toLocaleString('en-IN')}
                        {foundStudent.oldBalanceNote ? ` (${foundStudent.oldBalanceNote})` : ""}
                      </p>
                    )}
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
                  
                  <div className="p-4 bg-emerald-50 rounded-lg flex justify-between items-center">
                    <span className="font-bold text-emerald-800">Total Paid:</span>
                    <span className="text-xl font-bold text-emerald-700">₹{(academicPreviouslyPaid + busPreviouslyPaid).toLocaleString('en-IN')}</span>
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
                    <Label htmlFor="fee-collect-academic">Academic Fee Payment (₹)</Label>
                    <Input
                      id="fee-collect-academic"
                      type="number" min={0} max={academicCurrentBalance}
                      placeholder={`Max ₹${academicCurrentBalance}`}
                      value={currentAcademicPaid}
                      aria-invalid={!!academicPaymentError || undefined}
                      className={academicPaymentError ? "border-destructive focus-visible:ring-destructive" : undefined}
                      onChange={(e) => setCurrentAcademicPaid(e.target.value !== "" ? Number(e.target.value) : "")}
                    />
                    {academicPaymentError && (
                      <p className="text-xs font-medium text-destructive">{academicPaymentError}</p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="fee-collect-bus">Bus Fee Payment (₹)</Label>
                    <Input
                      id="fee-collect-bus"
                      type="number" min={0} max={busCurrentBalance}
                      placeholder={`Max ₹${busCurrentBalance}`}
                      value={currentBusPaid}
                      aria-invalid={!!busPaymentError || undefined}
                      className={busPaymentError ? "border-destructive focus-visible:ring-destructive" : undefined}
                      onChange={(e) => setCurrentBusPaid(e.target.value !== "" ? Number(e.target.value) : "")}
                      disabled={busTotalDue === 0}
                    />
                    {busPaymentError && (
                      <p className="text-xs font-medium text-destructive">{busPaymentError}</p>
                    )}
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
                      <Label htmlFor="fee-bill-number">Bill Number *</Label>
                      <Input
                        id="fee-bill-number"
                        placeholder={suggestedBillNumber ? `Next: ${suggestedBillNumber}` : "Enter Bill Number"}
                        value={customBillNumber}
                        onChange={(e) => setCustomBillNumber(e.target.value)}
                        aria-invalid={typedBillNumberTaken || undefined}
                        aria-describedby="fee-bill-number-hint"
                        className={typedBillNumberTaken ? "border-destructive focus-visible:ring-destructive" : undefined}
                      />
                      <p id="fee-bill-number-hint" className={`text-xs ${typedBillNumberTaken ? "text-destructive" : "text-muted-foreground"}`}>
                        {typedBillNumberTaken
                          ? "Already used by another bill. Enter a different number."
                          : isAutoBillNumber
                            ? "Automatic number. You can change it, e.g. to enter an old bill."
                            : customBillNumber.trim() && suggestedBillNumber
                              ? (
                                <>
                                  Typed number; automatic numbers still continue from {suggestedBillNumber}.{" "}
                                  <button type="button" className="underline" onClick={() => setCustomBillNumber(suggestedBillNumber)}>Use {suggestedBillNumber}</button>
                                </>
                              )
                              : null}
                      </p>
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
                    <Button className="w-full h-12 bg-emerald-600 hover:bg-emerald-700" onClick={handleProcessPayment} disabled={submittingPayment || typedBillNumberTaken || !paymentCheck.ok || !paymentHasAmount} aria-busy={submittingPayment}>
                      {submittingPayment ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-2" />}
                      {submittingPayment ? "Saving payment..." : `Pay ₹${((Number(currentAcademicPaid)||0) + (Number(currentBusPaid)||0)).toLocaleString('en-IN')}`}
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
                          <th className="text-center px-4 py-3 font-medium w-32">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(() => {
                          const newestFirst = (a: FeeBill, b: FeeBill) => {
                               const aDate = a.billDate || "";
                               const bDate = b.billDate || "";
                               if (aDate !== bDate) return bDate.localeCompare(aDate);
                               const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
                               const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
                               return tb - ta;
                            };
                          // This academic year's bills, then earlier years' bills (their
                          // balance is the one stored on the bill; what stayed unpaid
                          // is now part of the old balance).
                          const studentBills = billsOfCurrentYear(foundStudent, bills).sort(newestFirst);
                          const earlierBills = billsOfEarlierYears(foundStudent, bills).sort((a, b) =>
                            feeYearKey(b).localeCompare(feeYearKey(a)) || newestFirst(a, b));

                          if (studentBills.length === 0 && earlierBills.length === 0) {
                            return <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">No previous payments found.</td></tr>;
                          }

                          // Compute dynamic running balance backward from the CURRENT live outstanding balance
                          let runningBalance = (academicTotalDue + busTotalDue) - (academicPreviouslyPaid + busPreviouslyPaid);
                          runningBalance = Math.max(0, runningBalance);

                          const rows = [
                            ...studentBills.map((bill) => {
                              const displayBalance = runningBalance;
                              // Add this payment back for the next older bill in the iteration
                              runningBalance += Math.max(0, Number(bill.totalPaid || 0));
                              return { bill, displayBalance, year: "" };
                            }),
                            ...earlierBills.map((bill) => ({
                              bill,
                              displayBalance: Math.max(0, Number(bill.balanceAmount || 0)),
                              year: yearLabelOf(feeYearKey(bill), yearSettings),
                            })),
                          ];

                          return rows.map(({ bill, displayBalance, year }, index) => {
                            const { date } = formatBillDateTime(bill);
                            const billNumber = bill.billNumber ? `BL-${String(bill.billNumber).padStart(4, "0")}` : "N/A";
                            const modeLabel = bill.paymentMode ? bill.paymentMode.charAt(0).toUpperCase() + bill.paymentMode.slice(1).replace("-", " ") : "N/A";
                            const paidThisTime = Math.max(0, Number(bill.totalPaid || 0));
                            const firstOfYear = !!year && (index === 0 || rows[index - 1].year !== year);

                            return (
                              <Fragment key={bill.id}>
                              {firstOfYear && (
                                <tr className="bg-muted/40 border-b">
                                  <td colSpan={6} className="px-4 py-2 text-xs font-semibold text-muted-foreground">
                                    Academic year {year} (closed; any unpaid amount was carried to the old balance)
                                  </td>
                                </tr>
                              )}
                              <tr className="border-b last:border-0 hover:bg-muted/20">
                                <td className="px-4 py-3 font-semibold text-slate-900">{billNumber}</td>
                                <td className="px-4 py-3">{date}</td>
                                <td className="px-4 py-3"><span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{modeLabel}</span></td>
                                <td className="px-4 py-3 text-right font-medium text-emerald-700">₹{paidThisTime.toLocaleString("en-IN")}</td>
                                <td className="px-4 py-3 text-right font-medium text-amber-700">₹{displayBalance.toLocaleString("en-IN")}</td>
                                <td className="px-4 py-3 text-center">
                                  <div className="inline-flex items-center gap-1">
                                    <button type="button" onClick={() => handlePrintReceipt(bill)} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-600 transition-colors hover:bg-blue-100 hover:text-blue-800" title="Print Receipt">
                                      <Printer className="h-4 w-4" />
                                    </button>
                                    <button type="button" onClick={() => openBillChange(bill, "edit")} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900" title="Edit Bill (OTP)">
                                      <Pencil className="h-4 w-4" />
                                    </button>
                                    <button type="button" onClick={() => openBillChange(bill, "delete")} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-red-600 transition-colors hover:bg-red-50 hover:text-red-800" title="Delete Bill (OTP)">
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              </Fragment>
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
        {/* TAB: EDIT STUDENT FEE (fee parts + old balance) */}
        {/* ========================================================= */}
        <TabsContent value="edit-fee" className="space-y-4 outline-none">
          <StudentFeeEditor students={activeStudents} bills={bills} loading={!studentsLoaded} onSaved={handleStudentFeeSaved} />
        </TabsContent>

        {/* ========================================================= */}
        {/* TAB: PENDING FEES REPORT */}
        {/* ========================================================= */}
        <TabsContent value="pending" className="space-y-4 outline-none">
          <PendingFeeReportCard students={activeStudents} bills={bills} loading={isFetchingData || !studentsLoaded} />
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

              <div className="space-y-1">
                <Label htmlFor="bill-number-search" className="text-xs flex items-center gap-1.5"><Search className="h-3.5 w-3.5" /> Search by bill number</Label>
                <div className="flex gap-2 max-w-md">
                  <Input
                    id="bill-number-search"
                    placeholder="e.g. 10015 or BL-10015"
                    value={billNumberSearch}
                    onChange={(e) => setBillNumberSearch(e.target.value)}
                    className="h-9"
                  />
                  {billNumberSearch && (
                    <Button variant="outline" size="sm" className="h-9" onClick={() => setBillNumberSearch("")}>Clear</Button>
                  )}
                </div>
                {billNumberSearch.trim() && (
                  <p className="text-xs text-muted-foreground">Showing bills from all dates whose number contains "{billNumberSearch.trim()}".</p>
                )}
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
                        <th className="text-center px-4 py-2.5 font-medium w-32">Actions</th>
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
                        <tr><td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">{billNumberSearch.trim() ? `No bill found with number "${billNumberSearch.trim()}".` : "No bills found for the selected interval."}</td></tr>
                      ) : (
                        (() => {
                          return filteredBills.map((bill) => {
                            const { date } = formatBillDateTime(bill);
                            const billNumber = bill.billNumber ? `BL-${String(bill.billNumber).padStart(4, "0")}` : "N/A";
                            const modeLabel = bill.paymentMode ? bill.paymentMode.charAt(0).toUpperCase() + bill.paymentMode.slice(1).replace("-", " ") : "N/A";
                            const paidThisTime = Math.max(0, Number(bill.totalPaid || 0));
                            
                            let displayBalance = Math.max(0, Number(bill.balanceAmount || 0)); // fallback
                            
                            const student = allStudents.find(s => s.registrationNumber === bill.regNo || s.admissionNumber === bill.regNo);
                            // Live balance only for bills of the student's current academic
                            // year; an earlier year's bill shows the balance stored on it.
                            if (student && feeYearKey(student) === feeYearKey(bill)) {
                               const split = studentFeeSplit(student); // includes old balance
                               const currentTotalDue = split.academicFee + split.busFee;

                               const allTheirBills = billsOfCurrentYear(student, bills).sort((a, b) => {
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
                                  <div className="inline-flex items-center gap-1">
                                    <button type="button" onClick={() => handlePrintReceipt(bill)} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-blue-600 transition-colors hover:bg-blue-100 hover:text-blue-800" title="Print Receipt">
                                      <Printer className="h-4 w-4" />
                                    </button>
                                    <button type="button" onClick={() => openBillChange(bill, "edit")} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900" title="Edit Bill (OTP)">
                                      <Pencil className="h-4 w-4" />
                                    </button>
                                    <button type="button" onClick={() => openBillChange(bill, "delete")} className="inline-flex h-8 w-8 items-center justify-center rounded-md text-red-600 transition-colors hover:bg-red-50 hover:text-red-800" title="Delete Bill (OTP)">
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  </div>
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
          <FeeConfiguration structures={structures} loading={isFetchingData} />
        </TabsContent>
      </Tabs>

      <FeeBillChangeDialog
        bill={changeBill}
        action={changeAction}
        academicMax={changeBillCaps?.academicMax}
        busMax={changeBillCaps?.busMax}
        onClose={() => { setChangeBill(null); setChangeAction(null); }}
      />
    </div>
  );
};

export default FeeStructurePage;
