import { useState, useEffect, Fragment } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  Bus, MapPin, Users, Route as RouteIcon, Plus, Pencil, Trash2, Clock,
  LayoutDashboard, ChevronsUpDown, Check,
} from "lucide-react";
import { toast } from "sonner";
import {
  subscribeBuses, subscribeStops, addBus, updateBus, deleteBus,
  addStop, updateStop, deleteStop,
  subscribeBusStopAssignments, addBusStopAssignment, updateBusStopAssignment, deleteBusStopAssignment,
  subscribeRoutes, addRoute, updateRoute, deleteRoute,
  type Bus as BusType, type BusStop, type Route, type BusStopAssignment, type RouteCheckpoint,
} from "@/lib/transportService";
import { subscribeStaff, type StaffMember } from "@/lib/facultyService";
import { LeafletMap } from "@/components/transport/LeafletMap";
import { RouteMap, type RouteStop } from "@/components/transport/RouteMap";
import { cn } from "@/lib/utils";

type TransportView = "dashboard" | "buses" | "stops" | "routes";

const EMPTY_BUS: Omit<BusType, "id"> = { busNumber: "", capacity: 40, isActive: true };

const EMPTY_STOP: Omit<BusStop, "id"> = {
  name: "", lat: 12.326523, lng: 78.045588, morningTime: "", eveningTime: "",
  landmark: "", busId: "", busNumber: "", morningOrder: 0, eveningOrder: 0, busFee: 0,
};

const EMPTY_ROUTE: Omit<Route, "id"> = {
  busId: "", busNumber: "", routeName: "", stopIds: [], uTurnStopIds: [], checkpoints: [], loopToStart: false, departureTime: "07:00", tripType: "morning", isActive: true,
};

