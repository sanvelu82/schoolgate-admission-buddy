import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { PrintStaffIdCardModal } from "@/components/id-cards/PrintStaffIdCardModal";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Plus, Pencil, Trash2, Bus, ShieldAlert, Car, Printer } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  subscribeStaff, deleteStaff,
  type StaffMember, type StaffRole,
} from "@/lib/facultyService";
import { subscribeBuses, type Bus as BusType } from "@/lib/transportService";

const ROLE_LABELS: Record<StaffRole, string> = {
  principal: "Principal",
  teacher: "Teacher",
  driver: "Driver",
  support: "Support Staff",
  transport_admin: "Transport Admin",
};

export const TransportStaff = () => {
  const navigate = useNavigate();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [buses, setBuses] = useState<BusType[]>([]);
  const [isFetchingData, setIsFetchingData] = useState(true);

  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [printStaff, setPrintStaff] = useState<StaffMember | null>(null);

  useEffect(() => {
    let u1_done = false;
    let u2_done = false;
    const checkDone = () => { if (u1_done && u2_done) setIsFetchingData(false); };
    
    const u1 = subscribeStaff((data) => {
      setStaff(data);
      u1_done = true;
      checkDone();
    });
    
    const u2 = subscribeBuses((data) => {
      setBuses(data);
      u2_done = true;
      checkDone();
    });
    
    return () => { u1(); u2(); };
  }, []);

  const drivers = staff.filter((s) => s.role === "driver");
  const transportAdmins = staff.filter((s) => s.role === "transport_admin");

  const openAdd = () => {
    navigate("/staff/new?role=driver");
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

  const renderSection = (title: string, desc: string, icon: any, color: string, bg: string, members: StaffMember[], role: StaffRole) => (
    <Card key={role} className="border-0 shadow-sm">
      <CardHeader className="pb-3 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            {icon && (() => {
              const IconComponent = icon;
              return <IconComponent className={`h-4 w-4 ${color}`} />;
            })()}
            {title}
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
        </div>
      </CardHeader>
      <CardContent>
        {isFetchingData ? (
          <div className="space-y-3">
            <Skeleton className="h-10 w-full rounded-md" />
            <Skeleton className="h-10 w-full rounded-md" />
          </div>
        ) : members.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <div className={`h-12 w-12 rounded-full ${bg} flex items-center justify-center mb-3`}>
              {icon && (() => {
                const IconComponent = icon;
                return <IconComponent className={`h-6 w-6 ${color} opacity-40`} />;
              })()}
            </div>
            <p className="text-sm font-medium text-foreground">No records yet</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="text-left py-2 px-3 font-medium">ID</th>
                  <th className="text-left py-2 px-3 font-medium">Name</th>
                  <th className="text-left py-2 px-3 font-medium">Phone</th>
                  {role === "driver" && <th className="text-left py-2 px-3 font-medium">Assigned Bus</th>}
                  <th className="text-left py-2 px-3 font-medium">Status</th>
                  <th className="text-right py-2 px-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id} className="border-b last:border-0 hover:bg-muted/40">
                    <td className="py-2 px-3 font-medium text-xs font-mono">{member.staffId || "—"}</td>
                    <td className="py-2 px-3 font-medium">{member.name}</td>
                    <td className="py-2 px-3">{member.phone || "—"}</td>
                    {role === "driver" && (
                      <td className="py-2 px-3">
                        {member.assignedBusNumber ? (
                          <span className="flex items-center gap-1.5">
                            <Bus className="h-3.5 w-3.5 text-blue-500" />
                            {member.assignedBusNumber}
                          </span>
                        ) : (
                          <span className="text-muted-foreground italic text-xs">No bus assigned</span>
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
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-foreground">Transport Department Staff</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Manage Drivers and Transport Administrators.</p>
        </div>
        <Button onClick={openAdd}>
          <Plus className="h-4 w-4 mr-2" /> Add Staff
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-4 px-5">
            <div className={`h-10 w-10 rounded-xl bg-orange-100 flex items-center justify-center mb-3`}>
              <ShieldAlert className={`h-5 w-5 text-orange-600`} />
            </div>
            <div className="text-2xl font-bold text-foreground">{transportAdmins.length}</div>
            <p className="text-sm text-muted-foreground mt-0.5">Transport Admins</p>
          </CardContent>
        </Card>
        <Card className="border-0 shadow-sm">
          <CardContent className="pt-5 pb-4 px-5">
            <div className={`h-10 w-10 rounded-xl bg-blue-100 flex items-center justify-center mb-3`}>
              <Car className={`h-5 w-5 text-blue-600`} />
            </div>
            <div className="text-2xl font-bold text-foreground">{drivers.length}</div>
            <p className="text-sm text-muted-foreground mt-0.5">Drivers</p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        {renderSection("Transport Administrators", "Manage overall transport and view live tracking", ShieldAlert, "text-orange-500", "bg-orange-50", transportAdmins, "transport_admin")}
        {renderSection("Drivers", "School bus and van drivers", Car, "text-blue-500", "bg-blue-50", drivers, "driver")}
      </div>
      <PrintStaffIdCardModal 
        open={printModalOpen} 
        onOpenChange={setPrintModalOpen} 
        staff={printStaff} 
      />
    </div>
  );
};
