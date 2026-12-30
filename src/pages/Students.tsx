import { useState, useMemo, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  Search, Filter, UserPlus, ChevronUp, ChevronDown, ChevronsUpDown,
  ChevronLeft, ChevronRight, BookOpen, Users, Pencil, UserMinus, IdCard, Download
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { subscribeStudents, updateStudent, deleteStudent, checkAadhaarExists } from "@/lib/firestoreService";
import { authService } from "@/lib/authService";
import {
  prepareFeeUpdate, readFeeDetails, saveStudentFeeDetails, type StudentFeeDetails, type StoredStudentFee,
} from "@/lib/studentFeeEdit";
import { toAmount } from "@/lib/feeBillLogic";
import { toast } from "sonner";
import { CLASS_OPTIONS, INITIAL_FORM_DATA, type StudentFormData } from "@/lib/admissionTypes";
import { subscribeStops, subscribeBuses, subscribeBusStopAssignments, type BusStop, type Bus, type BusStopAssignment } from "@/lib/transportService";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Step1StudentInfo } from "@/components/admission/Step1StudentInfo";
import { Step2AdmissionDetails } from "@/components/admission/Step2AdmissionDetails";
import { Step3PreviousSchool } from "@/components/admission/Step3PreviousSchool";
import { Step4ParentDetails } from "@/components/admission/Step4ParentDetails";
import { Step5Address } from "@/components/admission/Step5Address";
import { Step6Photos } from "@/components/admission/Step6Photos";
import { Step7Transport } from "@/components/admission/Step7Transport";
import { Step8Fees } from "@/components/admission/Step8Fees";
import { Step9RTE } from "@/components/admission/Step9RTE";
import { Step10Certificate } from "@/components/admission/Step10Certificate";
import { Skeleton } from "@/components/ui/skeleton";
import { PrintIdCardModal } from "@/components/id-cards/PrintIdCardModal";
import { createAdmissionApplicationPdf, downloadAdmissionApplicationPdf } from "@/lib/admissionFormPdf";

type FirestoreStudent = StudentFormData & { id: string; status: string };

function toRow(s: FirestoreStudent) {
  return {
    id: s.id,
    reg: s.registrationNumber ?? s.admissionNumber ?? "",
    name: s.studentFullName ?? "",
    gender: s.gender ?? "",
    dob: s.dateOfBirth ?? "",
    class: s.classApplyingFor ?? "",
    section: s.section ?? "",
    father: s.fatherName ?? "",
    fatherMobile: s.fatherMobile ?? "",
    stopId: s.stopId ?? "",
    busNumber: s.vanNumber ?? "",
    rteApplied: s.rteApplied ?? "",
    record: s,
  };
}

type SortKey = "name" | "class" | "stopId" | "rteApplied";
type SortDir = "asc" | "desc" | null;