const Transport = () => {
  const [view, setView] = useState<TransportView>("dashboard");
  const [buses, setBuses] = useState<BusType[]>([]);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [assignments, setAssignments] = useState<BusStopAssignment[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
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

  // Assign stop dialog (bus-level assignment)
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [assignBusId, setAssignBusId] = useState<string>("");
  const [assignStopId, setAssignStopId] = useState<string>("");
  const [assignMorningTime, setAssignMorningTime] = useState("");
  const [assignEveningTime, setAssignEveningTime] = useState("");
  const [assignLoading, setAssignLoading] = useState(false);
  const [assignStopPickerOpen, setAssignStopPickerOpen] = useState(false);
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);

  const [expandedBusId, setExpandedBusId] = useState<string | null>(null);

  // Route dialog
  const [routeDialogOpen, setRouteDialogOpen] = useState(false);
  const [routeForm, setRouteForm] = useState<Omit<Route, "id">>(EMPTY_ROUTE);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeStopPickerOpen, setRouteStopPickerOpen] = useState(false);
  const [pendingCheckpointPair, setPendingCheckpointPair] = useState<{ fromStopId: string; toStopId: string } | null>(null);

  useEffect(() => {
    const u1 = subscribeBuses(setBuses);
    const u2 = subscribeStops(setStops);
    const u3 = subscribeBusStopAssignments(setAssignments);
    const u4 = subscribeRoutes(setRoutes);
    const u5 = subscribeStaff(setStaff);
    return () => { u1(); u2(); u3(); u4(); u5(); };
  }, []);

  // ── Helpers ────────────────────────────────────────────────────────────────

  const getAssignedDriver = (bus: BusType): { name: string; phone: string } | null => {
    const staffDriver = staff.find((s) => s.role === "driver" && s.assignedBusId === bus.id);
    if (staffDriver) return { name: staffDriver.name, phone: staffDriver.phone };
    if (bus.driverName) return { name: bus.driverName, phone: bus.driverPhone ?? "" };
    return null;
  };

  const getBusStops = (busId: string, field: "morningOrder" | "eveningOrder") =>
    assignments
      .filter((a) => a.busId === busId)
      .map((a, i) => {
        const stop = stops.find((s) => s.id === a.stopId);
        return stop
          ? {
            ...stop,
            morningTime: a.morningTime,
            eveningTime: a.eveningTime,
            busFee: stop.busFee,
            morningOrder: a.morningOrder ?? i,
            eveningOrder: a.eveningOrder ?? i,
          }
          : null;
      })
          .filter((s): s is Exclude<typeof s, null> => s !== null)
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

  const openAddStop = () => {
    setEditingStopId(null);
    setStopForm({
      ...EMPTY_STOP,
      busId: "",
      busNumber: "",
      morningTime: "",
      eveningTime: "",
      morningOrder: 0,
      eveningOrder: 0,
      busFee: 0,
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

  const openAssignStop = (busId: string) => {
    setEditingAssignmentId(null);
    setAssignBusId(busId);
    setAssignStopId("");
    setAssignMorningTime("");
    setAssignEveningTime("");
    setAssignStopPickerOpen(false);
    setAssignDialogOpen(true);
  };

  const openEditAssignment = (assignment: BusStopAssignment) => {
    setEditingAssignmentId(assignment.id!);
    setAssignBusId(assignment.busId);
    setAssignStopId(assignment.stopId);
    setAssignMorningTime(assignment.morningTime || "");
    setAssignEveningTime(assignment.eveningTime || "");
    setAssignStopPickerOpen(false);
    setAssignDialogOpen(true);
  };

  const handleUnassignStop = async (assignmentId: string) => {
    if (!window.confirm("Remove this stop from bus?")) return;
    try {
      await deleteBusStopAssignment(assignmentId);
      toast.success("Stop unassigned");
    } catch {
      toast.error("Failed to unassign stop");
    }
  };

  const handleAssignStopToBus = async () => {
    if (!assignBusId) { toast.error("Bus is required"); return; }
    if (!assignStopId) { toast.error("Select a stop"); return; }

    const bus = buses.find((b) => b.id === assignBusId);
    if (!bus) { toast.error("Invalid bus selected"); return; }

    const existingCount = assignments.filter((a) => a.busId === assignBusId).length;
    const existingAssignment = assignments.find((a) => a.busId === assignBusId && a.stopId === assignStopId);

    setAssignLoading(true);
    try {
      if (editingAssignmentId) {
        await updateBusStopAssignment(editingAssignmentId, {
          morningTime: assignMorningTime,
          eveningTime: assignEveningTime,
        });
      } else if (existingAssignment?.id) {
        await updateBusStopAssignment(existingAssignment.id, {
          morningTime: assignMorningTime,
          eveningTime: assignEveningTime,
        });
      } else {
        await addBusStopAssignment({
          busId: assignBusId,
          busNumber: bus.busNumber,
          stopId: assignStopId,
          morningTime: assignMorningTime,
          eveningTime: assignEveningTime,
          morningOrder: existingCount,
          eveningOrder: existingCount,
        });
      }
      toast.success("Stop assigned to bus");
      setEditingAssignmentId(null);
      setAssignDialogOpen(false);
    } catch {
      toast.error("Failed to assign stop");
    } finally {
      setAssignLoading(false);
    }
  };

  // ── Route handlers ──────────────────────────────────────────────────────────

  const openAddRoute = () => {
    setEditingRouteId(null);
    setRouteForm(EMPTY_ROUTE);
    setPendingCheckpointPair(null);
    setRouteDialogOpen(true);
  };

  const openEditRoute = (route: Route) => {
    setEditingRouteId(route.id!);
    setRouteForm({
      busId: route.busId,
      busNumber: route.busNumber,
      routeName: route.routeName,
      stopIds: route.stopIds,
      uTurnStopIds: route.uTurnStopIds || [],
      checkpoints: sanitizeCheckpoints(route.stopIds, route.checkpoints || []),
      loopToStart: route.loopToStart || false,
      departureTime: route.departureTime,
      tripType: route.tripType,
      isActive: route.isActive,
    });
    setPendingCheckpointPair(null);
    setRouteDialogOpen(true);
  };

  const handleSaveRoute = async () => {
    if (!routeForm.busId.trim()) { toast.error("Bus is required"); return; }
    if (!routeForm.routeName.trim()) { toast.error("Route name is required"); return; }
    if (routeForm.stopIds.length === 0) { toast.error("Select at least one stop"); return; }
    setRouteLoading(true);
    const payload: Omit<Route, "id"> = {
      ...routeForm,
      checkpoints: sanitizeCheckpoints(routeForm.stopIds, routeForm.checkpoints || []),
    };
    try {
      if (editingRouteId) {
        await updateRoute(editingRouteId, payload);
        toast.success("Route updated");
      } else {
        await addRoute(payload);
        toast.success("Route created");
      }
      setRouteDialogOpen(false);
      setPendingCheckpointPair(null);
    } catch { toast.error("Failed to save route"); }
    finally { setRouteLoading(false); }
  };

  const handleDeleteRoute = async (id: string) => {
    if (!window.confirm("Delete this route?")) return;
    try { await deleteRoute(id); toast.success("Route deleted"); }
    catch { toast.error("Failed to delete route"); }
  };

  const handleBusSelectForRoute = (busId: string) => {
    const bus = buses.find((b) => b.id === busId);
    setRouteForm((prev) => ({ ...prev, busId, busNumber: bus?.busNumber ?? "" }));
  };

  const getRouteAssignableStops = () => (
    assignments
      .filter((a) => a.busId === routeForm.busId)
      .sort((a, b) => (a.morningOrder ?? 0) - (b.morningOrder ?? 0))
      .map((assignment) => {
        const stop = stops.find((s) => s.id === assignment.stopId);
        return stop
          ? {
            stop,
            assignment,
          }
          : null;
      })
      .filter((entry): entry is { stop: BusStop; assignment: BusStopAssignment } => Boolean(entry))
  );

  const addStopToRoute = (stopId: string) => {
    setRouteForm((prev) => {
      if (prev.stopIds.includes(stopId)) return prev;
      return { ...prev, stopIds: [...prev.stopIds, stopId] };
    });
  };

  const isAdjacentPair = (stopIds: string[], fromStopId: string, toStopId: string) => {
    for (let i = 0; i < stopIds.length - 1; i += 1) {
      if (stopIds[i] === fromStopId && stopIds[i + 1] === toStopId) return true;
    }
    return false;
  };

  const sanitizeCheckpoints = (stopIds: string[], checkpoints: RouteCheckpoint[] = []) => (
    checkpoints.filter((cp) => isAdjacentPair(stopIds, cp.fromStopId, cp.toStopId))
  );

  const startCheckpointPick = (fromStopId: string, toStopId: string) => {
    if (!isAdjacentPair(routeForm.stopIds, fromStopId, toStopId)) {
      toast.error("Checkpoint must be between adjacent stops");
      return;
    }
    setPendingCheckpointPair({ fromStopId, toStopId });
  };

  const addCheckpointAt = (lat: number, lng: number) => {
    if (!pendingCheckpointPair) return;
    const checkpoint: RouteCheckpoint = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      fromStopId: pendingCheckpointPair.fromStopId,
      toStopId: pendingCheckpointPair.toStopId,
      lat: parseFloat(lat.toFixed(6)),
      lng: parseFloat(lng.toFixed(6)),
    };
    setRouteForm((prev) => ({
      ...prev,
      checkpoints: [...(prev.checkpoints || []), checkpoint],
    }));
    setPendingCheckpointPair(null);
  };

  const removeCheckpoint = (id: string) => {
    setRouteForm((prev) => ({
      ...prev,
      checkpoints: (prev.checkpoints || []).filter((cp) => cp.id !== id),
    }));
  };

  const removeStopFromRoute = (index: number) => {
    setRouteForm((prev) => ({
      ...prev,
      stopIds: prev.stopIds.filter((_, i) => i !== index),
      uTurnStopIds: (prev.uTurnStopIds || []).filter((id) => id !== prev.stopIds[index]),
      checkpoints: sanitizeCheckpoints(prev.stopIds.filter((_, i) => i !== index), prev.checkpoints || []),
    }));
  };

  const moveRouteStop = (index: number, direction: "up" | "down") => {
    setRouteForm((prev) => {
      const target = direction === "up" ? index - 1 : index + 1;
      if (target < 0 || target >= prev.stopIds.length) return prev;
      const next = [...prev.stopIds];
      [next[index], next[target]] = [next[target], next[index]];
      return {
        ...prev,
        stopIds: next,
        checkpoints: sanitizeCheckpoints(next, prev.checkpoints || []),
      };
    });
  };

  const addUTurnAfter = (index: number) => {
    setRouteForm((prev) => {
      const stopId = prev.stopIds[index];
      if (!stopId) return prev;
      const set = new Set(prev.uTurnStopIds || []);
      if (set.has(stopId)) set.delete(stopId);
      else set.add(stopId);
      return { ...prev, uTurnStopIds: Array.from(set) };
    });
  };

  const isUTurnIndex = (index: number) => {
    const current = routeForm.stopIds[index];
    return !!current && (routeForm.uTurnStopIds || []).includes(current);
  };

  const handleMoveRouteStop = async (stopId: string, lat: number, lng: number) => {
    const previousStop = stops.find((s) => s.id === stopId);
    if (!previousStop) return;

    // Optimistic update so route redraws immediately as marker is moved.
    setStops((prev) => prev.map((s) => (s.id === stopId ? { ...s, lat, lng } : s)));
    try {
      await updateStop(stopId, { lat, lng });
    } catch {
      // Revert local position if DB update fails.
      setStops((prev) => prev.map((s) => (
        s.id === stopId ? { ...s, lat: previousStop.lat, lng: previousStop.lng } : s
      )));
      toast.error("Failed to update stop location");
    }
  };

  const getComparisonRoutesForMap = (): Array<{ stops: RouteStop[]; uTurnStopIds?: string[]; loopToStart?: boolean; checkpoints?: RouteCheckpoint[] }> => (
    routes
      .filter((r) => r.id !== editingRouteId)
      .map((r) => ({
        stops: r.stopIds
          .map((stopId, idx) => {
            const s = stops.find((stop) => stop.id === stopId);
            if (!s) return null;
            const assignment = assignments.find((a) => a.busId === r.busId && a.stopId === s.id);
            return {
              id: `${r.id}-${s.id}-${idx}`,
              name: s.name,
              lat: s.lat,
              lng: s.lng,
              time: r.tripType === "morning"
                ? (assignment?.morningTime || "--:--")
                : r.tripType === "evening"
                  ? (assignment?.eveningTime || "--:--")
                  : (assignment?.morningTime || assignment?.eveningTime || "--:--"),
              isUTurn: (r.uTurnStopIds || []).includes(stopId),
            } as RouteStop;
          })
          .filter((s): s is RouteStop => Boolean(s)),
        uTurnStopIds: r.uTurnStopIds || [],
        loopToStart: r.loopToStart || false,
        checkpoints: r.checkpoints || [],
      }))
      .filter((route) => route.stops.length >= 2)
  );

  // ── Stat cards ──────────────────────────────────────────────────────────────

  const statCards = [
    { label: "Total Buses", value: buses.length, icon: Bus, iconBg: "bg-blue-100", iconColor: "text-blue-600" },
    { label: "Active Buses", value: buses.filter((b) => b.isActive).length, icon: RouteIcon, iconBg: "bg-pink-100", iconColor: "text-pink-600" },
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
                  const busStops = getBusStops(bus.id!, "morningOrder");
                  const busAssignments = assignments
                    .filter((a) => a.busId === bus.id)
                    .sort((a, b) => (a.morningOrder ?? 0) - (b.morningOrder ?? 0));
                  return (
                    <Fragment key={bus.id}>
                      <tr key={bus.id} className="border-b hover:bg-muted/40">
                        <td className="py-2 px-3 font-medium">{bus.busNumber}</td>
                        <td className="py-2 px-3">{bus.capacity}</td>
                        <td className="py-2 px-3">
                          {driver ? driver.name : <span className="text-muted-foreground italic text-xs">Unassigned</span>}
                        </td>
                        <td className="py-2 px-3">
                          <div className="space-y-1">
                            <div className="font-medium">{busStops.length}</div>
                            {busStops.slice(0, 2).map((stop, idx) => (
                              <div key={`${stop.id}-${idx}`} className="text-[11px] text-muted-foreground">
                                [{idx + 1}] {stop.name} - {stop.morningTime || "--:--"}
                              </div>
                            ))}
                            {busStops.length > 2 && (
                              <div className="text-[11px] text-muted-foreground">+{busStops.length - 2} more</div>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <Badge variant={bus.isActive ? "default" : "secondary"}>
                            {bus.isActive ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 mr-1"
                            onClick={() => setExpandedBusId(expandedBusId === bus.id ? null : bus.id!)}
                          >
                            {expandedBusId === bus.id ? "Hide Stops" : "View Stops"}
                          </Button>
                          <Button variant="outline" size="sm" className="h-8 mr-1" onClick={() => openAssignStop(bus.id!)}>
                            <Plus className="h-3.5 w-3.5 mr-1" /> Assign Stop
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditBus(bus)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-600" onClick={() => handleDeleteBus(bus.id!)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                      {expandedBusId === bus.id && (
                        <tr className="border-b bg-muted/20">
                          <td colSpan={6} className="px-3 py-3">
                            {busAssignments.length === 0 ? (
                              <div className="text-xs text-muted-foreground italic">No stops assigned yet.</div>
                            ) : (
                              <div className="space-y-2">
                                {busAssignments.map((assignment, idx) => {
                                  const stop = stops.find((s) => s.id === assignment.stopId);
                                  if (!stop) return null;
                                  return (
                                    <div key={assignment.id} className="flex items-center justify-between rounded-md border bg-background px-3 py-2">
                                      <div className="text-xs">
                                        <div className="font-medium">[{idx + 1}] {stop.name}</div>
                                        <div className="text-muted-foreground mt-0.5">
                                          🌅 {assignment.morningTime || "--:--"} · 🌇 {assignment.eveningTime || "--:--"} · ₹{stop.busFee || 0}
                                        </div>
                                      </div>
                                      <div className="flex gap-1">
                                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditAssignment(assignment)}>
                                          <Pencil className="h-3.5 w-3.5" />
                                        </Button>
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-7 w-7 text-red-500 hover:text-red-600"
                                          onClick={() => handleUnassignStop(assignment.id!)}
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
    const getAssignedBusNames = (stopId: string) => {
      const linked = assignments.filter((a) => a.stopId === stopId);
      if (linked.length === 0) return ["Unassigned"];
      return linked.map((a) => a.busNumber);
    };

    return (
      <div className="space-y-4">
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-semibold flex items-center gap-2">
              <MapPin className="h-4 w-4 text-emerald-500" />
              Master Stops
            </CardTitle>
            <Button size="sm" onClick={openAddStop}>
              <Plus className="h-4 w-4 mr-1" /> Add Stop
            </Button>
          </CardHeader>
          <CardContent>
            {stops.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground text-sm">
                No stops created yet. Add your first stop.
              </div>
            ) : (
              <div className="space-y-2">
                {stops.map((stop) => (
                  <div key={stop.id} className="flex items-center gap-3 p-3 rounded-lg border bg-background hover:bg-muted/30 transition-colors">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm">{stop.name}</div>
                      {stop.landmark && <div className="text-xs text-muted-foreground">{stop.landmark}</div>}
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      {getAssignedBusNames(stop.id!).slice(0, 2).map((busName) => (
                        <Badge key={`${stop.id}-${busName}`} variant={busName === "Unassigned" ? "secondary" : "default"} className="text-xs">
                          {busName}
                        </Badge>
                      ))}
                      {getAssignedBusNames(stop.id!).length > 2 && (
                        <Badge variant="outline" className="text-xs">+{getAssignedBusNames(stop.id!).length - 2}</Badge>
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
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  };

  // ── View: Routes ────────────────────────────────────────────────────────────

  const renderRoutes = () => {
    const busBusRoutes = (busId: string) => routes.filter((r) => r.busId === busId);
    const getStopTimeForTrip = (route: Route, stop: BusStop) => {
      const assignment = assignments.find((a) => a.busId === route.busId && a.stopId === stop.id);
      if (!assignment) return "--:--";
      if (route.tripType === "morning") return assignment.morningTime || "--:--";
      if (route.tripType === "evening") return assignment.eveningTime || "--:--";
      return assignment.morningTime || assignment.eveningTime || "--:--";
    };

    return (
      <div className="space-y-4">
        {routes.length === 0 ? (
          <Card className="border-0 shadow-sm">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <RouteIcon className="h-12 w-12 text-violet-200 mb-3" />
              <p className="font-medium">No routes created yet</p>
              <p className="text-sm text-muted-foreground mt-1">Click <strong>Add Route</strong> to create a new bus route.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4">
            {buses.map((bus) => {
              const busRoutes = busBusRoutes(bus.id!);
              if (busRoutes.length === 0) return null;
              return (
                <Card key={bus.id} className="border-0 shadow-sm">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                      <Bus className="h-4 w-4 text-blue-500" />
                      {bus.busNumber}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {busRoutes.map((route) => {
                      const routeStops = route.stopIds
                        .map((stopId) => stops.find((s) => s.id === stopId))
                        .filter((s): s is BusStop => Boolean(s));
                      return (
                        <div key={route.id} className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <p className="font-semibold text-sm">{route.routeName}</p>
                              <Badge variant={route.tripType === "morning" ? "default" : route.tripType === "evening" ? "secondary" : "outline"} className="text-xs capitalize">
                                {route.tripType}
                              </Badge>
                              <Badge variant={route.isActive ? "default" : "outline"} className="text-xs">
                                {route.isActive ? "Active" : "Inactive"}
                              </Badge>
                            </div>
                            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                              <Clock className="h-3 w-3" /> Departs at {route.departureTime}
                            </p>
                            <p className="text-xs text-slate-600 mt-2">
                              <strong>{routeStops.length}</strong> stop{routeStops.length !== 1 ? "s" : ""}
                            </p>
                            {routeStops.length > 0 && (
                              <div className="mt-2 space-y-1">
                                {routeStops.map((stop, idx) => (
                                  <div key={stop.id} className="text-xs text-slate-600 ml-2">
                                    <span className="font-semibold">[{idx + 1}]</span> {stop.name} - {getStopTimeForTrip(route, stop)}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex gap-1 shrink-0">
                            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditRoute(route)}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-600" onClick={() => handleDeleteRoute(route.id!)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
        <Button onClick={openAddRoute} className="gap-2 w-full sm:w-auto">
          <Plus className="h-4 w-4" /> Add Route
        </Button>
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
          { key: "routes",    label: "Manage Routes", icon: RouteIcon },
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
      {view === "routes"    && renderRoutes()}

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

            <div className="space-y-1">
              <Label>Landmark <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                value={stopForm.landmark}
                onChange={(e) => setStopForm((p) => ({ ...p, landmark: e.target.value }))}
                placeholder="Near landmark"
              />
            </div>
            <div className="space-y-1">
              <Label className="flex items-center gap-1">
                <span className="text-emerald-600 font-semibold text-sm">₹</span> Bus Fee (per year)
              </Label>
              <Input
                type="number"
                min={0}
                value={stopForm.busFee || ""}
                onChange={(e) => setStopForm((p) => ({ ...p, busFee: Number(e.target.value) || 0 }))}
                placeholder="e.g. 800"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Assign bus times from <strong>Manage Buses</strong> using Assign Stop.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStopDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveStop} disabled={stopLoading}>{stopLoading ? "Saving…" : "Save Stop"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Assign Stop Dialog ── */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingAssignmentId ? "Edit Assigned Stop" : "Assign Stop To Bus"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label>Bus</Label>
              <Select value={assignBusId} onValueChange={setAssignBusId} disabled={Boolean(editingAssignmentId)}>
                <SelectTrigger><SelectValue placeholder="Select bus" /></SelectTrigger>
                <SelectContent>
                  {buses.map((b) => (
                    <SelectItem key={b.id} value={b.id!}>{b.busNumber}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label>Stop (type to filter)</Label>
              <Popover open={assignStopPickerOpen} onOpenChange={setAssignStopPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={assignStopPickerOpen}
                    disabled={Boolean(editingAssignmentId)}
                    className="w-full justify-between"
                  >
                    {assignStopId
                      ? stops.find((s) => s.id === assignStopId)?.name
                      : "Select stop"}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
                  <Command>
                    <CommandInput placeholder="Search stop name..." />
                    <CommandList>
                      <CommandEmpty>No stop found.</CommandEmpty>
                      <CommandGroup>
                        {stops.map((stop) => (
                          <CommandItem
                            key={stop.id}
                            value={`${stop.name} ${stop.landmark || ""}`}
                            onSelect={() => {
                              setAssignStopId(stop.id!);
                              setAssignStopPickerOpen(false);
                            }}
                          >
                            <Check className={cn("mr-2 h-4 w-4", assignStopId === stop.id ? "opacity-100" : "opacity-0")} />
                            <div className="flex flex-col">
                              <span>{stop.name}</span>
                              <span className="text-[11px] text-muted-foreground">
                                Assigned buses: {assignments.filter((a) => a.stopId === stop.id).length}
                              </span>
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-amber-500" /> Morning Pickup
                </Label>
                <Input type="time" value={assignMorningTime} onChange={(e) => setAssignMorningTime(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" /> Evening Drop
                </Label>
                <Input type="time" value={assignEveningTime} onChange={(e) => setAssignEveningTime(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleAssignStopToBus} disabled={assignLoading}>{assignLoading ? "Saving..." : (editingAssignmentId ? "Update" : "Assign")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Route Dialog ── */}
      <Dialog
        open={routeDialogOpen}
        onOpenChange={(open) => {
          setRouteDialogOpen(open);
          if (!open) setPendingCheckpointPair(null);
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingRouteId ? "Edit Route" : "Add Route"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div className="space-y-1">
              <Label>Bus *</Label>
              <Select value={routeForm.busId} onValueChange={handleBusSelectForRoute}>
                <SelectTrigger><SelectValue placeholder="Select bus" /></SelectTrigger>
                <SelectContent>
                  {buses.map((b) => (
                    <SelectItem key={b.id} value={b.id!}>{b.busNumber}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Route Name *</Label>
              <Input
                value={routeForm.routeName}
                onChange={(e) => setRouteForm((p) => ({ ...p, routeName: e.target.value }))}
                placeholder="e.g. Morning Route, Evening Trip 1"
              />
            </div>
            <div className="space-y-1">
              <Label>Trip Type *</Label>
              <Select value={routeForm.tripType} onValueChange={(val) => setRouteForm((p) => ({ ...p, tripType: val as "morning" | "evening" | "custom" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="morning">Morning</SelectItem>
                  <SelectItem value="evening">Evening</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Departure Time *</Label>
              <Input
                type="time"
                value={routeForm.departureTime}
                onChange={(e) => setRouteForm((p) => ({ ...p, departureTime: e.target.value }))}
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="loop-to-start"
                checked={Boolean(routeForm.loopToStart)}
                onChange={(e) => setRouteForm((p) => ({ ...p, loopToStart: e.target.checked }))}
              />
              <Label htmlFor="loop-to-start" className="cursor-pointer font-normal">
                Return to starting stop
              </Label>
            </div>
            <div className="space-y-1">
              <Label>Available Stops</Label>
              <Popover open={routeStopPickerOpen} onOpenChange={setRouteStopPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={routeStopPickerOpen}
                    disabled={!routeForm.busId}
                    className="w-full justify-between"
                  >
                    {routeForm.busId ? "Type and add stop" : "Select bus first"}
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0">
                  <Command>
                    <CommandInput placeholder="Search stop name..." />
                    <CommandList>
                      <CommandEmpty>No stop found.</CommandEmpty>
                      <CommandGroup>
                        {getRouteAssignableStops().map(({ stop, assignment }) => (
                          <CommandItem
                            key={stop.id}
                            value={`${stop.name} ${stop.landmark || ""}`}
                            onSelect={() => {
                              addStopToRoute(stop.id!);
                              setRouteStopPickerOpen(false);
                            }}
                          >
                            <div className="flex flex-col">
                              <span>{stop.name}</span>
                              <span className="text-[11px] text-muted-foreground">
                                🌅 {assignment.morningTime || "--:--"} · 🌇 {assignment.eveningTime || "--:--"}
                              </span>
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              <p className="text-[11px] text-muted-foreground">Search by typing letters, then select to add.</p>
            </div>

            <div className="space-y-1">
              <Label>Selected Route Sequence * ({routeForm.stopIds.length})</Label>
              <div className="space-y-1 max-h-44 overflow-y-auto border rounded p-2">
                {routeForm.stopIds.length === 0 && (
                  <p className="text-xs text-muted-foreground">Add stops from above. Use U-turn toggle without duplicating stops.</p>
                )}
                {routeForm.stopIds.map((stopId, idx) => {
                  const stop = stops.find((s) => s.id === stopId);
                  const assignment = assignments.find((a) => a.busId === routeForm.busId && a.stopId === stopId);
                  if (!stop) return null;
                  const nextStopId = routeForm.stopIds[idx + 1];
                  const nextStop = nextStopId ? stops.find((s) => s.id === nextStopId) : null;
                  return (
                    <div key={`${stopId}-${idx}`} className="group flex items-center justify-between rounded border bg-background px-2 py-1.5">
                      <div className="text-xs">
                        <span className="font-semibold">[{idx + 1}]</span> {stop.name}
                        {isUTurnIndex(idx) && (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">U-TURN</span>
                        )}
                        <span className="ml-2 text-muted-foreground">
                          {routeForm.tripType === "morning"
                            ? (assignment?.morningTime || "--:--")
                            : routeForm.tripType === "evening"
                              ? (assignment?.eveningTime || "--:--")
                              : (assignment?.morningTime || assignment?.eveningTime || "--:--")}
                        </span>
                        {nextStop && (
                          <button
                            className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-200"
                            onClick={() => startCheckpointPick(stopId, nextStop.id!)}
                          >
                            + Checkpoint [{stop.name} to {nextStop.name}]
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1 opacity-90 group-hover:opacity-100">
                        <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === 0} onClick={() => moveRouteStop(idx, "up")}>↑</Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === routeForm.stopIds.length - 1} onClick={() => moveRouteStop(idx, "down")}>↓</Button>
                        <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => addUTurnAfter(idx)}>{isUTurnIndex(idx) ? "U-turn Off" : "U-turn"}</Button>
                        <Button size="icon" variant="ghost" className="h-6 w-6 text-red-500" onClick={() => removeStopFromRoute(idx)}>×</Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <Label>Checkpoints ({(routeForm.checkpoints || []).length})</Label>
              <div className="space-y-1 max-h-32 overflow-y-auto border rounded p-2">
                {(routeForm.checkpoints || []).length === 0 && (
                  <p className="text-xs text-muted-foreground">No checkpoints added yet.</p>
                )}
                {(routeForm.checkpoints || []).map((cp, idx) => {
                  const fromStop = stops.find((s) => s.id === cp.fromStopId);
                  const toStop = stops.find((s) => s.id === cp.toStopId);
                  return (
                    <div key={cp.id} className="flex items-center justify-between rounded border bg-background px-2 py-1 text-xs">
                      <span>
                        CP{idx + 1}: {fromStop?.name || "?"} to {toStop?.name || "?"}
                        <span className="ml-2 text-muted-foreground">({cp.lat.toFixed(5)}, {cp.lng.toFixed(5)})</span>
                      </span>
                      <Button size="icon" variant="ghost" className="h-5 w-5 text-red-500" onClick={() => removeCheckpoint(cp.id)}>×</Button>
                    </div>
                  );
                })}
              </div>
              {pendingCheckpointPair && (
                <p className="text-[11px] text-emerald-700">
                  Click on map to place checkpoint between selected stops.
                </p>
              )}
            </div>

            {/* Route map visualization */}
            {routeForm.stopIds.length > 0 && (
              <div className="space-y-1">
                <Label>Route Path</Label>
                <RouteMap
                  stops={routeForm.stopIds
                    .map((stopId, idx) => {
                      const s = stops.find((stop) => stop.id === stopId);
                      if (!s) return null;
                      const assignment = assignments.find((a) => a.busId === routeForm.busId && a.stopId === s.id);
                      return {
                        id: s.id!,
                        name: s.name,
                        lat: s.lat,
                        lng: s.lng,
                        time: routeForm.tripType === "morning"
                          ? (assignment?.morningTime || "--:--")
                          : routeForm.tripType === "evening"
                            ? (assignment?.eveningTime || "--:--")
                            : (assignment?.morningTime || assignment?.eveningTime || "--:--"),
                        isUTurn: (routeForm.uTurnStopIds || []).includes(stopId),
                      } as RouteStop;
                    })
                    .filter((s): s is RouteStop => Boolean(s))
                  }
                  uTurnStopIds={routeForm.uTurnStopIds || []}
                  checkpoints={routeForm.checkpoints || []}
                  pendingCheckpointPair={pendingCheckpointPair || undefined}
                  onMapClick={(lat, lng) => addCheckpointAt(lat, lng)}
                  loopToStart={Boolean(routeForm.loopToStart)}
                  compareWithRoutes={getComparisonRoutesForMap()}
                  editable
                  onStopMove={handleMoveRouteStop}
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="active"
                checked={routeForm.isActive}
                onChange={(e) => setRouteForm((p) => ({ ...p, isActive: e.target.checked }))}
              />
              <Label htmlFor="active" className="cursor-pointer font-normal">Active</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRouteDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveRoute} disabled={routeLoading}>{routeLoading ? "Saving…" : "Save Route"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Transport;
