import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { PrintStaffIdCardModal } from "@/components/id-cards/PrintStaffIdCardModal";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { HeartHandshake, Users, Plus, Pencil, Trash2, BookOpen, Printer, GraduationCap, Bus } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  subscribeStaff, addStaff, updateStaff, deleteStaff,
  type StaffMember, type StaffRole,
} from "@/lib/facultyService";
import { subscribeBuses, subscribeStops, type Bus as BusType, type BusStop } from "@/lib/transportService";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { Check, ChevronsUpDown } from "lucide-react";

const ROLE_LABELS: Record<StaffRole, string> = {
  principal: "Principal",
  teacher: "Teacher",
  driver: "Driver",
  support: "Support Staff",
  transport_admin: "Transport Admin",
};

// Removed emptyForm and unused ROLE_LABELS

const Faculty = ({ role: activeRole }: { role?: StaffRole }) => {
  const navigate = useNavigate();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [isFetchingData, setIsFetchingData] = useState(true);
  
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printStaff, setPrintStaff] = useState<StaffMember | null>(null);

  useEffect(() => {
    const u1 = subscribeStaff((data) => {
      setStaff(data);
      setIsFetchingData(false);
    });
    return () => u1();
  }, []);

  const principals = staff.filter((s) => s.role === "principal");
  const teachers = staff.filter((s) => s.role === "teacher");
  const support  = staff.filter((s) => s.role === "support");

  const openAdd = (role: StaffRole) => {
    navigate(`/staff/new?role=${role}`);
  };

  const openEdit = (member: StaffMember) => {
    navigate(`/staff/edit/${member.id}`);
  };

  const openPrint = (member: StaffMember) => {
    setPrintStaff(member);
    setPrintModalOpen(true);
  };

  const handleDelete = async (id: string, role: StaffRole) => {
    if (!window.confirm(`Delete this ${ROLE_LABELS[role]}? This cannot be undone.`)) return;
    try { await deleteStaff(id); toast.success("Deleted"); }
    catch { toast.error("Failed to delete"); }
  };

  const statCards = [
    { label: "Teachers",      value: teachers.length, icon: GraduationCap, iconBg: "bg-pink-100",    iconColor: "text-pink-600" },
    { label: "Support Staff", value: support.length,  icon: HeartHandshake,iconBg: "bg-violet-100",  iconColor: "text-violet-600" },
    { label: "Total Faculty", value: principals.length + teachers.length + support.length,    icon: Users,         iconBg: "bg-emerald-100", iconColor: "text-emerald-600" },
  ];

  const sections: {
    role: StaffRole;
    title: string;
    desc: string;
    icon: React.ElementType;
    color: string;
    bg: string;
    members: StaffMember[];
  }[] = [
    { role: "principal", title: "Principal", desc: "School Principal and Head of Institution", icon: Users, color: "text-blue-500", bg: "bg-blue-50", members: principals },
    { role: "teacher", title: "Teachers",              desc: "Subject teachers and class teachers", icon: GraduationCap,  color: "text-pink-500",   bg: "bg-pink-50",   members: teachers },
    { role: "support", title: "Support Staff (Aunty)", desc: "Ayahs, helpers and support staff",    icon: HeartHandshake, color: "text-violet-500", bg: "bg-violet-50", members: support  },
  ];

  const visibleSections = activeRole ? sections.filter((s) => s.role === activeRole) : sections.filter(s => s.role !== "driver");
  const pageTitle = activeRole ? ROLE_LABELS[activeRole] + "s" : "Faculty Management";
  const pageDesc  = activeRole
    ? sections.find((s) => s.role === activeRole)?.desc ?? ""
    : "Manage teachers and support staff.";

  return (
    <div className="p-8 space-y-6 w-full">
      <div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">{pageTitle}</h1>
        <p className="text-sm text-muted-foreground mt-0.5">{pageDesc}</p>
      </div>

      {/* Stats — only on overview */}
      {!activeRole && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {statCards.map((s) => (
            <Card key={s.label} className="border-0 shadow-sm">
              <CardContent className="pt-5 pb-4 px-5">
                <div className={`h-10 w-10 rounded-xl ${s.iconBg} flex items-center justify-center mb-3`}>
                  <s.icon className={`h-5 w-5 ${s.iconColor}`} />
                </div>
                <div className="text-2xl font-bold text-foreground">{s.value}</div>
                <p className="text-sm text-muted-foreground mt-0.5">{s.label}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Role sections */}
      {visibleSections.map((sec) => (
        <Card key={sec.role} className="border-0 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <sec.icon className={`h-4 w-4 ${sec.color}`} />
                {sec.title}
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {sec.role === "principal" && "School Principal and Head of Institution"}
                {sec.role === "teacher" && "Subject teachers and class teachers"}
                {sec.role === "driver"  && "School bus and van drivers"}
                {sec.role === "support" && "Ayahs, helpers and support staff"}
              </p>
            </div>
            <Button size="sm" onClick={() => openAdd(sec.role)}>
              <Plus className="h-4 w-4 mr-1" /> Add {ROLE_LABELS[sec.role]}
            </Button>
          </CardHeader>
          <CardContent>
            {isFetchingData ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-full rounded-md" />
                <Skeleton className="h-10 w-full rounded-md" />
                <Skeleton className="h-10 w-full rounded-md" />
              </div>
            ) : sec.members.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <div className={`h-12 w-12 rounded-full ${sec.bg} flex items-center justify-center mb-3`}>
                  <sec.icon className={`h-6 w-6 ${sec.color} opacity-40`} />
                </div>
                <p className="text-sm font-medium text-foreground">No records yet</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Click "Add {ROLE_LABELS[sec.role]}" to get started.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-xs text-muted-foreground">
                      <th className="text-left py-2 px-3 font-medium">Name</th>
                      <th className="text-left py-2 px-3 font-medium">Phone</th>
                      {sec.role === "teacher" && <th className="text-left py-2 px-3 font-medium">Subject & Classes</th>}
                      {sec.role === "teacher" && <th className="text-left py-2 px-3 font-medium">Transport</th>}
                      <th className="text-left py-2 px-3 font-medium">Status</th>
                      <th className="text-right py-2 px-3 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sec.members.map((member) => (
                      <tr key={member.id} className="border-b last:border-0 hover:bg-muted/40">
                        <td className="py-2 px-3 font-medium">{member.name}</td>
                        <td className="py-2 px-3">{member.phone || "—"}</td>
                        {sec.role === "teacher" && (
                          <td className="py-2 px-3">
                            <div className="flex flex-col gap-1">
                              <span className="font-medium">{member.subject || "—"}</span>
                              {member.classes && member.classes.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {member.classes.map(c => (
                                    <Badge key={c} variant="outline" className="text-[10px] py-0 font-normal leading-4">{c}</Badge>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                        )}
                        {sec.role === "teacher" && (
                          <td className="py-2 px-3">
                            {member.needsTransport ? (
                              <span className="flex items-center gap-1.5">
                                <Bus className="h-3.5 w-3.5 text-blue-500" />
                                {member.assignedBusNumber || "Unassigned"}
                              </span>
                            ) : (
                              <span className="text-muted-foreground italic text-xs">No transport</span>
                            )}
                          </td>
                        )}
                        <td className="py-2 px-3">
                          <Badge variant={member.isActive ? "default" : "secondary"}>
                            {member.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50" onClick={() => openPrint(member)}>
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(member)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost" size="icon"
                            className="h-7 w-7 text-red-500 hover:text-red-600"
                            onClick={() => handleDelete(member.id!, member.role)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ))}

      {/* ── Add / Edit Dialog ── */}
      <PrintStaffIdCardModal 
        open={printModalOpen} 
        onOpenChange={setPrintModalOpen} 
        staff={printStaff} 
      />
    </div>
  );
};

export default Faculty;

