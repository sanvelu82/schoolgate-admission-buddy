import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Bus, MapPin, Users, Route, Plus, Pencil, Trash2, Clock,
  ChevronUp, ChevronDown, LayoutDashboard, Copy,
} from "lucide-react";
import { toast } from "sonner";
import {
  subscribeBuses, subscribeStops, addBus, updateBus, deleteBus,
  addStop, updateStop, deleteStop,
  type Bus as BusType, type BusStop,
} from "@/lib/transportService";
import { subscribeStaff, type StaffMember } from "@/lib/facultyService";
import { LeafletMap } from "@/components/transport/LeafletMap";

type TransportView = "dashboard" | "buses" | "stops";

const EMPTY_BUS: Omit<BusType, "id"> = { busNumber: "", capacity: 40, isActive: true };

const EMPTY_STOP: Omit<BusStop, "id"> = {
  name: "", lat: 0, lng: 0, morningTime: "", eveningTime: "",
  landmark: "", busId: "", busNumber: "", morningOrder: 0, eveningOrder: 0, busFee: 0,
};

const Transport = () => {
  const [view, setView] = useState<TransportView>("dashboard");
  const [buses, setBuses] = useState<BusType[]>([]);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);

  // Bus dialog
  const [busDialogOpen, setBusDialogOpen] = useState(false);
  const [busForm, setBusForm] = useState<Omit<BusType, "id">>(EMPTY_BUS);
  const [editingBusId, setEditingBusId] = useState<string | null>(null);
  const [busLoading, setBusLoading] = useState(false);

  // Stop dialog
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const [stopForm, setStopForm] = useState<Omit<BusStop, "id">>(EMPTY_STOP);
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [stopLoading, setStopLoading] = useState(false);

  // Stops view state
  const [selectedBusId, setSelectedBusId] = useState<string>("");
  const [routeTab, setRouteTab] = useState<"morning" | "evening">("morning");

  useEffect(() => {
    const u1 = subscribeBuses(setBuses);
    const u2 = subscribeStops(setStops);
    const u3 = subscribeStaff(setStaff);
    return () => { u1(); u2(); u3(); };
  }, []);

  useEffect(() => {
    if (buses.length > 0 && !selectedBusId) setSelectedBusId(buses[0].id!);
  }, [buses, selectedBusId]);

  // ── Helpers ────────────────────────────────────────────────────────────────

  const getAssignedDriver = (bus: BusType): { name: string; phone: string } | null => {
    const staffDriver = staff.find((s) => s.role === "driver" && s.assignedBusId === bus.id);
    if (staffDriver) return { name: staffDriver.name, phone: staffDriver.phone };
    if (bus.driverName) return { name: bus.driverName, phone: bus.driverPhone ?? "" };
    return null;
  };

  const getBusStops = (busId: string, field: "morningOrder" | "eveningOrder") =>
    stops
      .filter((s) => s.busId === busId)
      .map((s, i) => ({ ...s, [field]: s[field] ?? i }))
      .sort((a, b) => (a[field] as number) - (b[field] as number));

  // ── Bus handlers ────────────────────────────────────────────────────────────

  const openAddBus = () => {
    setEditingBusId(null);
    setBusForm(EMPTY_BUS);
    setBusDialogOpen(true);
  };

  const openEditBus = (bus: BusType) => {
    setEditingBusId(bus.id!);
    setBusForm({ busNumber: bus.busNumber, capacity: bus.capacity, isActive: bus.isActive });
    setBusDialogOpen(true);
  };

  const handleSaveBus = async () => {
    if (!busForm.busNumber.trim()) { toast.error("Bus number is required"); return; }
    setBusLoading(true);
    try {
      if (editingBusId) {
        await updateBus(editingBusId, busForm);
        toast.success("Bus updated");
      } else {
        await addBus(busForm);
        toast.success("Bus added");
      }
      setBusDialogOpen(false);
    } catch { toast.error("Failed to save bus"); }
    finally { setBusLoading(false); }
  };

  const handleDeleteBus = async (id: string) => {
    if (!window.confirm("Delete this bus? This cannot be undone.")) return;
    try { await deleteBus(id); toast.success("Bus deleted"); }
    catch { toast.error("Failed to delete bus"); }
  };

  // ── Stop handlers ───────────────────────────────────────────────────────────

  const openAddStop = (busId?: string) => {
    setEditingStopId(null);
    const bus = buses.find((b) => b.id === busId);
    const count = busId ? stops.filter((s) => s.busId === busId).length : 0;
    setStopForm({
      ...EMPTY_STOP,
      busId: busId ?? "",
      busNumber: bus?.busNumber ?? "",
      morningOrder: count,
      eveningOrder: count,
    });
    setStopDialogOpen(true);
  };

  const openEditStop = (stop: BusStop) => {
    setEditingStopId(stop.id!);
    setStopForm({
      name: stop.name, lat: stop.lat, lng: stop.lng,
      morningTime: stop.morningTime, eveningTime: stop.eveningTime,
      landmark: stop.landmark, busId: stop.busId, busNumber: stop.busNumber,
      morningOrder: stop.morningOrder ?? 0,
      eveningOrder: stop.eveningOrder ?? 0,
      busFee: stop.busFee ?? 0,
    });
    setStopDialogOpen(true);
  };

  const handleSaveStop = async () => {
    if (!stopForm.name.trim()) { toast.error("Stop name is required"); return; }
    setStopLoading(true);
    try {
      if (editingStopId) {
        await updateStop(editingStopId, stopForm);
        toast.success("Stop updated");
      } else {
        await addStop(stopForm);
        toast.success("Stop added");
      }
      setStopDialogOpen(false);
    } catch { toast.error("Failed to save stop"); }
    finally { setStopLoading(false); }
  };

  const handleDeleteStop = async (id: string) => {
    if (!window.confirm("Delete this stop?")) return;
    try { await deleteStop(id); toast.success("Stop deleted"); }
    catch { toast.error("Failed to delete stop"); }
  };

  const handleBusSelectForStop = (busId: string) => {
    const bus = buses.find((b) => b.id === busId);
    setStopForm((prev) => ({ ...prev, busId, busNumber: bus?.busNumber ?? "" }));
  };

  // ── Reorder ─────────────────────────────────────────────────────────────────

  const moveStop = async (
    sorted: BusStop[],
    index: number,
    direction: "up" | "down",
    field: "morningOrder" | "eveningOrder",
  ) => {
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sorted.length) return;
    const a = sorted[index];
    const b = sorted[targetIndex];
    const oA = a[field] ?? index;
    const oB = b[field] ?? targetIndex;
    setStops((prev) =>
      prev.map((s) => {
        if (s.id === a.id) return { ...s, [field]: oB };
        if (s.id === b.id) return { ...s, [field]: oA };
        return s;
      }),
    );
    try {
      await Promise.all([
        updateStop(a.id!, { [field]: oB }),
        updateStop(b.id!, { [field]: oA }),
      ]);
    } catch { toast.error("Failed to reorder stops"); }
  };

  const syncEveningToMorning = async (busId: string) => {
    const morningStops = getBusStops(busId, "morningOrder");
    setStops((prev) =>
      prev.map((s) => {
        const ms = morningStops.find((m) => m.id === s.id);
        return ms ? { ...s, eveningOrder: ms.morningOrder ?? 0 } : s;
      }),
    );
    try {
      await Promise.all(morningStops.map((s, i) => updateStop(s.id!, { eveningOrder: s.morningOrder ?? i })));
      toast.success("Evening route synced to morning order");
    } catch { toast.error("Failed to sync routes"); }
  };

  // ── Stat cards ──────────────────────────────────────────────────────────────

  const statCards = [
    { label: "Total Buses", value: buses.length, icon: Bus, iconBg: "bg-blue-100", iconColor: "text-blue-600" },
    { label: "Active Buses", value: buses.filter((b) => b.isActive).length, icon: Route, iconBg: "bg-pink-100", iconColor: "text-pink-600" },
    { label: "Drivers Assigned", value: staff.filter((s) => s.role === "driver" && s.assignedBusId).length, icon: Users, iconBg: "bg-violet-100", iconColor: "text-violet-600" },
    { label: "Stops Covered", value: stops.length, icon: MapPin, iconBg: "bg-emerald-100", iconColor: "text-emerald-600" },
  ];

  // ── View: Dashboard ─────────────────────────────────────────────────────────

  const renderDashboard = () => (
    <>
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

      {buses.length === 0 ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Bus className="h-12 w-12 text-blue-200 mb-3" />
            <p className="font-medium">No buses added yet</p>
            <p className="text-sm text-muted-foreground mt-1">
              Go to{" "}
              <button className="text-primary underline-offset-2 hover:underline" onClick={() => setView("buses")}>
                Manage Buses
              </button>{" "}
              to add your first bus.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {buses.map((bus) => {
            const driver = getAssignedDriver(bus);
            const busStops = getBusStops(bus.id!, "morningOrder");
            return (
              <Card key={bus.id} className="border-0 shadow-sm">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                      <Bus className="h-4 w-4 text-blue-500" /> {bus.busNumber}
                    </CardTitle>
                    <div className="flex gap-2">
                      <Badge variant="outline" className="text-xs">{bus.capacity} seats</Badge>
                      <Badge variant={bus.isActive ? "default" : "secondary"} className="text-xs">
                        {bus.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center gap-2 text-sm">
                    <Users className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    {driver ? (
                      <span>
                        <span className="font-medium">{driver.name}</span>
                        {driver.phone && <span className="text-muted-foreground ml-2">{driver.phone}</span>}
                      </span>
                    ) : (
                      <span className="text-muted-foreground italic text-sm">No driver assigned</span>
                    )}
                  </div>
                  <Separator />
                  <div>
                    <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                      <MapPin className="h-3 w-3" /> Stops ({busStops.length})
                    </p>
                    {busStops.length === 0 ? (
                      <p className="text-xs text-muted-foreground italic">No stops configured</p>
                    ) : (
                      <div className="space-y-1.5">
                        {busStops.map((stop, i) => (
                          <div key={stop.id} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-1.5">
                              <span className="h-4 w-4 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-[10px] shrink-0">
                                {i + 1}
                              </span>
                              <span className="font-medium">{stop.name}</span>
                              {stop.landmark && <span className="text-muted-foreground">({stop.landmark})</span>}
                            </div>
                            <div className="flex gap-3 text-muted-foreground items-center">
                              {stop.busFee > 0 && (
                                <span className="font-medium text-emerald-700">₹{stop.busFee}</span>
                              )}
                              {stop.morningTime && <span>🌅 {stop.morningTime}</span>}
                              {stop.eveningTime && <span>🌇 {stop.eveningTime}</span>}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );

  // ── View: Buses ─────────────────────────────────────────────────────────────

  const renderBuses = () => (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3 flex flex-row items-center justify-between">
        <CardTitle className="text-base font-semibold flex items-center gap-2">
          <Bus className="h-4 w-4 text-blue-500" /> Bus Fleet
        </CardTitle>
        <Button size="sm" onClick={openAddBus}>
          <Plus className="h-4 w-4 mr-1" /> Add Bus
        </Button>
      </CardHeader>
      <CardContent>
        {buses.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="h-12 w-12 rounded-full bg-blue-50 flex items-center justify-center mb-3">
              <Bus className="h-6 w-6 text-blue-300" />
            </div>
            <p className="text-sm font-medium">No buses added</p>
            <p className="text-xs text-muted-foreground mt-1">Click "Add Bus" to register your first school bus.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="text-left py-2 px-3 font-medium">Bus No.</th>
                  <th className="text-left py-2 px-3 font-medium">Capacity</th>
                  <th className="text-left py-2 px-3 font-medium">Assigned Driver</th>
                  <th className="text-left py-2 px-3 font-medium">Stops</th>
                  <th className="text-left py-2 px-3 font-medium">Status</th>
                  <th className="text-right py-2 px-3 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {buses.map((bus) => {
                  const driver = getAssignedDriver(bus);
                  const busStops = stops.filter((s) => s.busId === bus.id);
                  return (
                    <tr key={bus.id} className="border-b last:border-0 hover:bg-muted/40">
                      <td className="py-2 px-3 font-medium">{bus.busNumber}</td>
                      <td className="py-2 px-3">{bus.capacity}</td>
                      <td className="py-2 px-3">
                        {driver ? driver.name : <span className="text-muted-foreground italic text-xs">Unassigned</span>}
                      </td>
                      <td className="py-2 px-3">{busStops.length}</td>
                      <td className="py-2 px-3">
                        <Badge variant={bus.isActive ? "default" : "secondary"}>
                          {bus.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditBus(bus)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-600" onClick={() => handleDeleteBus(bus.id!)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );

  // ── View: Stops ─────────────────────────────────────────────────────────────

  const renderStops = () => {
    const morningStops = selectedBusId ? getBusStops(selectedBusId, "morningOrder") : [];
    const eveningStops = selectedBusId ? getBusStops(selectedBusId, "eveningOrder") : [];
    const busForStops = buses.find((b) => b.id === selectedBusId);

    const StopRow = ({
      stop, index, total, onUp, onDown,
    }: {
      stop: BusStop; index: number; total: number;
      onUp: () => void; onDown: () => void;
    }) => (
      <div className="flex items-center gap-3 p-3 rounded-lg border bg-background hover:bg-muted/30 transition-colors">
        <div className="flex flex-col gap-0.5 shrink-0">
          <Button variant="ghost" size="icon" className="h-5 w-5" disabled={index === 0} onClick={onUp}>
            <ChevronUp className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-5 w-5" disabled={index === total - 1} onClick={onDown}>
            <ChevronDown className="h-3.5 w-3.5" />
          </Button>
        </div>
        <span className="h-6 w-6 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold shrink-0">
          {index + 1}
        </span>
        <div className="flex-1 min-w-0">
          <div className="font-medium text-sm">{stop.name}</div>
          {stop.landmark && <div className="text-xs text-muted-foreground">{stop.landmark}</div>}
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0">
          {stop.morningTime && routeTab === "morning" && (
            <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" /> {stop.morningTime}</span>
          )}
          {stop.eveningTime && routeTab === "evening" && (
            <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" /> {stop.eveningTime}</span>
          )}
        </div>
        <div className="flex gap-1 shrink-0">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditStop(stop)}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-600" onClick={() => handleDeleteStop(stop.id!)}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );

    return (
      <div className="space-y-4">
        {buses.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {buses.map((bus) => (
              <Button
                key={bus.id} size="sm"
                variant={selectedBusId === bus.id ? "default" : "outline"}
                onClick={() => setSelectedBusId(bus.id!)}
              >
                <Bus className="h-3.5 w-3.5 mr-1.5" />{bus.busNumber}
              </Button>
            ))}
          </div>
        )}

        {buses.length === 0 ? (
          <Card className="border-0 shadow-sm">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <MapPin className="h-12 w-12 text-emerald-200 mb-3" />
              <p className="font-medium">No buses available</p>
              <p className="text-sm text-muted-foreground mt-1">
                Add buses via{" "}
                <button className="text-primary underline-offset-2 hover:underline" onClick={() => setView("buses")}>
                  Manage Buses
                </button>{" "}
                first.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <MapPin className="h-4 w-4 text-emerald-500" />
                Stops — {busForStops?.busNumber ?? ""}
              </CardTitle>
              <Button size="sm" onClick={() => openAddStop(selectedBusId)}>
                <Plus className="h-4 w-4 mr-1" /> Add Stop
              </Button>
            </CardHeader>
            <CardContent>
              <Tabs value={routeTab} onValueChange={(v) => setRouteTab(v as "morning" | "evening")}>
                <TabsList>
                  <TabsTrigger value="morning">🌅 Morning Route</TabsTrigger>
                  <TabsTrigger value="evening">🌇 Evening Route</TabsTrigger>
                </TabsList>

                <TabsContent value="morning" className="mt-4">
                  {morningStops.length === 0 ? (
                    <div className="text-center py-10 text-muted-foreground text-sm">
                      No stops yet — click <strong>Add Stop</strong> to begin.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {morningStops.map((stop, i) => (
                        <StopRow
                          key={stop.id} stop={stop} index={i} total={morningStops.length}
                          onUp={() => moveStop(morningStops, i, "up", "morningOrder")}
                          onDown={() => moveStop(morningStops, i, "down", "morningOrder")}
                        />
                      ))}
                    </div>
                  )}
                </TabsContent>

                <TabsContent value="evening" className="mt-4">
                  <div className="flex justify-end mb-3">
                    <Button
                      variant="outline" size="sm" className="text-xs gap-1.5"
                      onClick={() => syncEveningToMorning(selectedBusId)}
                    >
                      <Copy className="h-3.5 w-3.5" /> Same as Morning Order
                    </Button>
                  </div>
                  {eveningStops.length === 0 ? (
                    <div className="text-center py-10 text-muted-foreground text-sm">
                      No stops yet — click <strong>Add Stop</strong> or use <strong>Same as Morning Order</strong>.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {eveningStops.map((stop, i) => (
                        <StopRow
                          key={stop.id} stop={stop} index={i} total={eveningStops.length}
                          onUp={() => moveStop(eveningStops, i, "up", "eveningOrder")}
                          onDown={() => moveStop(eveningStops, i, "down", "eveningOrder")}
                        />
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        )}
      </div>
    );
  };

  // ── Main render ─────────────────────────────────────────────────────────────

  return (
    <div className="p-8 space-y-6 w-full">
      <div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">Transport Management</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Manage school buses, routes and bus stops.</p>
      </div>

      {/* Sub-navigation */}
      <div className="flex gap-0 border-b">
        {[
          { key: "dashboard", label: "Dashboard",     icon: LayoutDashboard },
          { key: "buses",     label: "Manage Buses",  icon: Bus },
          { key: "stops",     label: "Manage Stops",  icon: MapPin },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setView(key as TransportView)}
            className={[
              "flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors",
              view === key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            ].join(" ")}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {view === "dashboard" && renderDashboard()}
      {view === "buses"     && renderBuses()}
      {view === "stops"     && renderStops()}

      {/* ── Bus Dialog ── */}
      <Dialog open={busDialogOpen} onOpenChange={setBusDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingBusId ? "Edit Bus" : "Add Bus"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label>Bus Number *</Label>
                <Input
                  value={busForm.busNumber}
                  onChange={(e) => setBusForm((p) => ({ ...p, busNumber: e.target.value }))}
                  placeholder="e.g. TN 11 B 1234"
                />
              </div>
              <div className="space-y-1">
                <Label>Capacity</Label>
                <Input
                  type="number" min={1}
                  value={busForm.capacity}
                  onChange={(e) => setBusForm((p) => ({ ...p, capacity: Number(e.target.value) }))}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox" id="bus-active"
                checked={busForm.isActive}
                onChange={(e) => setBusForm((p) => ({ ...p, isActive: e.target.checked }))}
                className="rounded"
              />
              <Label htmlFor="bus-active">Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBusDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveBus} disabled={busLoading}>{busLoading ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Stop Dialog ── */}
      <Dialog open={stopDialogOpen} onOpenChange={setStopDialogOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingStopId ? "Edit Stop" : "Add Stop"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-emerald-500" /> Location
                </Label>
                {stopForm.lat !== 0 && stopForm.lng !== 0 && (
                  <span className="text-xs bg-emerald-50 text-emerald-700 border border-emerald-200 rounded px-2 py-0.5">
                    📍 {stopForm.lat.toFixed(5)}, {stopForm.lng.toFixed(5)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Latitude</Label>
                  <Input
                    type="number" step="0.000001"
                    value={stopForm.lat || ""}
                    onChange={(e) => setStopForm((p) => ({ ...p, lat: parseFloat(e.target.value) || 0 }))}
                    placeholder="e.g. 11.016800"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Longitude</Label>
                  <Input
                    type="number" step="0.000001"
                    value={stopForm.lng || ""}
                    onChange={(e) => setStopForm((p) => ({ ...p, lng: parseFloat(e.target.value) || 0 }))}
                    placeholder="e.g. 76.955800"
                  />
                </div>
              </div>
              {stopDialogOpen && (
                <LeafletMap
                  lat={stopForm.lat} lng={stopForm.lng}
                  onChange={(lat, lng) => setStopForm((p) => ({ ...p, lat, lng }))}
                />
              )}
            </div>

            <Separator />

            <div className="space-y-1">
              <Label>Stop Name *</Label>
              <Input
                value={stopForm.name}
                onChange={(e) => setStopForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Gandhi Nagar Junction"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-amber-500" /> Morning Pickup
                </Label>
                <Input
                  type="time" value={stopForm.morningTime}
                  onChange={(e) => setStopForm((p) => ({ ...p, morningTime: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" /> Evening Drop
                </Label>
                <Input
                  type="time" value={stopForm.eveningTime}
                  onChange={(e) => setStopForm((p) => ({ ...p, eveningTime: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Landmark <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input
                  value={stopForm.landmark}
                  onChange={(e) => setStopForm((p) => ({ ...p, landmark: e.target.value }))}
                  placeholder="Near landmark"
                />
              </div>
              <div className="space-y-1">
                <Label>Assign Bus</Label>
                <Select value={stopForm.busId} onValueChange={handleBusSelectForStop}>
                  <SelectTrigger><SelectValue placeholder="Select bus" /></SelectTrigger>
                  <SelectContent>
                    {buses.map((b) => (
                      <SelectItem key={b.id} value={b.id!}>{b.busNumber}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="flex items-center gap-1">
                  <span className="text-emerald-600 font-semibold text-sm">₹</span> Bus Fee (per year)
                </Label>
                <Input
                  type="number" min={0}
                  value={stopForm.busFee || ""}
                  onChange={(e) => setStopForm((p) => ({ ...p, busFee: Number(e.target.value) || 0 }))}
                  placeholder="e.g. 800"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStopDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveStop} disabled={stopLoading}>{stopLoading ? "Saving…" : "Save Stop"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Transport;
