import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Users, UserPlus, IndianRupee, ClipboardCheck, TrendingUp, Calendar, BookOpen, GraduationCap, AlertCircle, ArrowRight } from "lucide-react";
import { subscribeStudents } from "@/lib/firestoreService";
import { subscribeStaff, type StaffMember } from "@/lib/facultyService";
import { subscribeAllFeeBills, type FeeBill } from "@/lib/feeService";
import type { StudentFormData } from "@/lib/admissionTypes";
import { Link } from "react-router-dom";

const Dashboard = () => {
  const [students, setStudents] = useState<any[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [bills, setBills] = useState<FeeBill[]>([]);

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
    weekday: "long", year: "numeric", month: "long", day: "numeric",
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
      value: "—",
      icon: ClipboardCheck,
      change: "Coming soon",
      gradient: "from-amber-500 to-orange-500",
      trend: "N/A",
      shadow: "rgba(245, 158, 11, 0.2)",
    },
  ];

  const quickStats = [
    { label: "Classes", value: totalClasses.toString(), color: "bg-gradient-to-r from-indigo-500 to-indigo-600", width: "100%" },
    { label: "Teachers", value: totalTeachers.toString(), color: "bg-gradient-to-r from-violet-500 to-purple-500", width: "100%" },
    { label: "Pending Fees", value: `₹${totalPending.toLocaleString("en-IN")}`, color: "bg-gradient-to-r from-amber-500 to-orange-500", width: totalPending > 0 ? "100%" : "0%" },
  ];

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-screen-xl mx-auto w-full">
      {/* Page Header */}
      <div className="flex items-start sm:items-center justify-between flex-col sm:flex-row gap-3 animate-slide-up" style={{ opacity: 0 }}>
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
            Dashboard
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5 flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            {dateStr}
          </p>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-50 border border-indigo-100">
          <BookOpen className="h-4 w-4 text-indigo-500" />
          <div>
            <p className="text-[10px] text-indigo-400 font-semibold uppercase tracking-wider">Academic Year</p>
            <p className="text-sm font-bold text-indigo-700">{academicYear}</p>
          </div>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, i) => (
          <Card
            key={stat.title}
            className="border-0 shadow-sm hover-lift rounded-2xl overflow-hidden group animate-slide-up"
            style={{ opacity: 0, animationDelay: `${150 + i * 80}ms`, boxShadow: `0 4px 20px ${stat.shadow}` }}
          >
            <CardContent className="pt-5 pb-5 px-5 relative">
              <div className={`absolute top-0 right-0 w-24 h-24 rounded-full bg-gradient-to-br ${stat.gradient} opacity-[0.06] -translate-y-1/2 translate-x-1/2 transition-all duration-500 group-hover:opacity-[0.12] group-hover:scale-110`} />
              <div className="flex items-start justify-between mb-3 relative">
                <div className={`h-11 w-11 rounded-xl bg-gradient-to-br ${stat.gradient} flex items-center justify-center shadow-md`}>
                  <stat.icon className="h-5 w-5 text-white" />
                </div>
                <span className="flex items-center gap-1 text-xs font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-100">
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
        <Card className="lg:col-span-2 border-0 shadow-sm rounded-2xl animate-slide-up" style={{ opacity: 0, animationDelay: "500ms" }}>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-indigo-500" />
              Recent Admissions
            </CardTitle>
            <Link to="/students" className="text-xs text-indigo-600 font-semibold hover:text-indigo-800 flex items-center gap-1">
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
                      <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 ring-1 ring-inset ring-blue-700/10">
                        Class {s.classApplyingFor}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-0 shadow-sm rounded-2xl animate-slide-up" style={{ opacity: 0, animationDelay: "600ms" }}>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <GraduationCap className="h-4 w-4 text-violet-500" />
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
                <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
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
