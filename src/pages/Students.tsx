import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search, Filter, UserPlus, ChevronUp, ChevronDown, ChevronsUpDown,
  ChevronLeft, ChevronRight, Bus, BookOpen, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { subscribeStudents } from "@/lib/firestoreService";
import type { StudentFormData } from "@/lib/admissionTypes";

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
    dateOfAdmission: s.dateOfAdmission,
    transport: s.transportRequired,
    status: s.status ?? "Active",
    community: s.community,
  };
}

type SortKey = "name" | "class" | "dateOfAdmission" | "status" | "transport";
type SortDir = "asc" | "desc" | null;

function initials(name: string) {
  return name.split(" ").slice(0, 2).map((w) => w[0]).join("").toUpperCase();
}

const AVATAR_COLORS = [
  "bg-pink-400", "bg-violet-400", "bg-blue-400", "bg-emerald-400",
  "bg-amber-400", "bg-rose-400", "bg-indigo-400", "bg-teal-400",
];

const PAGE_SIZE = 8;

const Students = () => {
  const navigate = useNavigate();
  const [students, setStudents] = useState<ReturnType<typeof toRow>[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const unsubscribe = subscribeStudents((data) => {
      setStudents(data.map(toRow));
      setLoading(false);
    });
    return () => unsubscribe();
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
        s.class.toLowerCase().includes(q)
      );
    }
    if (sortKey && sortDir) {
      list.sort((a, b) => {
        const av = a[sortKey] ?? "";
        const bv = b[sortKey] ?? "";
        const cmp = String(av).localeCompare(String(bv));
        return sortDir === "asc" ? cmp : -cmp;
      });
    }
    return list;
  }, [search, sortKey, sortDir]);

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
                <ColHead label="Admission Date" col="dateOfAdmission" />
                <ColHead label="Status" col="status" />
                <ColHead label="Transport" col="transport" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {paginated.length === 0 ? (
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
                  <tr key={s.id} className="hover:bg-slate-50/60 transition-colors cursor-pointer">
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
                    {/* Date */}
                    <td className="px-4 py-3 text-slate-600 text-xs font-medium whitespace-nowrap">
                      {new Date(s.dateOfAdmission).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                    </td>
                    {/* Status */}
                    <td className="px-4 py-3">
                      <span className={cn(
                        "inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold",
                        s.status === "Active"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-red-50 text-red-600"
                      )}>
                        <span className={cn(
                          "h-1.5 w-1.5 rounded-full mr-1.5",
                          s.status === "Active" ? "bg-emerald-500" : "bg-red-400"
                        )} />
                        {s.status}
                      </span>
                    </td>
                    {/* Transport */}
                    <td className="px-4 py-3">
                      {s.transport === "Yes" ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold">
                          <Bus className="h-3 w-3" /> Yes
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400 font-medium">—</span>
                      )}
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
    </div>
  );
};

export default Students;
