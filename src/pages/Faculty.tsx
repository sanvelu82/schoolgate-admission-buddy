import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { HeartHandshake, Users, Plus, Pencil, Trash2, Bus, GraduationCap, Car } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  subscribeStaff, addStaff, updateStaff, deleteStaff,
  type StaffMember, type StaffRole,
} from "@/lib/facultyService";
import { subscribeBuses, type Bus as BusType } from "@/lib/transportService";

const ROLE_LABELS: Record<StaffRole, string> = {
  teacher: "Teacher",
  driver: "Driver",
  support: "Support Staff",
};

const emptyForm = (role: StaffRole): Omit<StaffMember, "id"> => ({
  name: "", phone: "", email: "", role,
  subject: "", assignedBusId: "", assignedBusNumber: "", isActive: true,
});

const Faculty = ({ role: activeRole }: { role?: StaffRole }) => {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [buses, setBuses] = useState<BusType[]>([]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Omit<StaffMember, "id">>(emptyForm("teacher"));
  const [loading, setLoading] = useState(false);
  const [isFetchingData, setIsFetchingData] = useState(true);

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

  const teachers = staff.filter((s) => s.role === "teacher");
  const drivers  = staff.filter((s) => s.role === "driver");
  const support  = staff.filter((s) => s.role === "support");

  // Buses not assigned to any other driver (current editing driver's bus is still shown)
  const availableBuses = buses.filter((bus) => {
    const assignedTo = drivers.find((d) => d.assignedBusId === bus.id);
    return !assignedTo || (editingId && assignedTo.id === editingId);
  });

  const openAdd = (role: StaffRole) => {
    setEditingId(null);
    setForm(emptyForm(role));
    setDialogOpen(true);
  };

  const openEdit = (member: StaffMember) => {
    setEditingId(member.id!);
    setForm({
      name: member.name,
      phone: member.phone,
      email: member.email ?? "",
      role: member.role,
      subject: member.subject ?? "",
      assignedBusId: member.assignedBusId ?? "",
      assignedBusNumber: member.assignedBusNumber ?? "",
      isActive: member.isActive,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error("Name is required"); return; }
    setLoading(true);
    try {
      const data: Omit<StaffMember, "id"> = {
        name: form.name,
        phone: form.phone,
        email: form.email,
        role: form.role,
        isActive: form.isActive,
        ...(form.role === "teacher" && { subject: form.subject }),
        ...(form.role === "driver" && {
          assignedBusId: form.assignedBusId,
          assignedBusNumber: form.assignedBusNumber,
        }),
      };
      if (editingId) {
        await updateStaff(editingId, data);
        toast.success(`${ROLE_LABELS[form.role]} updated`);
      } else {
        await addStaff(data);
        toast.success(`${ROLE_LABELS[form.role]} added`);
      }
      setDialogOpen(false);
    } catch { toast.error("Failed to save"); }
    finally { setLoading(false); }
  };

  const handleDelete = async (id: string, role: StaffRole) => {
    if (!window.confirm(`Delete this ${ROLE_LABELS[role]}? This cannot be undone.`)) return;
    try { await deleteStaff(id); toast.success("Deleted"); }
    catch { toast.error("Failed to delete"); }
  };

  const handleBusAssign = (busId: string) => {
    const bus = buses.find((b) => b.id === busId);
    setForm((p) => ({ ...p, assignedBusId: busId, assignedBusNumber: bus?.busNumber ?? "" }));
  };

  const statCards = [
    { label: "Teachers",      value: teachers.length, icon: GraduationCap, iconBg: "bg-pink-100",    iconColor: "text-pink-600" },
    { label: "Drivers",       value: drivers.length,  icon: Car,           iconBg: "bg-blue-100",    iconColor: "text-blue-600" },
    { label: "Support Staff", value: support.length,  icon: HeartHandshake,iconBg: "bg-violet-100",  iconColor: "text-violet-600" },
    { label: "Total Faculty", value: staff.length,    icon: Users,         iconBg: "bg-emerald-100", iconColor: "text-emerald-600" },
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
    { role: "teacher", title: "Teachers",              desc: "Subject teachers and class teachers", icon: GraduationCap,  color: "text-pink-500",   bg: "bg-pink-50",   members: teachers },
    { role: "driver",  title: "Drivers",               desc: "School bus and van drivers",          icon: Car,            color: "text-blue-500",   bg: "bg-blue-50",   members: drivers  },
    { role: "support", title: "Support Staff (Aunty)", desc: "Ayahs, helpers and support staff",    icon: HeartHandshake, color: "text-violet-500", bg: "bg-violet-50", members: support  },
  ];

  const visibleSections = activeRole ? sections.filter((s) => s.role === activeRole) : sections;
  const pageTitle = activeRole ? ROLE_LABELS[activeRole] + "s" : "Faculty Management";
  const pageDesc  = activeRole
    ? sections.find((s) => s.role === activeRole)?.desc ?? ""
    : "Manage teachers, drivers and support staff.";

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
                      {sec.role === "teacher" && <th className="text-left py-2 px-3 font-medium">Subject</th>}
                      {sec.role === "driver"  && <th className="text-left py-2 px-3 font-medium">Assigned Bus</th>}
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
                          <td className="py-2 px-3">{member.subject || "—"}</td>
                        )}
                        {sec.role === "driver" && (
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
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit" : "Add"} {ROLE_LABELS[form.role]}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Name *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Full name"
                />
              </div>
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="10-digit mobile"
                  maxLength={10}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label>Email <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="email@example.com"
              />
            </div>

            {/* Teacher-specific */}
            {form.role === "teacher" && (
              <div className="space-y-1">
                <Label>Subject <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input
                  value={form.subject}
                  onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                  placeholder="e.g. Mathematics"
                />
              </div>
            )}

            {/* Driver-specific: bus assignment */}
            {form.role === "driver" && (
              <div className="space-y-1">
                <Label className="flex items-center gap-1.5">
                  <Bus className="h-3.5 w-3.5 text-blue-500" /> Assign Bus
                </Label>
                <Select
                  value={form.assignedBusId || "__none__"}
                  onValueChange={(val) => {
                    if (val === "__none__") {
                      setForm((p) => ({ ...p, assignedBusId: "", assignedBusNumber: "" }));
                    } else {
                      handleBusAssign(val);
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a free bus" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— No bus —</SelectItem>
                    {availableBuses.map((b) => (
                      <SelectItem key={b.id} value={b.id!}>
                        {b.busNumber} · {b.capacity} seats · {b.isActive ? "Active" : "Inactive"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">
                  Only free buses (no driver assigned) are listed.
                </p>
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="checkbox" id="staff-active"
                checked={form.isActive}
                onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                className="rounded"
              />
              <Label htmlFor="staff-active">Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={loading}>{loading ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Faculty;

