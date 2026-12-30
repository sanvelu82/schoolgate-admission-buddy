import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, UserPlus, IndianRupee, ClipboardCheck, TrendingUp, BookOpen, GraduationCap, AlertCircle, ArrowRight, Bus, CheckCircle2, Sparkles } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { subscribeStudents } from "@/lib/firestoreService";
import { subscribeStaff, type StaffMember } from "@/lib/facultyService";
import { subscribeAllFeeBills, type FeeBill } from "@/lib/feeService";
import type { StudentFormData } from "@/lib/admissionTypes";
import { Link } from "react-router-dom";
import { fetchTodayHeadline } from "@/lib/attendanceService";
import { activeFestivalsForWeb } from "@/lib/festivalLogic";
import { useFestivalConfig } from "@/lib/festivalService";

// Shortcut pills — they only link to pages that already exist.
const quickLinks = [
  { label: "New Admission", to: "/admission", icon: UserPlus, primary: true },
  { label: "Collect Fees", to: "/fees", icon: IndianRupee },
  { label: "Student List", to: "/students", icon: Users },
  { label: "Staff Attendance", to: "/faculty/attendance", icon: CheckCircle2 },
  { label: "Transport", to: "/transport", icon: Bus },
];

const Dashboard = () => {
  const { user } = useAuth();
  const firstName = (user?.displayName || "Admin").trim().split(/\s+/)[0];
  const [students, setStudents] = useState<any[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [bills, setBills] = useState<FeeBill[]>([]);
  const [attendance, setAttendance] = useState<{ present: number; total: number; tracked: number } | null>(null);
  const festivalConfig = useFestivalConfig();
  const activeFestivals = activeFestivalsForWeb(festivalConfig);

  // Today's bus-scan attendance: one read of the daily summary document.
  useEffect(() => {
    fetchTodayHeadline().then(setAttendance).catch(() => setAttendance(null));
  }, []);

  useEffect(() => {
    const unsubStudents = subscribeStudents(setStudents);
    const unsubStaff = subscribeStaff(setStaff);
    const unsubBills = subscribeAllFeeBills(setBills);
    return () => {
      unsubStudents();
      unsubStaff();
      unsubBills();
    };
  }, []);

  const now = new Date();
  const dateStr = now.toLocaleDateString("en-IN", {
    weekday: "short", month: "long", day: "numeric", year: "numeric",
  });
  const academicYear = now.getMonth() >= 5
    ? `${now.getFullYear()}–${now.getFullYear() + 1}`
    : `${now.getFullYear() - 1}–${now.getFullYear()}`;

  const currentYearStart = new Date(now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1, 5, 1);
  const newAdmissions = students.filter(s => {
    if (!s.createdAt) return false;
    const date = s.createdAt.toDate ? s.createdAt.toDate() : new Date(s.createdAt);
    return date >= currentYearStart;
  });

  const totalExpected = students.reduce((sum, s) => sum + (s.finalFee || s.totalFee || 0), 0);
  const totalCollected = bills.reduce((sum, b) => sum + (b.totalPaid || 0), 0);
  const totalPending = Math.max(0, totalExpected - totalCollected);
  
  // To estimate pending students, we can't just look at bills since some might have no bills.
  // A rough estimate is (total expected > 0) && (totalPending > 0)
  // For precise counting, we would need to map totalPaid per student.
  const paidPerStudent = new Map<string, number>();
  bills.forEach(b => {
    paidPerStudent.set(b.regNo, (paidPerStudent.get(b.regNo) || 0) + (b.totalPaid || 0));
  });
  const pendingStudents = students.filter(s => {
    const expected = s.finalFee || s.totalFee || 0;
    const paid = paidPerStudent.get(s.registrationNumber || s.admissionNumber) || 0;
    return expected > paid;
  }).length;

  const totalTeachers = staff.filter(s => s.role === "teacher").length;
  
  // Calculate unique classes
  const classesSet = new Set<string>();
  students.forEach(s => { if (s.classApplyingFor) classesSet.add(s.classApplyingFor); });
  const totalClasses = classesSet.size;

  const recentAdmissions = [...students]
    .sort((a, b) => {
      const da = a.createdAt?.toDate ? a.createdAt.toDate() : new Date(a.createdAt || 0);
      const db = b.createdAt?.toDate ? b.createdAt.toDate() : new Date(b.createdAt || 0);
      return db.getTime() - da.getTime();
    })
    .slice(0, 5);

  const stats = [
    {
      title: "Total Students",
      value: students.length.toString(),
      icon: Users,
      change: "Active in database",
      gradient: "from-indigo-500 to-blue-600",
      trend: "Real-time",
      shadow: "rgba(99, 102, 241, 0.2)",
    },
    {
      title: "New Admissions",
      value: newAdmissions.length.toString(),
      icon: UserPlus,
      change: "This academic year",
      gradient: "from-violet-500 to-purple-600",
      trend: "Real-time",
      shadow: "rgba(139, 92, 246, 0.2)",
    },
    {
      title: "Fee Collected",
      value: `₹${totalCollected.toLocaleString("en-IN")}`,
      icon: IndianRupee,
      change: "Total received",
      gradient: "from-emerald-500 to-teal-600",
      trend: "Real-time",
      shadow: "rgba(16, 185, 129, 0.2)",
    },
    {
      title: "Attendance Today",
      value: attendance?.total ? `${Math.round((attendance.present / attendance.total) * 100)}%` : "—",
      icon: ClipboardCheck,
      change: attendance ? `${attendance.present} of ${attendance.total} students scanned` : "No scans yet today",
      gradient: "from-amber-500 to-orange-500",
      trend: "Today",
      shadow: "rgba(245, 158, 11, 0.2)",
    },
  ];

  const quickStats = [
    { label: "Classes", value: totalClasses.toString(), color: "bg-[hsl(var(--teal))]", width: "100%" },
    { label: "Teachers", value: totalTeachers.toString(), color: "bg-primary", width: "100%" },
    { label: "Pending Fees", value: `₹${totalPending.toLocaleString("en-IN")}`, color: "bg-orange-400", width: totalPending > 0 ? "100%" : "0%" },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-screen-xl mx-auto w-full">
      {activeFestivals.length > 0 && (
        <div className="flex flex-col gap-2">
          {activeFestivals.slice(0, 2).map((fest) => {
            const accent = fest.accentColor || fest.colors[0] || "#6E5DEF";
            return (
              <div
                key={fest.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card px-4 py-3 shadow-sm"
                style={{ backgroundColor: `${accent}12`, borderColor: `${accent}35` }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {fest.stickerUrl ? (
                    <img
                      src={fest.stickerUrl}
                      alt={fest.title}
                      className="h-9 w-9 rounded-xl object-contain shrink-0"
                    />
                  ) : (
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                      style={{ backgroundColor: `${accent}22`, color: accent }}
                    >
                      <Sparkles className="h-4 w-4" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-foreground truncate">{fest.title}</p>
                    {fest.message && (
                      <p className="text-xs text-muted-foreground truncate">{fest.message}</p>
                    )}
                  </div>
                </div>
                <Link
                  to="/festivals"
                  className="shrink-0 text-xs font-semibold hover:underline"
                  style={{ color: accent }}
                >
                  Manage
                </Link>
              </div>
            );
          })}
        </div>
      )}
      {/* Greeting header (reference style) */}
      <div className="flex flex-col gap-5 animate-slide-up xl:flex-row xl:items-end xl:justify-between" style={{ opacity: 0 }}>
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">{dateStr}</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-foreground sm:text-[2.5rem] sm:leading-[1.1]">
            Hello, {firstName}
          </h1>
          <p className="headline-gradient mt-1 text-2xl font-bold tracking-tight sm:text-[2.1rem] sm:leading-[1.15]">
            What would you like to manage today?
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            {quickLinks.map(({ label, to, icon: Icon, primary }) => (
              <Link
                key={to}
                to={to}
                className={
                  primary
                    ? "btn-gradient inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold"
                    : "inline-flex items-center gap-1.5 rounded-full border border-[hsl(var(--teal)/0.45)] bg-card px-4 py-2 text-sm font-semibold text-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:border-[hsl(var(--teal))] hover:shadow-md"
                }
              >
                {primary ? <Sparkles className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5 text-muted-foreground" />}
                {label}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3 self-start rounded-2xl border border-border bg-card px-4 py-3 shadow-[var(--shadow-soft)] xl:self-end">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent">
            <BookOpen className="h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">Academic Year</p>
            <p className="text-sm font-bold text-foreground">{academicYear}</p>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, i) => (
          <Card
            key={stat.title}
            className="surface-card hover-lift overflow-hidden group animate-slide-up"
            style={{ opacity: 0, animationDelay: `${150 + i * 80}ms` }}
          >
            <CardContent className="pt-5 pb-5 px-5 relative">
              <div className={`absolute top-0 right-0 w-24 h-24 rounded-full bg-gradient-to-br ${stat.gradient} opacity-[0.06] -translate-y-1/2 translate-x-1/2 transition-all duration-500 group-hover:opacity-[0.12] group-hover:scale-110`} />
              <div className="flex items-start justify-between mb-3 relative">
                <div className={`h-11 w-11 rounded-xl bg-gradient-to-br ${stat.gradient} flex items-center justify-center shadow-md`}>
                  <stat.icon className="h-5 w-5 text-white" />
                </div>
                <span className="flex items-center gap-1 rounded-md bg-[hsl(var(--teal-soft))] px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[hsl(176_55%_30%)] dark:text-[hsl(var(--teal))]">
                  <TrendingUp className="h-3 w-3" />
                  {stat.trend}
                </span>
              </div>
              <div className="text-2xl font-extrabold text-foreground tracking-tight">{stat.value}</div>
              <p className="text-sm font-semibold text-foreground mt-0.5">{stat.title}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{stat.change}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Content Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="surface-card lg:col-span-2 animate-slide-up" style={{ opacity: 0, animationDelay: "500ms" }}>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" />
              Recent Admissions
            </CardTitle>
            <Link to="/students" className="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:bg-accent">
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent>
            {recentAdmissions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-indigo-100 to-violet-100 flex items-center justify-center mb-4 animate-float">
                  <UserPlus className="h-7 w-7 text-indigo-400" />
                </div>
                <p className="text-sm font-semibold text-foreground">No admissions yet</p>
                <p className="text-xs text-muted-foreground mt-1.5 max-w-xs">
                  Use <span className="font-semibold text-indigo-600">Students → Admission</span> to register new students and start tracking.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentAdmissions.map((s, idx) => (
                  <div key={idx} className="py-3 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-full bg-slate-100 flex items-center justify-center border border-slate-200 overflow-hidden">
                        {s.studentPhoto ? (
                          <img src={s.studentPhoto} alt={s.studentFullName} className="h-full w-full object-cover" />
                        ) : (
                          <Users className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{s.studentFullName}</p>
                        <p className="text-xs text-slate-500">Reg: {s.registrationNumber || s.admissionNumber}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="inline-flex items-center rounded-md bg-accent px-2 py-1 text-xs font-semibold text-accent-foreground">
                        Class {s.classApplyingFor}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="surface-card animate-slide-up" style={{ opacity: 0, animationDelay: "600ms" }}>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-primary" />
              Quick Overview
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {quickStats.map((item) => (
              <div key={item.label}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm text-muted-foreground font-medium">{item.label}</span>
                  <span className="text-sm font-bold text-foreground">{item.value}</span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full ${item.color} transition-all duration-1000 ease-out`}
                    style={{ width: item.width }}
                  />
                </div>
              </div>
            ))}

            {/* Pending alert */}
            {totalPending > 0 && (
              <div className="mt-2 p-3 rounded-xl bg-amber-50/80 border border-amber-100 flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-amber-800">Fee Collection Alert</p>
                  <p className="text-[11px] text-amber-600 mt-0.5">₹{totalPending.toLocaleString("en-IN")} pending from {pendingStudents} bill{pendingStudents !== 1 && 's'}</p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Dashboard;