function initials(name: string) {
  if (!name) return "?";
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

const AVATAR_COLORS = [
  "bg-pink-400", "bg-violet-400", "bg-blue-400", "bg-emerald-400",
  "bg-amber-400", "bg-rose-400", "bg-indigo-400", "bg-teal-400",
];

const PAGE_SIZE = 10;
const EDITABLE_KEYS = Object.keys(INITIAL_FORM_DATA) as (keyof StudentFormData)[];
const BLOOD_GROUP_OPTIONS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"];
const RELIGION_OPTIONS = ["Hindu", "Muslim", "Christian", "Sikh", "Buddhist", "Jain", "Other"];
const COMMUNITY_OPTIONS = ["OC", "BC", "MBC", "SC", "ST"];
const LANGUAGE_OPTIONS = ["Tamil", "English", "Telugu", "Kannada", "Malayalam", "Hindi", "Urdu", "Other"];

function buildEditDraft(student: FirestoreStudent): StudentFormData {
  const draft = { ...INITIAL_FORM_DATA };
  EDITABLE_KEYS.forEach((key) => {
    const value = student[key];
    (draft as Record<string, unknown>)[String(key)] = value ?? INITIAL_FORM_DATA[key];
  });
  // Normalize all fee fields identically to Edit Student Fee (readFeeDetails).
  const fee = readFeeDetails(student as StoredStudentFee);
  return {
    ...draft,
    academicFee: fee.academicFee,
    vanFee: fee.vanFee,
    additionalFees: fee.additionalFees,
    scholarshipAmount: fee.scholarshipAmount,
    rteAmount: fee.rteAmount,
    oldBalance: fee.oldBalance,
    oldBalanceNote: fee.oldBalanceNote,
    totalFee: toAmount(student.totalFee),
    finalFee: toAmount(student.finalFee),
  };
}

const FEE_MANAGED_KEYS = [
  "academicFee",
  "vanFee",
  "additionalFees",
  "scholarshipAmount",
  "rteAmount",
  "totalFee",
  "finalFee",
  "oldBalance",
  "oldBalanceNote",
] as const;

function currentFeeActor(): string {
  const u = authService.getUser();
  return u ? `${u.displayName} (${u.email})` : "Unknown staff";
}

const Students = () => {
  const navigate = useNavigate();
  const [students, setStudents] = useState<ReturnType<typeof toRow>[]>([]);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [buses, setBuses] = useState<Bus[]>([]);
  const [assignments, setAssignments] = useState<BusStopAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterClass, setFilterClass] = useState("all");
  const [filterStopId, setFilterStopId] = useState("all");
  const [filterBusNumber, setFilterBusNumber] = useState("all");
  const [sortKey, setSortKey] = useState<SortKey | null>("class");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [page, setPage] = useState(1);
  const [editingStudent, setEditingStudent] = useState<FirestoreStudent | null>(null);
  const [editDraft, setEditDraft] = useState<StudentFormData | null>(null);
  const [editingFeeBefore, setEditingFeeBefore] = useState<StudentFeeDetails | null>(null);
  const editDirtyRef = useRef(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [printingStudent, setPrintingStudent] = useState<FirestoreStudent | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [selectedExportColumns, setSelectedExportColumns] = useState<string[]>([
    "regNo", "admNo", "name", "gender", "dob", "class", "section", "father", "fatherMobile", "mother", "motherMobile", "bloodGroup", "stop", "busNumber", "rte", "address", "studentPhoto"
  ]);

  useEffect(() => {
    const unsubscribe = subscribeStudents((data) => {
      setStudents(data.map(toRow));
      setLoading(false);
    }, () => {
      setLoading(false);
      toast.error("Unable to load students", {
        description: "Missing Firestore permission for students list.",
      });
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const unsubStops = subscribeStops(setStops);
    const unsubBuses = subscribeBuses(setBuses);
    const unsubAssignments = subscribeBusStopAssignments(setAssignments);
    return () => {
      unsubStops();
      unsubBuses();
      unsubAssignments();
    };
  }, []);

  const getStopName = (stopId: string) => {
    if (!stopId) return "—";
    return stops.find(s => s.id === stopId)?.name || stopId;
  };

  const getBusNumber = (stopId: string, fallbackVanNumber?: string) => {
    if (fallbackVanNumber) return fallbackVanNumber;

    const stop = stops.find(s => s.id === stopId);
    if (!stop) return "—";
    
    // First, check bus_stop_assignments
    const assignment = assignments.find(a => a.stopId === stopId);
    if (assignment) {
      const bus = buses.find(b => b.id === assignment.busId);
      if (bus) return bus.busNumber;
    }

    // Fallback to legacy stop.busId
    return buses.find(b => b.id === stop.busId)?.busNumber || stop.busNumber || "—";
  };

  const handleSort = (key: SortKey) => {
    if (sortKey !== key) { setSortKey(key); setSortDir("asc"); }
    else if (sortDir === "asc") setSortDir("desc");
    else { setSortKey(null); setSortDir(null); }
  };

  const filtered = useMemo(() => {
    let list = [...students];
    if (filterClass !== "all") {
      list = list.filter(s => s.class === filterClass);
    }
    if (filterStopId !== "all") {
      list = list.filter(s => s.stopId === filterStopId);
    }
    if (filterBusNumber !== "all") {
      list = list.filter(s => getBusNumber(s.stopId, s.busNumber) === filterBusNumber);
    }
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(s =>
        (s.name || "").toLowerCase().includes(q) ||
        (s.reg || "").toLowerCase().includes(q) ||
        (s.father || "").toLowerCase().includes(q) ||
        (s.class || "").toLowerCase().includes(q) ||
        getStopName(s.stopId).toLowerCase().includes(q) ||
        getBusNumber(s.stopId, s.busNumber).toLowerCase().includes(q)
      );
    }
    if (sortKey && sortDir) {
      list.sort((a, b) => {
        const av = String(a[sortKey] ?? "");
        const bv = String(b[sortKey] ?? "");
        
        if (sortKey === "class") {
          const ai = CLASS_OPTIONS.indexOf(av);
          const bi = CLASS_OPTIONS.indexOf(bv);
          const aIndex = ai === -1 ? 999 : ai;
          const bIndex = bi === -1 ? 999 : bi;
          const cmp = aIndex - bIndex;
          if (cmp !== 0) return sortDir === "asc" ? cmp : -cmp;
          
          // Fallback if same class
          const areg = String(a.reg ?? "");
          const breg = String(b.reg ?? "");
          return areg.localeCompare(breg);
        }

        const cmp = av.localeCompare(bv);
        if (cmp !== 0) return sortDir === "asc" ? cmp : -cmp;
        
        // Secondary sort by reg no asc
        const areg = String(a.reg ?? "");
        const breg = String(b.reg ?? "");
        return areg.localeCompare(breg);

      });
    }
    return list;
  }, [search, filterClass, filterStopId, filterBusNumber, sortKey, sortDir, students, stops, buses, assignments]);

  const openEditDialog = (student: FirestoreStudent) => {
    editDirtyRef.current = false;
    setEditingStudent(student);
    setEditDraft(buildEditDraft(student));
    setEditingFeeBefore(readFeeDetails(student as StoredStudentFee));

    // Fetch the latest Firestore doc so recent Edit Student Fee updates always reflect immediately.
    void getDoc(doc(db, "students", student.id))
      .then((snap) => {
        if (!snap.exists() || editDirtyRef.current) return;
        const fresh = { id: snap.id, status: student.status, ...(snap.data() as StudentFormData) } as FirestoreStudent;
        setEditingStudent((curr) => (curr?.id === student.id ? fresh : curr));
        setEditDraft((curr) => (curr ? buildEditDraft(fresh) : curr));
        setEditingFeeBefore(readFeeDetails(fresh as StoredStudentFee));
      })
      .catch(() => {});
  };

  const updateDraft = <K extends keyof StudentFormData>(key: K, value: StudentFormData[K]) => {
    editDirtyRef.current = true;
    setEditDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleDraftChange = (updates: Partial<StudentFormData>) => {
    editDirtyRef.current = true;
    setEditDraft((prev) => (prev ? { ...prev, ...updates } : prev));
  };

  const handlePhotoFileChange = (field: "studentPhoto" | "fatherPhoto" | "motherPhoto", file?: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const next = reader.result;
      if (typeof next === "string") {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const MAX_HEIGHT = 800; // typical portrait
          canvas.height = Math.min(MAX_HEIGHT, img.height);
          canvas.width = img.width * (canvas.height / img.height);
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            updateDraft(field, canvas.toDataURL("image/jpeg", 0.7));
          } else {
            updateDraft(field, next);
          }
        };
        img.src = next;
      }
    };
    reader.readAsDataURL(file);
  };

  const saveEditedStudent = async () => {
    if (!editingStudent || !editDraft) return;
    setSavingEdit(true);
    try {
      const feeBefore = editingFeeBefore ?? readFeeDetails(editingStudent as StoredStudentFee);
      const feeAfter = readFeeDetails(editDraft as StoredStudentFee);
      const feePlan = prepareFeeUpdate(feeBefore, feeAfter);
      if ("error" in feePlan && feePlan.error !== "Nothing has changed.") {
        throw new Error(feePlan.error);
      }

      if (editDraft.aadhaarNumber?.length === 12) {
        const targetId = editDraft.registrationNumber || editDraft.admissionNumber || editingStudent.id;
        const existsId = await checkAadhaarExists(editDraft.aadhaarNumber, [editingStudent.id, targetId]);
        if (existsId) {
          throw new Error(`Another student (ID: ${existsId}) is already admitted with Aadhaar Number ${editDraft.aadhaarNumber}`);
        }
      }

      // Fee fields are saved atomically via saveStudentFeeDetails (matching Edit Student Fee
      // formula + audit log), so don't overwrite stored totalFee/finalFee when unchanged.
      const nonFeeUpdates: Partial<StudentFormData> = { ...editDraft };
      for (const k of FEE_MANAGED_KEYS) {
        delete nonFeeUpdates[k];
      }

      await updateStudent(editingStudent.id, nonFeeUpdates);

      if ("update" in feePlan) {
        const targetStudentId =
          editDraft.registrationNumber?.trim() ||
          editDraft.admissionNumber?.trim() ||
          editingStudent.id;
        await saveStudentFeeDetails({
          studentId: targetStudentId,
          after: feeAfter,
          actor: currentFeeActor(),
          reason: "Updated from Edit Student",
        });
      }

      toast.success("Student updated successfully");
      setEditingStudent(null);
      setEditDraft(null);
      setEditingFeeBefore(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to update student";
      toast.error(message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteStudent = async (studentId: string, studentName: string) => {
    const confirmed = window.confirm(
      `Are you sure you want to permanently delete ${studentName}?\n\nThis will:\n- Remove student from database\n- Delete all photos\n- Clean up parent records\n\nThis action cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await deleteStudent(studentId);
      toast.success(`${studentName} has been permanently deleted from the system`);
    } catch (err) {
      console.error("Delete failed:", err);
      toast.error("Failed to delete student", {
        description: err instanceof Error ? err.message : "Unknown error occurred",
      });
    }
  };
  const handleDownloadPdf = async (student: FirestoreStudent) => {
    try {
      toast.info("Generating PDF...");
      const pdfBlob = await createAdmissionApplicationPdf(student);
      const admissionNo = student.admissionNumber || student.registrationNumber || "Form";
      downloadAdmissionApplicationPdf(pdfBlob, admissionNo);
      toast.success("Downloaded successfully.");
    } catch (e) {
      toast.error("Failed to generate application form.");
    }
  };

  const EXPORT_COLUMNS = [
    { id: "regNo", label: "Registration No", get: (s: FirestoreStudent) => s.registrationNumber || "" },
    { id: "admNo", label: "Admission No", get: (s: FirestoreStudent) => s.admissionNumber || "" },
    { id: "name", label: "Student Name", get: (s: FirestoreStudent) => s.studentFullName || "" },
    { id: "gender", label: "Gender", get: (s: FirestoreStudent) => s.gender || "" },
    { id: "dob", label: "Date of Birth", get: (s: FirestoreStudent) => s.dateOfBirth || "" },
    { id: "class", label: "Class", get: (s: FirestoreStudent) => s.classApplyingFor || "" },
    { id: "section", label: "Section", get: (s: FirestoreStudent) => s.section || "" },
    { id: "father", label: "Father Name", get: (s: FirestoreStudent) => s.fatherName || "" },
    { id: "fatherMobile", label: "Father Mobile", get: (s: FirestoreStudent) => s.fatherMobile || "" },
    { id: "mother", label: "Mother Name", get: (s: FirestoreStudent) => s.motherName || "" },
    { id: "motherMobile", label: "Mother Mobile", get: (s: FirestoreStudent) => s.motherMobile || "" },
    { id: "aadhaar", label: "Aadhaar", get: (s: FirestoreStudent) => s.aadhaarNumber || "" },
    { id: "bloodGroup", label: "Blood Group", get: (s: FirestoreStudent) => s.bloodGroup || "" },
    { id: "religion", label: "Religion", get: (s: FirestoreStudent) => s.religion || "" },
    { id: "community", label: "Community", get: (s: FirestoreStudent) => s.community || "" },
    { id: "caste", label: "Caste", get: (s: FirestoreStudent) => s.caste || "" },
    { id: "stop", label: "Boarding Stop", get: (s: FirestoreStudent) => getStopName(s.stopId) },
    { id: "busNumber", label: "Bus Number", get: (s: FirestoreStudent) => getBusNumber(s.stopId, s.vanNumber) },
    { id: "rte", label: "RTE Applied", get: (s: FirestoreStudent) => s.rteApplied || "" },
    { id: "address", label: "Address", get: (s: FirestoreStudent) => [s.addressLine1, s.addressLine2, s.city, s.state, s.pincode].filter(Boolean).join(", ") },
    { id: "studentPhoto", label: "Student Photo URL", get: (s: FirestoreStudent) => s.studentPhoto || "" },
  ];

  const handleExportCSV = () => {
    if (filtered.length === 0) {
      toast.error("No students to export");
      return;
    }
    setExportModalOpen(true);
  };

  const executeExport = () => {
    const cols = EXPORT_COLUMNS.filter(c => selectedExportColumns.includes(c.id));
    const headers = cols.map(c => c.label);
    const csvRows = [headers.join(",")];
    
    filtered.forEach((row) => {
      const s = row.record;
      const values = cols.map(c => `"${String(c.get(s)).replace(/"/g, '""')}"`);
      csvRows.push(values.join(","));
    });

    const csvString = csvRows.join("\n");
    const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `students_export_${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Student list exported successfully");
    setExportModalOpen(false);
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function SortIcon({ col }: { col: SortKey }) {
    if (sortKey !== col) return <ChevronsUpDown className="h-3.5 w-3.5 text-slate-300" />;
    return sortDir === "asc"
      ? <ChevronUp className="h-3.5 w-3.5 text-pink-500" />
      : <ChevronDown className="h-3.5 w-3.5 text-pink-500" />;
  }

  function ColHead({ label, col }: { label: string; col: SortKey }) {
    return (
      <th
        className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider cursor-pointer select-none whitespace-nowrap"
        onClick={() => handleSort(col)}
      >
        <span className="flex items-center gap-1">
          {label} <SortIcon col={col} />
        </span>
      </th>
    );
  }

  const getPaginationRange = (currentPage: number, totalPages: number) => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    if (currentPage <= 4) return [1, 2, 3, 4, 5, "...", totalPages];
    if (currentPage >= totalPages - 3) return [1, "...", totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    return [1, "...", currentPage - 1, currentPage, currentPage + 1, "...", totalPages];
  };

  return (
    <div className="p-8 space-y-5 w-full">

      {/* ── Header ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">Student List</h1>
          <p className="text-sm text-slate-400 mt-0.5">
            {loading ? "Loading…" : `${filtered.length} students found`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-2 text-slate-500 border-slate-200" onClick={handleExportCSV}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          <Button
            size="sm"
            className="gap-2 bg-blue-600 hover:bg-blue-700 text-white"
            onClick={() => navigate("/admission")}
          >
            <UserPlus className="h-4 w-4" /> Add New
          </Button>
        </div>
      </div>

      {/* ── Search and Filter ── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-[200px] sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search by name, reg no…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9 border-slate-200 bg-white text-sm"
          />
        </div>
        <Select value={filterClass} onValueChange={(val) => { setFilterClass(val); setPage(1); }}>
          <SelectTrigger className="w-[140px] bg-white border-slate-200">
            <Filter className="w-4 h-4 mr-2 text-slate-500 shrink-0" />
            <SelectValue placeholder="All Classes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Classes</SelectItem>
            {CLASS_OPTIONS.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterStopId} onValueChange={(val) => { setFilterStopId(val); setPage(1); }}>
          <SelectTrigger className="w-[140px] bg-white border-slate-200">
            <Filter className="w-4 h-4 mr-2 text-slate-500 shrink-0" />
            <SelectValue placeholder="All Stops" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Stops</SelectItem>
            {stops.map((s) => (
              <SelectItem key={s.id} value={s.id!}>{s.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterBusNumber} onValueChange={(val) => { setFilterBusNumber(val); setPage(1); }}>
          <SelectTrigger className="w-[140px] bg-white border-slate-200">
            <Filter className="w-4 h-4 mr-2 text-slate-500 shrink-0" />
            <SelectValue placeholder="All Buses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Buses</SelectItem>
            {buses.map((b) => (
              <SelectItem key={b.id} value={b.busNumber}>{b.busNumber}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* ── Table ── */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-100">
              <tr>
                <ColHead label="Student" col="name" />
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">Parent / Mobile</th>
                <ColHead label="Class" col="class" />
                <ColHead label="Stop + Bus" col="stopId" />
                <ColHead label="RTE Student" col="rteApplied" />
                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-4 py-4">
                      <Skeleton className="h-12 w-full rounded-xl" />
                    </td>
                  </tr>
                ))
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-16 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="h-14 w-14 rounded-full bg-slate-100 flex items-center justify-center">
                        <Users className="h-7 w-7 text-slate-300" />
                      </div>
                      <p className="text-sm font-medium text-slate-500">No students found</p>
                      <p className="text-xs text-slate-400">Try adjusting your search or add a new student.</p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginated.map((s, idx) => (
                  <tr key={`${s.id}-${idx}`} className="hover:bg-slate-50/60 transition-colors cursor-pointer">
                    {/* Student */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className={cn(
                          "h-9 w-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0",
                          AVATAR_COLORS[idx % AVATAR_COLORS.length]
                        )}>
                          {initials(s.name)}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-800 leading-tight">{s.name}</p>
                          <p className="text-xs text-slate-400 leading-tight mt-0.5">{s.reg}</p>
                        </div>
                      </div>
                    </td>
                    {/* Parent */}
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-700 leading-tight">{s.father}</p>
                      <p className="text-xs text-slate-400 leading-tight mt-0.5">{s.fatherMobile}</p>
                    </td>
                    {/* Class */}
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-50 text-violet-700 text-xs font-semibold">
                        <BookOpen className="h-3 w-3" />
                        {s.class} – {s.section}
                      </span>
                    </td>
                    {/* Stop + Bus */}
                    <td className="px-4 py-3 text-slate-600 text-xs font-medium whitespace-nowrap">
                      <div className="font-semibold text-slate-700">{getStopName(s.stopId)}</div>
                      <div className="text-slate-400 mt-0.5">Bus: {getBusNumber(s.stopId, s.busNumber)}</div>
                    </td>

                    {/* RTE */}
                    <td className="px-4 py-3">
                      <span className={cn(
                        "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold",
                        s.rteApplied === "Yes" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                      )}>
                        {s.rteApplied === "Yes" ? "RTE" : "Non-RTE"}
                      </span>
                    </td>
                    {/* Action */}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => setPrintingStudent(s.record)}
                          title="Print ID Cards"
                          aria-label="Print ID Cards"
                          className="text-blue-600 border-blue-300 hover:bg-blue-50"
                        >
                          <IdCard className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => handleDownloadPdf(s.record)}
                          title="Download Application Form"
                          aria-label="Download Application Form"
                          className="text-violet-600 border-violet-300 hover:bg-violet-50"
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => openEditDialog(s.record)}
                          title="Edit student"
                          aria-label="Edit student"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="outline"
                          onClick={() => handleDeleteStudent(s.id, s.name)}
                          title="Delete student permanently"
                          aria-label="Delete student"
                          className="text-red-600 border-red-300 hover:bg-red-50"
                        >
                          <UserMinus className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination ── */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-white">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
            className="gap-1.5 text-slate-600 border-slate-200 text-xs"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Previous
          </Button>

          <div className="flex items-center gap-1 flex-wrap justify-center overflow-x-auto hide-scrollbar max-w-[50vw]">
            {getPaginationRange(page, totalPages).map((p, i) => (
              p === "..." ? (
                <span key={`ellipsis-${i}`} className="px-1 text-slate-500">...</span>
              ) : (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={cn(
                    "h-7 w-7 rounded-lg text-xs font-semibold transition-colors shrink-0",
                    p === page
                      ? "bg-blue-600 text-white"
                      : "text-slate-500 hover:bg-slate-100"
                  )}
                >
                  {String(p).padStart(2, "0")}
                </button>
              )
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={page === totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="gap-1.5 text-slate-600 border-slate-200 text-xs"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <Dialog
        open={!!editingStudent}
        onOpenChange={(open) => {
          if (!open) {
            setEditingStudent(null);
            setEditDraft(null);
          }
        }}
      >
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Edit Student — {editingStudent?.studentFullName}</DialogTitle>
          </DialogHeader>

          {editDraft && (
            <div className="overflow-y-auto pr-2 space-y-4">
              <Step1StudentInfo data={editDraft} onChange={handleDraftChange} editingStudentId={editingStudent?.id} />
              <Step2AdmissionDetails data={editDraft} onChange={handleDraftChange} />
              <Step3PreviousSchool data={editDraft} onChange={handleDraftChange} />
              <Step4ParentDetails data={editDraft} onChange={handleDraftChange} />
              <Step5Address data={editDraft} onChange={handleDraftChange} />
              <Step6Photos data={editDraft} onChange={handleDraftChange} />
              <Step7Transport data={editDraft} onChange={handleDraftChange} />
              <Step8Fees key={editingStudent?.id} data={editDraft} onChange={handleDraftChange} keepStoredFee />
              <Step9RTE data={editDraft} onChange={handleDraftChange} />
              <Step10Certificate data={editDraft} onChange={handleDraftChange} />
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setEditingStudent(null);
                setEditDraft(null);
                setEditingFeeBefore(null);
              }}
            >
              Cancel
            </Button>
            <Button onClick={saveEditedStudent} disabled={savingEdit}>
              {savingEdit ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {printingStudent && (
        <PrintIdCardModal
        isOpen={!!printingStudent}
        onClose={() => setPrintingStudent(null)}
        student={printingStudent!}
        getStopName={getStopName}
        getBusNumber={getBusNumber}
      />
      )}

      <Dialog open={exportModalOpen} onOpenChange={setExportModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Export CSV</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-2 mt-2">
            <p className="text-sm text-slate-500">Select the columns to include in the export:</p>
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 cursor-pointer pb-3 border-b">
                <input
                  type="checkbox"
                  checked={selectedExportColumns.length === EXPORT_COLUMNS.length}
                  onChange={(e) => {
                    if (e.target.checked) setSelectedExportColumns(EXPORT_COLUMNS.map(c => c.id));
                    else setSelectedExportColumns([]);
                  }}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 w-4 h-4"
                />
                <span className="font-semibold text-sm">Select All</span>
              </label>
              {EXPORT_COLUMNS.map(col => (
                <label key={col.id} className="flex items-center gap-2 cursor-pointer py-1 hover:bg-slate-50 rounded px-1 -mx-1">
                  <input
                    type="checkbox"
                    checked={selectedExportColumns.includes(col.id)}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedExportColumns([...selectedExportColumns, col.id]);
                      else setSelectedExportColumns(selectedExportColumns.filter(id => id !== col.id));
                    }}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 w-4 h-4"
                  />
                  <span className="text-sm">{col.label}</span>
                </label>
              ))}
            </div>
          </div>
          <DialogFooter className="mt-4 border-t pt-4">
            <Button variant="outline" onClick={() => setExportModalOpen(false)}>Cancel</Button>
            <Button onClick={executeExport} disabled={selectedExportColumns.length === 0} className="bg-emerald-600 hover:bg-emerald-700 text-white">
              Export {filtered.length} rows
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Students;
