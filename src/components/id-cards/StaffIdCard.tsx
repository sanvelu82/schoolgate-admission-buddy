import { Phone, Briefcase } from "lucide-react";
import type { StaffMember } from "@/lib/facultyService";

interface StaffIdCardProps {
  staff: StaffMember;
  schoolName?: string;
  schoolAddress?: string;
}

const ROLE_LABELS: Record<string, string> = {
  teacher: "Teacher",
  driver: "Driver",
  support: "Support Staff",
  transport_admin: "Transport Admin",
};

export const StaffIdCard = ({ staff, schoolName = "SchoolGate Academy", schoolAddress = "123 Education Hub, Knowledge City" }: StaffIdCardProps) => {
  return (
    <div className="w-[5.4cm] h-[8.6cm] bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden relative font-sans flex flex-col justify-between print:shadow-none print:border-gray-300">
      {/* Header / Header background */}
      <div className="bg-indigo-600 text-white text-center py-2 px-1 relative z-10">
        <h2 className="text-[10px] font-bold tracking-wider leading-tight uppercase">{schoolName}</h2>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col items-center pt-4 px-3 text-center relative z-10">
        <div className="w-[2cm] h-[2.2cm] bg-slate-100 rounded-md overflow-hidden border border-slate-300 mb-2 shadow-sm">
          {staff.photo ? (
            <img src={staff.photo} alt={staff.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-300">
              No Photo
            </div>
          )}
        </div>

        <h3 className="font-bold text-slate-900 text-[13px] leading-tight mb-1">{staff.name}</h3>
        
        <div className="bg-indigo-50 text-indigo-700 border border-indigo-100 rounded text-[9px] font-bold px-2 py-0.5 mb-2 uppercase tracking-wide">
          {ROLE_LABELS[staff.role] || "Staff"}
        </div>

        <div className="w-full space-y-1 text-left mt-1 pl-1">
          <div className="text-[9px] flex gap-1">
            <span className="text-slate-500 font-semibold w-12 shrink-0">Staff ID:</span>
            <span className="font-bold text-slate-800">{staff.staffId || "—"}</span>
          </div>
          <div className="text-[9px] flex gap-1 items-start">
            <span className="text-slate-500 font-semibold w-12 shrink-0">Mobile:</span>
            <span className="text-slate-800 font-medium">{staff.phone}</span>
          </div>
          {staff.role === "teacher" && staff.subject && (
            <div className="text-[9px] flex gap-1 items-start">
              <span className="text-slate-500 font-semibold w-12 shrink-0">Subject:</span>
              <span className="text-slate-800 font-medium truncate">{staff.subject}</span>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="bg-slate-50 border-t border-slate-200 p-2 text-center relative z-10 mt-auto">
        <p className="text-[7px] text-slate-500 font-medium leading-tight">
          {schoolAddress}
        </p>
      </div>
      
      {/* Background Watermark/Pattern (optional) */}
      <div className="absolute inset-0 opacity-[0.02] pointer-events-none z-0 overflow-hidden flex items-center justify-center">
        <Briefcase className="w-32 h-32" />
      </div>
    </div>
  );
};
