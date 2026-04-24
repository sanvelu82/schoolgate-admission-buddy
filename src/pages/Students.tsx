import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search, Filter, UserPlus, ChevronUp, ChevronDown, ChevronsUpDown,
  ChevronLeft, ChevronRight, BookOpen, Users, Pencil, UserMinus, IdCard, Download
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { subscribeStudents, updateStudent, deleteStudent } from "@/lib/firestoreService";
import { toast } from "sonner";
import { CLASS_OPTIONS, INITIAL_FORM_DATA, type StudentFormData } from "@/lib/admissionTypes";
import { fetchStops } from "@/lib/transportService";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "@/components/admission/FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PrintIdCardModal } from "@/components/id-cards/PrintIdCardModal";
import { createAdmissionApplicationPdf, downloadAdmissionApplicationPdf } from "@/lib/admissionFormPdf";

type FirestoreStudent = StudentFormData & { id: string; status: string };

// Map Firestore document fields to the shape expected by the table
function toRow(s: FirestoreStudent) {
  return {
    id: s.id,
    reg: s.registrationNumber ?? s.admissionNumber ?? "",
    name: s.studentFullName,
    gender: s.gender,
    dob: s.dateOfBirth,
    class: s.classApplyingFor,
    section: s.section,
    father: s.fatherName,
    fatherMobile: s.fatherMobile,
    stopId: s.stopId,
    busNumber: s.vanNumber,
    rteApplied: s.rteApplied,
    record: s,
  };
}

type SortKey = "name" | "class" | "stopId" | "rteApplied";
type SortDir = "asc" | "desc" | null;

function initials(name: string) {
  return name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

const AVATAR_COLORS = [
  "bg-pink-400", "bg-violet-400", "bg-blue-400", "bg-emerald-400",
  "bg-amber-400", "bg-rose-400", "bg-indigo-400", "bg-teal-400",
];

const PAGE_SIZE = 8;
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
  return draft;
}

