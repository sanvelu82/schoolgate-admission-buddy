import { useState, useEffect, useMemo } from "react";
import { format, parseISO, startOfDay, endOfDay, differenceInMinutes, parse } from "date-fns";
import { collection, query, where, getDocs, orderBy } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { StaffAttendanceRecord, subscribeStaff, StaffMember } from "@/lib/facultyService";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Download, CalendarIcon, Users, Loader2, Clock, AlertCircle } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const ATTENDANCE = "staff_attendance";

export default function FacultyReport() {
  const [fromDate, setFromDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [toDate, setToDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [selectedStaffId, setSelectedStaffId] = useState<string>("all");
  const [loading, setLoading] = useState(false);
  const [logs, setLogs] = useState<StaffAttendanceRecord[]>([]);
  const [staffMap, setStaffMap] = useState<Record<string, StaffMember>>({});

  useEffect(() => {
    const unsub = subscribeStaff((data) => {
      const map: Record<string, StaffMember> = {};
      data.forEach(s => {
        if (s.staffId) map[s.staffId] = s;
        if (s.id) map[s.id] = s;
      });
      setStaffMap(map);
    });
    return () => unsub();
  }, []);

  const staffList = useMemo(() => Object.values(staffMap), [staffMap]);

  const loadReport = async () => {
    if (!fromDate || !toDate) {
      toast.error("Please select both dates");
      return;
    }
    setLoading(true);
    try {
      const start = startOfDay(parseISO(fromDate));
      const end = endOfDay(parseISO(toDate));

      const q = query(
        collection(db, ATTENDANCE),
        where("timestamp", ">=", start),
        where("timestamp", "<=", end),
        orderBy("timestamp", "asc")
      );

      const snapshot = await getDocs(q);
      const fetchedLogs = snapshot.docs.map(d => ({
        id: d.id,
        ...(d.data() as Omit<StaffAttendanceRecord, "id">)
      }));
      setLogs(fetchedLogs);
    } catch (err) {
      console.error("Failed to load attendance report", err);
      toast.error("Failed to load report data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reportData = useMemo(() => {
    // Group logs by Date string (yyyy-MM-dd) then by StaffId
    const grouped: Record<string, Record<string, StaffAttendanceRecord[]>> = {};

    logs.forEach(log => {
      const dateStr = log.timestamp?.toDate ? format(log.timestamp.toDate(), "yyyy-MM-dd") : null;
      if (!dateStr) return;
      if (!grouped[dateStr]) grouped[dateStr] = {};
      if (!grouped[dateStr][log.staffId]) grouped[dateStr][log.staffId] = [];
      grouped[dateStr][log.staffId].push(log);
    });

    const rows: { date: string, staffId: string, name: string, role: string, firstIn: string, lastOut: string, totalMinutes: number, inOutSessions: number, isDelayed: boolean }[] = [];

    Object.keys(grouped).sort().reverse().forEach(date => {
      Object.keys(grouped[date]).forEach(staffId => {
        const dailyLogs = grouped[date][staffId];
        // Ensure sorted by time
        dailyLogs.sort((a, b) => a.timestamp.toMillis() - b.timestamp.toMillis());

        let totalMinutes = 0;
        let firstIn = "";
        let lastOut = "";
        let inOutSessions = 0;

        for (let i = 0; i < dailyLogs.length; i++) {
          const log = dailyLogs[i];
          if (log.type === "check-in") {
            if (!firstIn) firstIn = format(log.timestamp.toDate(), "hh:mm a");
            // Find next check-out
            const nextLog = dailyLogs[i + 1];
            if (nextLog && nextLog.type === "check-out") {
              totalMinutes += differenceInMinutes(nextLog.timestamp.toDate(), log.timestamp.toDate());
              lastOut = format(nextLog.timestamp.toDate(), "hh:mm a");
              inOutSessions++;
              i++; // Skip the check-out as we processed it
            }
          } else if (log.type === "check-out") {
             lastOut = format(log.timestamp.toDate(), "hh:mm a");
          }
        }

        let isDelayed = false;
        if (firstIn) {
          const checkInTime = parse(firstIn, "hh:mm a", new Date());
          const cutoffTime = parse("09:05 AM", "hh:mm a", new Date());
          if (checkInTime > cutoffTime) {
            isDelayed = true;
          }
        }

        const name = staffMap[staffId]?.name || dailyLogs[0].name || staffId;
        const role = staffMap[staffId]?.role || dailyLogs[0].role || "";

        rows.push({
          date,
          staffId,
          name,
          role,
          firstIn: firstIn || "-",
          lastOut: lastOut || "-",
          totalMinutes,
          inOutSessions,
          isDelayed
        });
      });
    });

    if (selectedStaffId !== "all") {
      return rows.filter(r => r.staffId === selectedStaffId);
    }

    return rows;
  }, [logs, staffMap, selectedStaffId]);

  const individualStats = useMemo(() => {
    if (selectedStaffId === "all" || reportData.length === 0) return null;
    let daysPresent = 0;
    let daysDelayed = 0;
    let totalSessions = 0;

    reportData.forEach(row => {
      if (row.firstIn !== "-") daysPresent++;
      if (row.isDelayed) daysDelayed++;
      totalSessions += row.inOutSessions;
    });

    return { daysPresent, daysDelayed, totalSessions };
  }, [reportData, selectedStaffId]);

  const formatHours = (minutes: number) => {
    if (minutes === 0) return "-";
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}m`;
  };

  const exportCSV = () => {
    if (reportData.length === 0) {
      toast.error("No data to export");
      return;
    }

    const headers = ["Date", "Staff ID", "Name", "Role", "First In", "Last Out", "Total Time", "Sessions", "Status"];
    const csvRows = [headers.join(",")];

    reportData.forEach(row => {
      const csvRow = [
        row.date,
        row.staffId,
        `"${row.name}"`,
        row.role,
        row.firstIn,
        row.lastOut,
        formatHours(row.totalMinutes),
        row.inOutSessions,
        row.isDelayed ? "Delayed" : "On Time"
      ];
      csvRows.push(csvRow.join(","));
    });

    const blob = new Blob([csvRows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `faculty_attendance_${fromDate}_to_${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 md:p-8 max-w-[1200px] mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Attendance Report</h1>
          <p className="text-slate-500 mt-1">Generate and export faculty hours and attendance data.</p>
        </div>
        <Button onClick={exportCSV} className="bg-amber-500 hover:bg-amber-600 text-white gap-2 shadow-sm rounded-xl" disabled={reportData.length === 0}>
          <Download className="h-4 w-4" />
          Export to CSV
        </Button>
      </div>

      <Card className="border-slate-200/60 shadow-sm rounded-2xl overflow-hidden bg-white/50 backdrop-blur-xl">
        <CardHeader className="bg-slate-50/50 border-b border-slate-100 pb-4">
          <div className="flex flex-col md:flex-row gap-4 items-end">
            <div className="space-y-1.5 flex-1 min-w-[200px]">
              <label className="text-sm font-semibold text-slate-700">Staff Member</label>
              <Select value={selectedStaffId} onValueChange={setSelectedStaffId}>
                <SelectTrigger className="w-full rounded-xl border-slate-200 bg-white">
                  <SelectValue placeholder="All Staff" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Staff</SelectItem>
                  {staffList.map(s => (
                    <SelectItem key={s.id || s.staffId} value={s.staffId}>
                      {s.name} ({s.staffId})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 flex-1">
              <label className="text-sm font-semibold text-slate-700">From Date</label>
              <div className="relative">
                <CalendarIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="pl-9 rounded-xl border-slate-200" />
              </div>
            </div>
            <div className="space-y-1.5 flex-1">
              <label className="text-sm font-semibold text-slate-700">To Date</label>
              <div className="relative">
                <CalendarIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="pl-9 rounded-xl border-slate-200" />
              </div>
            </div>
            <Button onClick={loadReport} disabled={loading} className="rounded-xl shadow-sm bg-indigo-600 hover:bg-indigo-700 text-white min-w-[120px]">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Generate"}
            </Button>
          </div>
        </CardHeader>
        
        {individualStats && (
          <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100 bg-white">
            <div className="p-4 text-center">
              <div className="text-sm font-medium text-slate-500 mb-1">Days Present</div>
              <div className="text-2xl font-bold text-slate-900">{individualStats.daysPresent}</div>
            </div>
            <div className="p-4 text-center">
              <div className="text-sm font-medium text-slate-500 mb-1">Days Delayed</div>
              <div className={cn("text-2xl font-bold", individualStats.daysDelayed > 0 ? "text-rose-600" : "text-emerald-600")}>
                {individualStats.daysDelayed}
              </div>
            </div>
            <div className="p-4 text-center">
              <div className="text-sm font-medium text-slate-500 mb-1">Total Sessions</div>
              <div className="text-2xl font-bold text-indigo-600">{individualStats.totalSessions}</div>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 uppercase bg-slate-50/50 border-b border-slate-100">
              <tr>
                <th className="px-6 py-4 font-semibold">Date</th>
                <th className="px-6 py-4 font-semibold">Staff</th>
                <th className="px-6 py-4 font-semibold text-center">First In</th>
                <th className="px-6 py-4 font-semibold text-center">Last Out</th>
                <th className="px-6 py-4 font-semibold text-center">Sessions</th>
                <th className="px-6 py-4 font-semibold text-center">Status</th>
                <th className="px-6 py-4 font-semibold text-right">Total Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {reportData.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-slate-400">
                    {loading ? "Loading..." : "No attendance data found for this date range."}
                  </td>
                </tr>
              ) : (
                reportData.map((row, idx) => (
                  <tr key={`${row.date}-${row.staffId}-${idx}`} className="hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-4 font-medium text-slate-900 whitespace-nowrap">
                      {format(parseISO(row.date), "MMM d, yyyy")}
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-800">{row.name}</div>
                      <div className="text-xs text-slate-400 uppercase tracking-wider">{row.role}</div>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 font-medium">
                        {row.firstIn}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-center">
                      <Badge variant="outline" className={cn("font-medium", row.lastOut === "-" ? "bg-slate-50 text-slate-400 border-slate-200" : "bg-rose-50 text-rose-700 border-rose-200")}>
                        {row.lastOut}
                      </Badge>
                    </td>
                    <td className="px-6 py-4 text-center text-slate-500">
                      {row.inOutSessions}
                    </td>
                    <td className="px-6 py-4 text-center">
                      {row.isDelayed ? (
                        <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200 gap-1.5 font-medium">
                          <AlertCircle className="w-3 h-3" />
                          Delayed
                        </Badge>
                      ) : row.firstIn !== "-" ? (
                        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 font-medium">
                          On Time
                        </Badge>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-right font-semibold text-indigo-700">
                      <div className="flex items-center justify-end gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-indigo-400" />
                        {formatHours(row.totalMinutes)}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
