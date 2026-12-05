import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { PrintStaffIdCardModal } from "@/components/id-cards/PrintStaffIdCardModal";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Pencil, Trash2, Bus, ShieldAlert, Car, Printer } from "lucide-react";
import { Th, StatusPill, Chip, Avatar, EmptyMessage } from "@/components/transport/TransportUI";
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

  const renderSection = (title: string, desc: string, Icon: typeof Car, members: StaffMember[], role: StaffRole) => (
    <Card key={role} className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <Icon className="h-4 w-4 text-primary" /> {title}
          <span className="text-sm font-normal text-muted-foreground">({members.length})</span>
        </CardTitle>
        <CardDescription>{desc}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="overflow-hidden rounded-xl border border-border">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/50">
                <tr>
                  <Th>Name</Th>
                  <Th>Phone</Th>
                  {role === "driver" && <Th>Assigned Bus</Th>}
                  <Th>Status</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {isFetchingData ? (
                  [0, 1].map((i) => (
                    <tr key={i}><td colSpan={5} className="px-4 py-4"><Skeleton className="h-10 w-full rounded-xl" /></td></tr>
                  ))
                ) : members.length === 0 ? (
                  <tr><td colSpan={5}><EmptyMessage icon={Icon} title="No records yet" /></td></tr>
                ) : members.map((member, idx) => (
                  <tr key={member.id} className="transition-colors hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={member.name} photo={member.photo} index={idx} />
                        <div>
                          <p className="font-semibold leading-tight text-foreground">{member.name}</p>
                          <p className="mt-0.5 font-mono text-xs leading-tight text-muted-foreground">{member.staffId || "—"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-foreground">{member.phone || "—"}</td>
                    {role === "driver" && (
                      <td className="px-4 py-3">
                        {member.assignedBusNumber
                          ? <Chip tone="blue" icon={Bus}>{member.assignedBusNumber}</Chip>
                          : <span className="text-xs italic text-muted-foreground">No bus assigned</span>}
                      </td>
                    )}
                    <td className="px-4 py-3"><StatusPill active={member.isActive} /></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="outline" size="icon"
                          className="h-8 w-8 border-blue-300 text-blue-600 hover:bg-blue-50 dark:border-blue-500/30 dark:hover:bg-blue-500/10"
                          title="Print ID card" aria-label="Print ID card"
                          onClick={() => openPrint(member)}
                        >
                          <Printer className="h-4 w-4" />
                        </Button>
                        <Button variant="outline" size="icon" className="h-8 w-8" title="Edit" aria-label="Edit" onClick={() => openEdit(member)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline" size="icon"
                          className="h-8 w-8 border-red-200 text-red-500 hover:bg-red-50 hover:text-red-600 dark:border-red-500/30 dark:hover:bg-red-500/10"
                          title="Delete" aria-label="Delete"
                          onClick={() => handleDelete(member.id!, member.role)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </CardContent>
    </Card>
  );

  const driversWithBus = drivers.filter((d) => d.assignedBusId).length;
  const statCards = [
    { label: "Drivers", value: drivers.length, sub: `${driversWithBus} with a bus`, icon: Car, iconBg: "bg-blue-100 dark:bg-blue-500/15", iconColor: "text-blue-600" },
    { label: "Transport Admins", value: transportAdmins.length, sub: "Manage routes and live tracking", icon: ShieldAlert, iconBg: "bg-orange-100 dark:bg-orange-500/15", iconColor: "text-orange-600" },
    { label: "Buses", value: buses.length, sub: `${Math.max(0, buses.length - driversWithBus)} without a driver`, icon: Bus, iconBg: "bg-violet-100 dark:bg-violet-500/15", iconColor: "text-violet-600" },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {statCards.map((s) => (
          <Card key={s.label} className="border-0 shadow-sm">
            <CardContent className="px-5 pb-4 pt-5">
              <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${s.iconBg}`}>
                <s.icon className={`h-5 w-5 ${s.iconColor}`} />
              </div>
              <div className="text-2xl font-bold text-foreground">{isFetchingData ? "—" : s.value}</div>
              <p className="mt-0.5 text-sm font-medium text-foreground">{s.label}</p>
              <p className="text-xs text-muted-foreground">{s.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {renderSection("Drivers", "School bus and van drivers", Car, drivers, "driver")}
      {renderSection("Transport Administrators", "Manage overall transport and view live tracking", ShieldAlert, transportAdmins, "transport_admin")}
      <PrintStaffIdCardModal 
        open={printModalOpen} 
        onOpenChange={setPrintModalOpen} 
        staff={printStaff} 
      />
    </div>
  );
};