const Students = () => {
  const navigate = useNavigate();
  const [students, setStudents] = useState<ReturnType<typeof toRow>[]>([]);
  const [stopNameById, setStopNameById] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [page, setPage] = useState(1);
  const [editingStudent, setEditingStudent] = useState<FirestoreStudent | null>(null);
  const [editDraft, setEditDraft] = useState<StudentFormData | null>(null);
  const [additionalFeesText, setAdditionalFeesText] = useState("[]");
  const [savingEdit, setSavingEdit] = useState(false);
  const [printingStudent, setPrintingStudent] = useState<FirestoreStudent | null>(null);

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
    fetchStops()
      .then((stops) => {
        const map: Record<string, string> = {};
        stops.forEach((s) => {
          if (s.id) map[s.id] = s.name;
        });
        setStopNameById(map);
      })
      .catch(() => {
        setStopNameById({});
      });
  }, []);

  const handleSort = (key: SortKey) => {
    if (sortKey !== key) { setSortKey(key); setSortDir("asc"); }
    else if (sortDir === "asc") setSortDir("desc");
    else { setSortKey(null); setSortDir(null); }
  };

  const filtered = useMemo(() => {
    let list = [...students];
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(s =>
        s.name.toLowerCase().includes(q) ||
        s.reg.includes(q) ||
        s.father.toLowerCase().includes(q) ||
        s.class.toLowerCase().includes(q) ||
        (stopNameById[s.stopId] ?? "").toLowerCase().includes(q) ||
        (s.busNumber ?? "").toLowerCase().includes(q)
      );
    }
    if (sortKey && sortDir) {
      list.sort((a, b) => {
        const av = String(a[sortKey] ?? "");
        const bv = String(b[sortKey] ?? "");
        const cmp = av.localeCompare(bv);
        return sortDir === "asc" ? cmp : -cmp;
      });
    }
    return list;
  }, [search, sortKey, sortDir, students, stopNameById]);

  const openEditDialog = (student: FirestoreStudent) => {
    const draft = buildEditDraft(student);
    setEditDraft(draft);
    setAdditionalFeesText(JSON.stringify(draft.additionalFees ?? [], null, 2));
    setEditingStudent(student);
  };

  const updateDraft = <K extends keyof StudentFormData>(key: K, value: StudentFormData[K]) => {
    setEditDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleNumericChange = (key: keyof StudentFormData, raw: string) => {
    const parsed = Number(raw);
    updateDraft(key, (Number.isNaN(parsed) ? 0 : parsed) as StudentFormData[keyof StudentFormData]);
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
      const parsedAdditionalFees = additionalFeesText.trim() ? JSON.parse(additionalFeesText) : [];
      if (!Array.isArray(parsedAdditionalFees)) {
        throw new Error("Additional fees must be a valid JSON array");
      }

      const updates: Partial<StudentFormData> = {
        ...editDraft,
        additionalFees: parsedAdditionalFees,
      };

      await updateStudent(editingStudent.id, updates);
      toast.success("Student updated successfully");
      setEditingStudent(null);
      setEditDraft(null);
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
          <Button variant="outline" size="sm" className="gap-2 text-slate-500 border-slate-200">
            <Filter className="h-4 w-4" /> Filter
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

      {/* ── Search bar ── */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <Input
          placeholder="Search by name, reg no, class…"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="pl-9 border-slate-200 bg-white text-sm"
        />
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
                      <div className="font-semibold text-slate-700">{stopNameById[s.stopId] || s.stopId || "—"}</div>
                      <div className="text-slate-400 mt-0.5">Bus: {s.busNumber || "—"}</div>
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

          <div className="flex items-center gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                onClick={() => setPage(p)}
                className={cn(
                  "h-7 w-7 rounded-lg text-xs font-semibold transition-colors",
                  p === page
                    ? "bg-blue-600 text-white"
                    : "text-slate-500 hover:bg-slate-100"
                )}
              >
                {String(p).padStart(2, "0")}
              </button>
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
              <Card>
                <CardHeader><CardTitle className="text-base">Student Information</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FormField label="Admission Number">
                    <Input value={editDraft.admissionNumber} disabled className="bg-muted" />
                  </FormField>
                  <FormField label="Registration Number">
                    <Input value={editDraft.registrationNumber} disabled className="bg-muted" />
                  </FormField>
                  <FormField label="Student Full Name" required className="md:col-span-2">
                    <Input value={editDraft.studentFullName} onChange={(e) => updateDraft("studentFullName", e.target.value)} />
                  </FormField>
                  <FormField label="Gender" required>
                    <Select value={editDraft.gender} onValueChange={(v) => updateDraft("gender", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Male">Male</SelectItem>
                        <SelectItem value="Female">Female</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Date of Birth" required>
                    <Input type="date" value={editDraft.dateOfBirth} onChange={(e) => updateDraft("dateOfBirth", e.target.value)} />
                  </FormField>
                  <FormField label="Blood Group">
                    <Select value={editDraft.bloodGroup} onValueChange={(v) => updateDraft("bloodGroup", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        {BLOOD_GROUP_OPTIONS.map((bg) => <SelectItem key={bg} value={bg}>{bg}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Aadhaar Number">
                    <Input
                      value={editDraft.aadhaarNumber}
                      onChange={(e) => updateDraft("aadhaarNumber", e.target.value.replace(/\D/g, "").slice(0, 12))}
                    />
                  </FormField>
                  <FormField label="Religion">
                    <Select value={editDraft.religion} onValueChange={(v) => updateDraft("religion", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        {RELIGION_OPTIONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Community">
                    <Select value={editDraft.community} onValueChange={(v) => updateDraft("community", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        {COMMUNITY_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Mother Tongue">
                    <Select value={editDraft.motherTongue} onValueChange={(v) => updateDraft("motherTongue", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        {LANGUAGE_OPTIONS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Nationality">
                    <Input value={editDraft.nationality} onChange={(e) => updateDraft("nationality", e.target.value)} />
                  </FormField>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Admission Details</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FormField label="Class Applying For">
                    <Select value={editDraft.classApplyingFor} onValueChange={(v) => updateDraft("classApplyingFor", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        {CLASS_OPTIONS.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Section"><Input value={editDraft.section} onChange={(e) => updateDraft("section", e.target.value)} /></FormField>
                  <FormField label="Medium of Instruction"><Input value={editDraft.mediumOfInstruction} onChange={(e) => updateDraft("mediumOfInstruction", e.target.value)} /></FormField>
                  <FormField label="Admission Type">
                    <Select value={editDraft.admissionType} onValueChange={(v) => updateDraft("admissionType", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Direct">Direct</SelectItem>
                        <SelectItem value="Transfer">Transfer</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Date of Admission"><Input type="date" value={editDraft.dateOfAdmission} onChange={(e) => updateDraft("dateOfAdmission", e.target.value)} /></FormField>
                  <FormField label="Batch"><Input value={editDraft.batch} onChange={(e) => updateDraft("batch", e.target.value)} /></FormField>
                  <FormField label="Completion Year"><Input value={editDraft.completionYear} onChange={(e) => updateDraft("completionYear", e.target.value)} /></FormField>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Parent Details</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FormField label="Father Name"><Input value={editDraft.fatherName} onChange={(e) => updateDraft("fatherName", e.target.value)} /></FormField>
                  <FormField label="Father Qualification"><Input value={editDraft.fatherQualification} onChange={(e) => updateDraft("fatherQualification", e.target.value)} /></FormField>
                  <FormField label="Father Occupation"><Input value={editDraft.fatherOccupation} onChange={(e) => updateDraft("fatherOccupation", e.target.value)} /></FormField>
                  <FormField label="Father Mobile"><Input value={editDraft.fatherMobile} onChange={(e) => updateDraft("fatherMobile", e.target.value)} /></FormField>
                  <FormField label="Father Email"><Input type="email" value={editDraft.fatherEmail} onChange={(e) => updateDraft("fatherEmail", e.target.value)} /></FormField>
                  <FormField label="Mother Name"><Input value={editDraft.motherName} onChange={(e) => updateDraft("motherName", e.target.value)} /></FormField>
                  <FormField label="Mother Qualification"><Input value={editDraft.motherQualification} onChange={(e) => updateDraft("motherQualification", e.target.value)} /></FormField>
                  <FormField label="Mother Occupation"><Input value={editDraft.motherOccupation} onChange={(e) => updateDraft("motherOccupation", e.target.value)} /></FormField>
                  <FormField label="Mother Mobile"><Input value={editDraft.motherMobile} onChange={(e) => updateDraft("motherMobile", e.target.value)} /></FormField>
                  <FormField label="Mother Email"><Input type="email" value={editDraft.motherEmail} onChange={(e) => updateDraft("motherEmail", e.target.value)} /></FormField>
                  <FormField label="Parent ID Number"><Input value={editDraft.parentIdNumber} onChange={(e) => updateDraft("parentIdNumber", e.target.value)} /></FormField>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Address</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FormField label="Door Number"><Input value={editDraft.doorNumber} onChange={(e) => updateDraft("doorNumber", e.target.value)} /></FormField>
                  <FormField label="Street"><Input value={editDraft.street} onChange={(e) => updateDraft("street", e.target.value)} /></FormField>
                  <FormField label="Area / Locality"><Input value={editDraft.areaLocality} onChange={(e) => updateDraft("areaLocality", e.target.value)} /></FormField>
                  <FormField label="City / Village"><Input value={editDraft.cityVillage} onChange={(e) => updateDraft("cityVillage", e.target.value)} /></FormField>
                  <FormField label="District"><Input value={editDraft.district} onChange={(e) => updateDraft("district", e.target.value)} /></FormField>
                  <FormField label="State"><Input value={editDraft.state} onChange={(e) => updateDraft("state", e.target.value)} /></FormField>
                  <FormField label="Pincode"><Input value={editDraft.pincode} onChange={(e) => updateDraft("pincode", e.target.value)} /></FormField>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Photos</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Student Photo</p>
                    {editDraft.studentPhoto && <img src={editDraft.studentPhoto} alt="Student" className="h-36 w-28 rounded-md object-cover border" />}
                    <Input type="file" accept="image/*" onChange={(e) => handlePhotoFileChange("studentPhoto", e.target.files?.[0])} />
                  </div>
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Father Photo</p>
                    {editDraft.fatherPhoto && <img src={editDraft.fatherPhoto} alt="Father" className="h-36 w-28 rounded-md object-cover border" />}
                    <Input type="file" accept="image/*" onChange={(e) => handlePhotoFileChange("fatherPhoto", e.target.files?.[0])} />
                  </div>
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Mother Photo</p>
                    {editDraft.motherPhoto && <img src={editDraft.motherPhoto} alt="Mother" className="h-36 w-28 rounded-md object-cover border" />}
                    <Input type="file" accept="image/*" onChange={(e) => handlePhotoFileChange("motherPhoto", e.target.files?.[0])} />
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Transport, Fees and RTE</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FormField label="Transport Required">
                    <Select value={editDraft.transportRequired} onValueChange={(v) => updateDraft("transportRequired", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Yes">Yes</SelectItem>
                        <SelectItem value="No">No</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="Stop ID"><Input value={editDraft.stopId} onChange={(e) => updateDraft("stopId", e.target.value)} /></FormField>
                  <FormField label="Van Number"><Input value={editDraft.vanNumber} onChange={(e) => updateDraft("vanNumber", e.target.value)} /></FormField>
                  <FormField label="Pickup Location"><Input value={editDraft.pickupLocation} onChange={(e) => updateDraft("pickupLocation", e.target.value)} /></FormField>
                  <FormField label="Drop Location"><Input value={editDraft.dropLocation} onChange={(e) => updateDraft("dropLocation", e.target.value)} /></FormField>
                  <FormField label="Admission Fee"><Input type="number" value={editDraft.admissionFee} onChange={(e) => handleNumericChange("admissionFee", e.target.value)} /></FormField>
                  <FormField label="Academic Fee"><Input type="number" value={editDraft.academicFee} onChange={(e) => handleNumericChange("academicFee", e.target.value)} /></FormField>
                  <FormField label="Van Fee"><Input type="number" value={editDraft.vanFee} onChange={(e) => handleNumericChange("vanFee", e.target.value)} /></FormField>
                  <FormField label="Total Fee"><Input type="number" value={editDraft.totalFee} onChange={(e) => handleNumericChange("totalFee", e.target.value)} /></FormField>
                  <FormField label="RTE Applied">
                    <Select value={editDraft.rteApplied} onValueChange={(v) => updateDraft("rteApplied", v)}>
                      <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Yes">Yes</SelectItem>
                        <SelectItem value="No">No</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                  <FormField label="RTE Application Number"><Input value={editDraft.rteApplicationNumber} onChange={(e) => updateDraft("rteApplicationNumber", e.target.value)} /></FormField>
                  <FormField label="RTE Status"><Input value={editDraft.rteStatus} onChange={(e) => updateDraft("rteStatus", e.target.value)} /></FormField>
                  <FormField label="RTE Amount"><Input type="number" value={editDraft.rteAmount} onChange={(e) => handleNumericChange("rteAmount", e.target.value)} /></FormField>
                  <FormField label="Final Fee"><Input type="number" value={editDraft.finalFee} onChange={(e) => handleNumericChange("finalFee", e.target.value)} /></FormField>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Previous School and Certificates</CardTitle></CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FormField label="EMIS Number"><Input value={editDraft.emisNumber} onChange={(e) => updateDraft("emisNumber", e.target.value)} /></FormField>
                  <FormField label="Previous School Name"><Input value={editDraft.previousSchoolName} onChange={(e) => updateDraft("previousSchoolName", e.target.value)} /></FormField>
                  <FormField label="Last Class Studied"><Input value={editDraft.lastClassStudied} onChange={(e) => updateDraft("lastClassStudied", e.target.value)} /></FormField>
                  <FormField label="Board"><Input value={editDraft.board} onChange={(e) => updateDraft("board", e.target.value)} /></FormField>
                  <FormField label="Transfer Certificate Number"><Input value={editDraft.transferCertificateNumber} onChange={(e) => updateDraft("transferCertificateNumber", e.target.value)} /></FormField>
                  <FormField label="TC Date"><Input type="date" value={editDraft.tcDate} onChange={(e) => updateDraft("tcDate", e.target.value)} /></FormField>
                  <FormField label="Reason For Leaving" className="md:col-span-2">
                    <Textarea value={editDraft.reasonForLeaving} onChange={(e) => updateDraft("reasonForLeaving", e.target.value)} />
                  </FormField>
                  <FormField label="Birth Certificate Number"><Input value={editDraft.birthCertificateNumber} onChange={(e) => updateDraft("birthCertificateNumber", e.target.value)} /></FormField>
                  <FormField label="Community Certificate Number"><Input value={editDraft.communityCertificateNumber} onChange={(e) => updateDraft("communityCertificateNumber", e.target.value)} /></FormField>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><CardTitle className="text-base">Additional Fees (JSON)</CardTitle></CardHeader>
                <CardContent>
                  <Textarea
                    rows={4}
                    value={additionalFeesText}
                    onChange={(e) => setAdditionalFeesText(e.target.value)}
                    placeholder='[{"name":"Lab Fee","amount":500}]'
                  />
                </CardContent>
              </Card>
            </div>
          )}

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setEditingStudent(null);
                setEditDraft(null);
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
          student={printingStudent}
        />
      )}
    </div>
  );
};

export default Students;
