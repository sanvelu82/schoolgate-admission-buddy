import { useState, useEffect, Fragment, type ReactNode } from "react";
import type React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import {
  Bus, MapPin, Users, Route as RouteIcon, Plus, Pencil, Trash2, Clock,
  ChevronsUpDown, Check, Maximize2, Minimize2,
  Phone, Sun, Moon, ChevronDown, ArrowRight, AlertCircle, ExternalLink, MapPinned, Filter,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import {
  subscribeBuses, subscribeStops, addBus, updateBus, deleteBus,
  addStop, updateStop, deleteStop,
  subscribeBusStopAssignments, addBusStopAssignment, updateBusStopAssignment, deleteBusStopAssignment,
  subscribeRoutes, addRoute, updateRoute, deleteRoute,
  previewBusRename, applyBusRename,
  type Bus as BusType, type BusStop, type Route, type BusStopAssignment, type RouteCheckpoint, type RouteLegMetric,
} from "@/lib/transportService";
import { subscribeStaff, type StaffMember } from "@/lib/facultyService";
import { describeBusRename, describeBusSync, findBusUsingNumber } from "@/lib/busRename";
import { LeafletMap } from "@/components/transport/LeafletMap";
import { RouteMap, type RouteStop } from "@/components/transport/RouteMap";
import { LiveTracking } from "@/components/transport/LiveTracking";
import { TransportStaff } from "@/components/transport/TransportStaff";
import { cn } from "@/lib/utils";
import StopFeeApplyDialog from "@/components/fees/StopFeeApplyDialog";
import type { StopFeeChange } from "@/lib/academicYearService";
import {
  Th, SearchInput, StatusPill, Chip, TimePair, Avatar, EmptyMessage,
} from "@/components/transport/TransportUI";

// Sections of this page, opened from the sidebar with /transport?tab=<value>.
const TRANSPORT_VIEWS = {
  dashboard: { title: "Dashboard", description: "Buses, stops, routes and drivers at a glance." },
  staff: { title: "Manage Staff", description: "Drivers and transport admins, and the buses drivers are assigned to." },
  buses: { title: "Manage Buses", description: "Add, edit and rename school buses." },
  stops: { title: "Manage Stops", description: "Bus stops, timings, order and bus fee." },
  routes: { title: "Manage Routes", description: "Morning and evening routes on the map." },
  live: { title: "Live Track", description: "Where each bus is right now." },
} as const;
type TransportView = keyof typeof TRANSPORT_VIEWS;

const EMPTY_BUS: Omit<BusType, "id"> = { busNumber: "", capacity: 40, isActive: true };

const EMPTY_STOP: Omit<BusStop, "id"> = {
  name: "", lat: 12.326523, lng: 78.045588, morningTime: "", eveningTime: "",
  landmark: "", busId: "", busNumber: "", morningOrder: 0, eveningOrder: 0, busFee: 0,
};

const EMPTY_ROUTE: Omit<Route, "id"> = {
  busId: "", busNumber: "", routeName: "", stopIds: [], checkpoints: [], legMetrics: [], uTurnStopIds: [], loopToStart: false, departureTime: "07:00", tripType: "morning", isActive: true,
};

const Transport = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const view: TransportView = tabParam && tabParam in TRANSPORT_VIEWS ? (tabParam as TransportView) : "dashboard";
  const setView = (next: TransportView) => setSearchParams({ tab: next });
  const navigate = useNavigate();
  const [buses, setBuses] = useState<BusType[]>([]);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [assignments, setAssignments] = useState<BusStopAssignment[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [isFetchingData, setIsFetchingData] = useState(true);

  // Bus dialog
  const [busDialogOpen, setBusDialogOpen] = useState(false);
  const [busForm, setBusForm] = useState<Omit<BusType, "id">>(EMPTY_BUS);
  const [editingBusId, setEditingBusId] = useState<string | null>(null);
  const [busLoading, setBusLoading] = useState(false);

  // Stop dialog
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const [stopFeeChanges, setStopFeeChanges] = useState<StopFeeChange[] | null>(null);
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
  const [dashExpanded, setDashExpanded] = useState<Set<string>>(new Set());

  // Route dialog
  const [routeDialogOpen, setRouteDialogOpen] = useState(false);
  const [routeForm, setRouteForm] = useState<Omit<Route, "id">>(EMPTY_ROUTE);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeStopPickerOpen, setRouteStopPickerOpen] = useState(false);
  const [pendingCheckpointSegment, setPendingCheckpointSegment] = useState<{ fromStopId: string; toStopId: string } | null>(null);
  const [routeFullscreen, setRouteFullscreen] = useState(false);
  const [routeFilterBusId, setRouteFilterBusId] = useState<string>("all");
  const [routeFilterTripType, setRouteFilterTripType] = useState<"all" | "morning" | "evening" | "custom">("all");
  const [routeFilterStatus, setRouteFilterStatus] = useState<"all" | "active" | "inactive">("all");
  const [routeFilterQuery, setRouteFilterQuery] = useState("");
  const [stopFilterBusId, setStopFilterBusId] = useState<string>("all");
  const [stopFilterAssignment, setStopFilterAssignment] = useState<"all" | "assigned" | "unassigned">("all");
  const [stopFilterQuery, setStopFilterQuery] = useState("");
  const [routeSidebarWidth, setRouteSidebarWidth] = useState(320);
  const [isResizingRouteSidebar, setIsResizingRouteSidebar] = useState(false);
  const [routeMetricsPreview, setRouteMetricsPreview] = useState<{
    legMetrics: RouteLegMetric[];
    totalDistanceKm: number;
    totalDurationMin?: number;
  }>({
    legMetrics: [],
    totalDistanceKm: 0,
    totalDurationMin: undefined,
  });
  const [isRouteMetricsCalculating, setIsRouteMetricsCalculating] = useState(false);

  const setBrowserFullscreen = async (enable: boolean) => {
    try {
      if (enable) {
        if (!document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      toast.error("Browser fullscreen was blocked");
    }
  };

  const handleToggleRouteFullscreen = async () => {
    const next = !routeFullscreen;
    setRouteFullscreen(next);
    await setBrowserFullscreen(next);
  };

  useEffect(() => {
    let u1_done = false, u2_done = false, u3_done = false, u4_done = false, u6_done = false;
    const checkDone = () => { if (u1_done && u2_done && u3_done && u4_done && u6_done) setIsFetchingData(false); };

    const u1 = subscribeBuses((d) => { setBuses(d); u1_done = true; checkDone(); });
    const u2 = subscribeStops((d) => { setStops(d); u2_done = true; checkDone(); });
    const u3 = subscribeBusStopAssignments((d) => { setAssignments(d); u3_done = true; checkDone(); });
    const u4 = subscribeRoutes((d) => { setRoutes(d); u4_done = true; checkDone(); });
    const u6 = subscribeStaff((d) => { setStaff(d); u6_done = true; checkDone(); });
    return () => { u1(); u2(); u3(); u4(); u6(); };
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setRouteFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!isResizingRouteSidebar) return;

    const onMouseMove = (event: MouseEvent) => {
      const maxWidth = Math.floor(window.innerWidth * 0.55);
      const minWidth = 260;
      const nextWidth = window.innerWidth - event.clientX - 24;
      const clamped = Math.max(minWidth, Math.min(maxWidth, nextWidth));
      setRouteSidebarWidth(clamped);
    };

    const onMouseUp = () => {
      setIsResizingRouteSidebar(false);
    };

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);

    return () => {
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isResizingRouteSidebar]);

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
      .flatMap((a, i) => {
        const stop = stops.find((s) => s.id === a.stopId);
        if (!stop) return [];
        return [{
          ...stop,
          morningTime: a.morningTime,
          eveningTime: a.eveningTime,
          busFee: stop.busFee,
          morningOrder: a.morningOrder ?? i,
          eveningOrder: a.eveningOrder ?? i,
        }];
      })
      .sort((a, b) => (a[field] as number) - (b[field] as number));

  const matchedStopNames = (() => {
    const typed = stopForm.name.trim().toLowerCase();
    if (!typed) return [] as BusStop[];

    return stops
      .filter((s) => {
        const name = s.name.toLowerCase();
        return name.includes(typed) && s.name.trim().toLowerCase() !== typed;
      })
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(typed) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(typed) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 6);
  })();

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

    const form = { ...busForm, busNumber: busForm.busNumber.trim() };
    const current = buses.find(b => b.id === editingBusId);
    const isRename = Boolean(current) && current!.busNumber !== form.busNumber;

    // A reused number would overwrite or be confused with another bus's records.
    if (!editingBusId || isRename) {
      const clash = findBusUsingNumber(
        buses.map(b => ({ ...b, id: b.id! })), form.busNumber, editingBusId ?? undefined,
      );
      if (clash) {
        toast.error(`${form.busNumber} is already used by bus ${clash.busNumber}`);
        return;
      }
    }

    setBusLoading(true);
    try {
      if (editingBusId && isRename) {
        const plan = await previewBusRename(editingBusId, form.busNumber);
        if (!window.confirm(describeBusRename(current!.busNumber, form.busNumber, plan))) return;
        await applyBusRename(editingBusId, form, plan);
        toast.success(`Bus renamed and ${plan.updates.length} related records updated`);
      } else if (editingBusId) {
        // Same number: also repair records still showing an older number for
        // this bus (e.g. renamed before renames updated students).
        const plan = await previewBusRename(editingBusId, form.busNumber);
        if (plan.updates.length > 0 && window.confirm(describeBusSync(form.busNumber, plan))) {
          await applyBusRename(editingBusId, form, plan);
          toast.success(`Bus updated and ${plan.updates.length} records moved to ${form.busNumber}`);
        } else {
          await updateBus(editingBusId, form);
          toast.success("Bus updated");
        }
      } else {
        await addBus(form);
        toast.success("Bus added");
      }
      setBusDialogOpen(false);
    } catch (error) {
      console.error("[handleSaveBus] failed", error);
      toast.error(isRename ? "Rename did not finish. Check your connection and press Save again." : "Failed to save bus");
    }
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
        const before = stops.find((s) => s.id === editingStopId);
        await updateStop(editingStopId, stopForm);
        toast.success("Stop updated");
        const oldFee = before?.busFee ?? 0;
        const newFee = stopForm.busFee ?? 0;
        if (before && oldFee !== newFee) {
          setStopFeeChanges([{ stopId: editingStopId, stopName: before.name, oldFee, newFee }]);
        }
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
    setPendingCheckpointSegment(null);
    setRouteFullscreen(false);
    setRouteDialogOpen(true);
  };

  const openEditRoute = (route: Route) => {
    setEditingRouteId(route.id!);
    setRouteForm({
      busId: route.busId,
      busNumber: route.busNumber,
      routeName: route.routeName,
      stopIds: route.stopIds,
      checkpoints: route.checkpoints || [],
      legMetrics: route.legMetrics || [],
      totalDistanceKm: route.totalDistanceKm,
      totalDurationMin: route.totalDurationMin,
      encodedPolyline: route.encodedPolyline,
      geometryPointCount: route.geometryPointCount,
      uTurnStopIds: route.uTurnStopIds || [],
      loopToStart: route.loopToStart || false,
      departureTime: route.departureTime,
      tripType: route.tripType,
      isActive: route.isActive,
    });
    setPendingCheckpointSegment(null);
    setRouteFullscreen(false);
    setRouteDialogOpen(true);
  };

  const createCheckpointId = () => {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return `cp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  };

  const sanitizeCheckpointsForStopSequence = (stopIds: string[], checkpoints: RouteCheckpoint[], loopToStart: boolean) => {
    if (!checkpoints.length) return [];
    const validSegments = new Set<string>();
    for (let i = 0; i < stopIds.length - 1; i += 1) {
      validSegments.add(`${stopIds[i]}|${stopIds[i + 1]}`);
    }
    if (loopToStart && stopIds.length > 2) {
      validSegments.add(`${stopIds[stopIds.length - 1]}|${stopIds[0]}`);
    }
    return checkpoints.filter((checkpoint) => validSegments.has(`${checkpoint.fromStopId}|${checkpoint.toStopId}`));
  };

  const parseTimeToMinutes = (time: string): number | null => {
    if (!time || !time.includes(":")) return null;
    const [hh, mm] = time.split(":").map((v) => Number(v));
    if (Number.isNaN(hh) || Number.isNaN(mm)) return null;
    return hh * 60 + mm;
  };

  const getStopTimeForTrip = (stopId: string): string => {
    const assignment = assignments.find((a) => a.busId === routeForm.busId && a.stopId === stopId);
    if (!assignment) return "";
    if (routeForm.tripType === "morning") return assignment.morningTime || "";
    if (routeForm.tripType === "evening") return assignment.eveningTime || "";
    return assignment.morningTime || assignment.eveningTime || "";
  };

  const haversineKm = (aLat: number, aLng: number, bLat: number, bLng: number): number => {
    const R = 6371;
    const dLat = ((bLat - aLat) * Math.PI) / 180;
    const dLng = ((bLng - aLng) * Math.PI) / 180;
    const x = Math.sin(dLat / 2) ** 2
      + Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  };

  const encodePolyline = (points: Array<[number, number]>): string => {
    let result = "";
    let lastLat = 0;
    let lastLng = 0;

    const encode = (value: number) => {
      let v = value < 0 ? ~(value << 1) : value << 1;
      while (v >= 0x20) {
        result += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
        v >>= 5;
      }
      result += String.fromCharCode(v + 63);
    };

    points.forEach(([lat, lng]) => {
      const latE5 = Math.round(lat * 1e5);
      const lngE5 = Math.round(lng * 1e5);
      encode(latE5 - lastLat);
      encode(lngE5 - lastLng);
      lastLat = latE5;
      lastLng = lngE5;
    });

    return result;
  };

  const fetchRoadLegData = async (
    from: { lat: number; lng: number },
    to: { lat: number; lng: number },
  ): Promise<{ distanceKm: number; coordinates: Array<[number, number]> }> => {
    const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
    const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error("leg-api-failed");
      const data = await response.json();
      const meters = data?.routes?.[0]?.distance;
      const geometry = data?.routes?.[0]?.geometry?.coordinates;
      if (typeof meters === "number" && Array.isArray(geometry) && geometry.length > 0) {
        return {
          distanceKm: meters / 1000,
          coordinates: geometry.map((pt: [number, number]) => [pt[1], pt[0]] as [number, number]),
        };
      }
    } catch {
      // Fallback to straight-line estimate when routing service is unavailable.
    }

    return {
      distanceKm: haversineKm(from.lat, from.lng, to.lat, to.lng),
      coordinates: [[from.lat, from.lng], [to.lat, to.lng]],
    };
  };

  const computeRouteMetrics = async (
    stopIds: string[],
    checkpoints: RouteCheckpoint[],
    loopToStart: boolean,
  ): Promise<{
    legMetrics: RouteLegMetric[];
    totalDistanceKm: number;
    totalDurationMin?: number;
    encodedPolyline?: string;
    geometryPointCount?: number;
  }> => {
    const orderedStops = stopIds
      .map((id) => stops.find((s) => s.id === id))
      .filter((s): s is BusStop => Boolean(s));

    if (orderedStops.length < 2) {
      return { legMetrics: [], totalDistanceKm: 0, totalDurationMin: undefined };
    }

    const legPairs: Array<{ from: BusStop; to: BusStop }> = [];
    for (let i = 0; i < orderedStops.length - 1; i += 1) {
      legPairs.push({ from: orderedStops[i], to: orderedStops[i + 1] });
    }
    if (loopToStart && orderedStops.length > 2) {
      legPairs.push({ from: orderedStops[orderedStops.length - 1], to: orderedStops[0] });
    }

    const legMetrics: RouteLegMetric[] = [];
    const mergedCoordinates: Array<[number, number]> = [];
    for (const pair of legPairs) {
      const legCheckpoints = checkpoints.filter(
        (cp) => cp.fromStopId === pair.from.id && cp.toStopId === pair.to.id,
      );
      const viaPoints = [
        { lat: pair.from.lat, lng: pair.from.lng },
        ...legCheckpoints.map((cp) => ({ lat: cp.lat, lng: cp.lng })),
        { lat: pair.to.lat, lng: pair.to.lng },
      ];

      let distanceKm = 0;
      for (let i = 0; i < viaPoints.length - 1; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        const leg = await fetchRoadLegData(viaPoints[i], viaPoints[i + 1]);
        distanceKm += leg.distanceKm;
        if (mergedCoordinates.length === 0) {
          mergedCoordinates.push(...leg.coordinates);
        } else {
          mergedCoordinates.push(...leg.coordinates.slice(1));
        }
      }

      const fromMin = parseTimeToMinutes(getStopTimeForTrip(pair.from.id!));
      const toMin = parseTimeToMinutes(getStopTimeForTrip(pair.to.id!));
      let durationMin: number | undefined;
      if (fromMin !== null && toMin !== null) {
        let diff = toMin - fromMin;
        if (diff < 0) diff += 24 * 60;
        durationMin = diff;
      }

      legMetrics.push({
        fromStopId: pair.from.id!,
        toStopId: pair.to.id!,
        distanceKm: Number(distanceKm.toFixed(2)),
        ...(durationMin !== undefined && { durationMin }),
      });
    }

    const totalDistanceKm = Number(legMetrics.reduce((sum, leg) => sum + leg.distanceKm, 0).toFixed(2));
    const totalDurationRaw = legMetrics.reduce((sum, leg) => sum + (leg.durationMin ?? 0), 0);
    const hasAnyDuration = legMetrics.some((leg) => typeof leg.durationMin === "number");

    return {
      legMetrics,
      totalDistanceKm,
      totalDurationMin: hasAnyDuration ? totalDurationRaw : undefined,
      encodedPolyline: mergedCoordinates.length > 1 ? encodePolyline(mergedCoordinates) : undefined,
      geometryPointCount: mergedCoordinates.length,
    };
  };

  useEffect(() => {
    if (!routeDialogOpen) return;

    const stopIds = routeForm.stopIds;
    const checkpoints = sanitizeCheckpointsForStopSequence(
      routeForm.stopIds,
      routeForm.checkpoints || [],
      Boolean(routeForm.loopToStart),
    );

    if (stopIds.length < 2) {
      setRouteMetricsPreview({ legMetrics: [], totalDistanceKm: 0, totalDurationMin: undefined });
      setIsRouteMetricsCalculating(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      setIsRouteMetricsCalculating(true);
      void computeRouteMetrics(stopIds, checkpoints, Boolean(routeForm.loopToStart))
        .then((result) => {
          if (cancelled) return;
          setRouteMetricsPreview({
            legMetrics: result.legMetrics,
            totalDistanceKm: result.totalDistanceKm,
            totalDurationMin: result.totalDurationMin,
          });
          setIsRouteMetricsCalculating(false);
        })
        .catch(() => {
          if (cancelled) return;
          setRouteMetricsPreview({ legMetrics: [], totalDistanceKm: 0, totalDurationMin: undefined });
          setIsRouteMetricsCalculating(false);
        });
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setIsRouteMetricsCalculating(false);
    };
  }, [
    routeDialogOpen,
    routeForm.stopIds,
    routeForm.checkpoints,
    routeForm.loopToStart,
    routeForm.tripType,
    routeForm.busId,
    assignments,
    stops,
  ]);

  const handleSaveRoute = async () => {
    if (!routeForm.busId.trim()) { toast.error("Bus is required"); return; }
    if (!routeForm.routeName.trim()) { toast.error("Route name is required"); return; }
    if (routeForm.stopIds.length === 0) { toast.error("Select at least one stop"); return; }
    setRouteLoading(true);
    try {
      const sanitizedCheckpoints = sanitizeCheckpointsForStopSequence(routeForm.stopIds, routeForm.checkpoints || [], Boolean(routeForm.loopToStart));

      const previewLegMetrics = routeMetricsPreview.legMetrics.length > 0
        ? routeMetricsPreview.legMetrics
        : (routeForm.legMetrics || []);
      const previewTotalDistance = routeMetricsPreview.legMetrics.length > 0
        ? routeMetricsPreview.totalDistanceKm
        : (routeForm.totalDistanceKm || 0);
      const previewTotalDuration = routeMetricsPreview.legMetrics.length > 0
        ? routeMetricsPreview.totalDurationMin
        : routeForm.totalDurationMin;

      const metricsPromise = computeRouteMetrics(routeForm.stopIds, sanitizedCheckpoints, Boolean(routeForm.loopToStart));
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("metrics-timeout")), 45000);
      });

      let metrics: {
        legMetrics: RouteLegMetric[];
        totalDistanceKm: number;
        totalDurationMin?: number;
        encodedPolyline?: string;
        geometryPointCount?: number;
      };

      try {
        metrics = await Promise.race([metricsPromise, timeoutPromise]);
      } catch {
        metrics = {
          legMetrics: previewLegMetrics,
          totalDistanceKm: previewTotalDistance,
          totalDurationMin: previewTotalDuration,
          encodedPolyline: routeForm.encodedPolyline,
          geometryPointCount: routeForm.geometryPointCount,
        };
        toast.warning("Saved with cached metrics; full geometry update can be retried.");
      }

      const baseRoutePayload = {
        ...routeForm,
        checkpoints: sanitizedCheckpoints.map(cp => 
          Object.fromEntries(Object.entries(cp).filter(([_, v]) => v !== undefined))
        ),
        legMetrics: metrics.legMetrics,
        totalDistanceKm: metrics.totalDistanceKm,
        metricsUpdatedAt: new Date().toISOString(),
      };

      // Firestore strictly rejects undefined values, so we carefully assign optional ones.
      const routePayload = Object.fromEntries(
        Object.entries({
          ...baseRoutePayload,
          totalDurationMin: metrics.totalDurationMin ?? routeForm.totalDurationMin,
          encodedPolyline: metrics.encodedPolyline ?? routeForm.encodedPolyline,
          geometryPointCount: metrics.geometryPointCount ?? routeForm.geometryPointCount,
        }).filter(([_, v]) => v !== undefined)
      ) as unknown as Omit<Route, "id">;

      setRouteForm(routePayload);
      if (editingRouteId) {
        await updateRoute(editingRouteId, routePayload);
        toast.success("Route updated");
      } else {
        await addRoute(routePayload);
        toast.success("Route created");
      }
      setRouteDialogOpen(false);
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
      const nextStopIds = [...prev.stopIds, stopId];
      return {
        ...prev,
        stopIds: nextStopIds,
        checkpoints: sanitizeCheckpointsForStopSequence(nextStopIds, prev.checkpoints || [], Boolean(prev.loopToStart)),
      };
    });
  };

  const removeStopFromRoute = (index: number) => {
    setRouteForm((prev) => ({
      ...prev,
      stopIds: prev.stopIds.filter((_, i) => i !== index),
      uTurnStopIds: (prev.uTurnStopIds || []).filter((id) => id !== prev.stopIds[index]),
      checkpoints: sanitizeCheckpointsForStopSequence(
        prev.stopIds.filter((_, i) => i !== index),
        prev.checkpoints || [],
        Boolean(prev.loopToStart),
      ),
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
        checkpoints: sanitizeCheckpointsForStopSequence(next, prev.checkpoints || [], Boolean(prev.loopToStart)),
      };
    });
  };

  const startAddCheckpointBetween = (fromStopId: string, toStopId: string) => {
    setPendingCheckpointSegment({ fromStopId, toStopId });
    toast.info("Click on route map to place checkpoint");
  };

  const handleMapClickForCheckpoint = (lat: number, lng: number) => {
    if (!pendingCheckpointSegment) return;
    setRouteForm((prev) => {
      const nextCheckpoint: RouteCheckpoint = {
        id: createCheckpointId(),
        fromStopId: pendingCheckpointSegment.fromStopId,
        toStopId: pendingCheckpointSegment.toStopId,
        lat,
        lng,
      };
      return { ...prev, checkpoints: [...(prev.checkpoints || []), nextCheckpoint] };
    });
    setPendingCheckpointSegment(null);
    toast.success("Checkpoint added");
  };

  const handleDeleteCheckpoint = (checkpointId: string) => {
    setRouteForm((prev) => ({
      ...prev,
      checkpoints: (prev.checkpoints || []).filter((checkpoint) => checkpoint.id !== checkpointId),
    }));
  };

  const handleMoveCheckpoint = (checkpointId: string, lat: number, lng: number) => {
    setRouteForm((prev) => ({
      ...prev,
      checkpoints: (prev.checkpoints || []).map((checkpoint) => (
        checkpoint.id === checkpointId ? { ...checkpoint, lat, lng } : checkpoint
      )),
    }));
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

  const getLegMetric = (fromStopId: string, toStopId: string) => {
    const source = routeMetricsPreview.legMetrics.length > 0
      ? routeMetricsPreview.legMetrics
      : (routeForm.legMetrics || []);
    return source.find((leg) => leg.fromStopId === fromStopId && leg.toStopId === toStopId);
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

  // ── Derived numbers ─────────────────────────────────────────────────────────

  const activeBusCount = buses.filter((b) => b.isActive).length;
  const assignedDriverCount = buses.filter((b) => getAssignedDriver(b)).length;
  const totalSeats = buses.reduce((sum, b) => sum + (Number(b.capacity) || 0), 0);
  const assignedStopIds = new Set(assignments.map((a) => a.stopId));
  const unassignedStopCount = stops.filter((s) => !assignedStopIds.has(s.id!)).length;
  const busesWithoutDriver = buses.filter((b) => b.isActive && !getAssignedDriver(b));
  const busesWithoutRoute = buses.filter((b) => b.isActive && !routes.some((r) => r.busId === b.id));

  const toggleInSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const openRoutesForBus = (busId: string) => {
    setRouteFilterBusId(busId);
    setView("routes");
  };

  const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;

  const tableWrap = "overflow-hidden rounded-2xl border border-border bg-card shadow-sm";
  const theadCls = "border-b border-border bg-muted/50";
  const rowCls = "transition-colors hover:bg-muted/40";
  const outlineIcon = "h-8 w-8";

  const tripChip = (type: Route["tripType"]) => (
    type === "morning" ? <Chip tone="amber" icon={Sun}>Morning</Chip>
      : type === "evening" ? <Chip tone="indigo" icon={Moon}>Evening</Chip>
        : <Chip tone="slate">Custom</Chip>
  );

  // Numbered stop list used on the dashboard cards and in expanded bus rows.
  const renderStopList = (
    items: Array<{ key: string; name: string; landmark?: string; morning?: string; evening?: string; fee?: number; actions?: ReactNode }>,
  ) => (
    <div className="divide-y divide-border/60">
      {items.map((item, i) => (
        <div key={item.key} className="flex items-center justify-between gap-3 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[10px] font-bold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">{item.name}</p>
              {item.landmark && <p className="truncate text-xs text-muted-foreground">{item.landmark}</p>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {typeof item.fee === "number" && item.fee > 0 && (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">₹{item.fee.toLocaleString("en-IN")}</span>
            )}
            <TimePair morning={item.morning} evening={item.evening} />
            {item.actions}
          </div>
        </div>
      ))}
    </div>
  );

  // ── View: Dashboard ─────────────────────────────────────────────────────────

  const renderDashboard = () => {
    const statCards = [
      { label: "Total Buses", value: buses.length, sub: `${totalSeats} seats in all`, icon: Bus, iconBg: "bg-blue-100 dark:bg-blue-500/15", iconColor: "text-blue-600" },
      { label: "Active Buses", value: activeBusCount, sub: `${buses.length - activeBusCount} inactive`, icon: RouteIcon, iconBg: "bg-pink-100 dark:bg-pink-500/15", iconColor: "text-pink-600" },
      { label: "Drivers Assigned", value: `${assignedDriverCount} / ${buses.length}`, sub: "buses with a driver", icon: Users, iconBg: "bg-violet-100 dark:bg-violet-500/15", iconColor: "text-violet-600" },
      { label: "Stops Covered", value: stops.length, sub: `${routes.length} routes`, icon: MapPin, iconBg: "bg-emerald-100 dark:bg-emerald-500/15", iconColor: "text-emerald-600" },
    ];
    const notes = [
      busesWithoutDriver.length > 0 && `${busesWithoutDriver.length} active bus(es) have no driver: ${busesWithoutDriver.map((b) => b.busNumber).join(", ")}`,
      busesWithoutRoute.length > 0 && `${busesWithoutRoute.length} active bus(es) have no route: ${busesWithoutRoute.map((b) => b.busNumber).join(", ")}`,
      unassignedStopCount > 0 && `${unassignedStopCount} stop(s) are not on any bus`,
    ].filter(Boolean) as string[];

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {statCards.map((s) => (
            <Card key={s.label} className="border-0 shadow-sm">
              <CardContent className="px-5 pb-4 pt-5">
                {isFetchingData ? (
                  <div className="space-y-3"><Skeleton className="h-10 w-10 rounded-xl" /><Skeleton className="h-6 w-16" /><Skeleton className="h-4 w-24" /></div>
                ) : (
                  <>
                    <div className={`mb-3 flex h-10 w-10 items-center justify-center rounded-xl ${s.iconBg}`}>
                      <s.icon className={`h-5 w-5 ${s.iconColor}`} />
                    </div>
                    <div className="text-2xl font-bold text-foreground">{s.value}</div>
                    <p className="mt-0.5 text-sm font-medium text-foreground">{s.label}</p>
                    <p className="text-xs text-muted-foreground">{s.sub}</p>
                  </>
                )}
              </CardContent>
            </Card>
          ))}
        </div>

        {!isFetchingData && notes.length > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-100 bg-amber-50/80 p-3 dark:border-amber-500/20 dark:bg-amber-500/10">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div>
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Needs attention</p>
              <ul className="mt-0.5 space-y-0.5">
                {notes.map((n) => <li key={n} className="text-[11px] text-amber-700 dark:text-amber-300/80">{n}</li>)}
              </ul>
            </div>
          </div>
        )}

        {isFetchingData ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Skeleton className="h-72 rounded-xl" /><Skeleton className="h-72 rounded-xl" />
          </div>
        ) : buses.length === 0 ? (
          <Card className="border-0 shadow-sm">
            <CardContent>
              <EmptyMessage
                icon={Bus}
                title="No buses added yet"
                hint={<>Go to <button className="font-semibold text-primary hover:underline" onClick={() => setView("buses")}>Manage Buses</button> to add your first bus.</>}
              />
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {buses.map((bus, idx) => {
              const driver = getAssignedDriver(bus);
              const busStops = getBusStops(bus.id!, "morningOrder");
              const expanded = dashExpanded.has(bus.id!);
              const shown = expanded ? busStops : busStops.slice(0, 6);
              return (
                <Card key={bus.id} className="border-0 shadow-sm">
                  <CardHeader className="pb-3">
                    <div className="flex items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2 text-base font-semibold">
                        <Bus className="h-4 w-4 text-primary" /> {bus.busNumber}
                      </CardTitle>
                      <div className="flex items-center gap-2">
                        <Chip tone="slate">{bus.capacity} seats</Chip>
                        <StatusPill active={bus.isActive} />
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2.5">
                      {driver ? (
                        <>
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Avatar name={driver.name} index={idx} size={32} />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-foreground">{driver.name}</p>
                              <p className="text-xs text-muted-foreground">{driver.phone || "No phone"}</p>
                            </div>
                          </div>
                          {driver.phone && (
                            <a href={`tel:${driver.phone}`} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                              <Phone className="h-3 w-3" /> Call
                            </a>
                          )}
                        </>
                      ) : (
                        <span className="text-sm italic text-muted-foreground">No driver assigned</span>
                      )}
                    </div>

                    <div>
                      <p className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                        <MapPin className="h-3 w-3" /> Stops ({busStops.length})
                      </p>
                      {busStops.length === 0 ? (
                        <p className="py-2 text-xs italic text-muted-foreground">No stops configured</p>
                      ) : renderStopList(shown.map((s, i) => ({
                        key: `${s.id}-${i}`, name: s.name, landmark: s.landmark,
                        morning: s.morningTime, evening: s.eveningTime, fee: s.busFee,
                      })))}
                      {busStops.length > 6 && (
                        <button
                          type="button"
                          onClick={() => toggleInSet(setDashExpanded, bus.id!)}
                          className="mt-1 text-xs font-semibold text-primary hover:underline"
                        >
                          {expanded ? "Show less" : `Show all ${busStops.length} stops`}
                        </button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // ── View: Buses ─────────────────────────────────────────────────────────────

  const renderBuses = () => (
    <Card className="border-0 shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Bus className="h-4 w-4 text-primary" /> Bus Fleet
            {!isFetchingData && <span className="text-sm font-normal text-muted-foreground">({buses.length})</span>}
          </CardTitle>
          <CardDescription>{totalSeats} seats in all · {activeBusCount} active</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        {isFetchingData ? (
          <div className="space-y-3">
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        ) : buses.length === 0 ? (
          <EmptyMessage icon={Bus} title="No buses added" hint='Click "Add Bus" to register your first school bus.' />
        ) : (
          <div className="overflow-hidden rounded-xl border border-border">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className={theadCls}>
                  <tr>
                    <Th>Bus No.</Th>
                    <Th>Capacity</Th>
                    <Th>Assigned Driver</Th>
                    <Th>Stops</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Actions</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {buses.map((bus, idx) => {
                    const driver = getAssignedDriver(bus);
                    const busStops = getBusStops(bus.id!, "morningOrder");
                    const busAssignments = assignments
                      .filter((a) => a.busId === bus.id)
                      .sort((a, b) => (a.morningOrder ?? 0) - (b.morningOrder ?? 0));
                    const isOpen = expandedBusId === bus.id;
                    return (
                      <Fragment key={bus.id}>
                        <tr className={cn(rowCls, isOpen && "bg-muted/30")}>
                          <td className="px-4 py-3">
                            <span className="whitespace-nowrap font-semibold text-foreground">{bus.busNumber}</span>
                          </td>
                          <td className="px-4 py-3 text-foreground">{bus.capacity}</td>
                          <td className="px-4 py-3">
                            {driver ? (
                              <div className="flex items-center gap-2.5">
                                <Avatar name={driver.name} index={idx} size={32} />
                                <div>
                                  <p className="whitespace-nowrap font-medium leading-tight text-foreground">{driver.name}</p>
                                  <p className="mt-0.5 text-xs leading-tight text-muted-foreground">{driver.phone}</p>
                                </div>
                              </div>
                            ) : <span className="text-xs italic text-muted-foreground">Unassigned</span>}
                          </td>
                          <td className="px-4 py-3">
                            <div className="space-y-1">
                              <div className="font-semibold text-foreground">{busStops.length}</div>
                              {busStops.slice(0, 2).map((stop, i) => (
                                <div key={`${stop.id}-${i}`} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                  <span className="font-semibold">{i + 1}.</span>
                                  <span className="max-w-[150px] truncate">{stop.name}</span>
                                  <span className="tabular-nums">· {stop.morningTime || "--:--"}</span>
                                </div>
                              ))}
                              {busStops.length > 2 && (
                                <div className="text-[11px] text-muted-foreground">+{busStops.length - 2} more</div>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3"><StatusPill active={bus.isActive} /></td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              <Button variant="outline" size="sm" className="h-8" onClick={() => setExpandedBusId(isOpen ? null : bus.id!)} aria-expanded={isOpen}>
                                {isOpen ? "Hide Stops" : "View Stops"}
                              </Button>
                              <Button variant="outline" size="sm" className="h-8" onClick={() => openAssignStop(bus.id!)}>
                                <Plus className="mr-1 h-3.5 w-3.5" /> Assign Stop
                              </Button>
                              <Button variant="outline" size="icon" className={outlineIcon} title="Edit bus" aria-label="Edit bus" onClick={() => openEditBus(bus)}>
                                <Pencil className="h-4 w-4" />
                              </Button>
                              <Button variant="outline" size="icon" className={cn(outlineIcon, "border-red-200 text-red-500 hover:bg-red-50 hover:text-red-600 dark:border-red-500/30 dark:hover:bg-red-500/10")} title="Delete bus" aria-label="Delete bus" onClick={() => handleDeleteBus(bus.id!)}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-muted/30">
                            <td colSpan={6} className="px-4 py-3">
                              {busAssignments.length === 0 ? (
                                <div className="text-xs italic text-muted-foreground">No stops assigned yet.</div>
                              ) : (
                                <div className="space-y-2">
                                  {busAssignments.map((assignment, i) => {
                                    const stop = stops.find((s) => s.id === assignment.stopId);
                                    if (!stop) return null;
                                    return (
                                      <div key={assignment.id} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                                        <div className="flex min-w-0 items-center gap-2.5">
                                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[10px] font-bold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                                            {i + 1}
                                          </span>
                                          <div className="min-w-0 text-xs">
                                            <div className="truncate font-medium text-foreground">
                                              {stop.name}
                                              {stop.landmark && <span className="ml-1.5 font-normal text-muted-foreground">({stop.landmark})</span>}
                                            </div>
                                            <div className="mt-0.5 flex items-center gap-3">
                                              <TimePair morning={assignment.morningTime} evening={assignment.eveningTime} />
                                              <span className="font-semibold text-emerald-700 dark:text-emerald-300">₹{(stop.busFee || 0).toLocaleString("en-IN")}</span>
                                            </div>
                                          </div>
                                        </div>
                                        <div className="flex shrink-0 gap-1">
                                          <Button variant="ghost" size="icon" className="h-7 w-7" title="Edit timings" aria-label="Edit timings" onClick={() => openEditAssignment(assignment)}>
                                            <Pencil className="h-3.5 w-3.5" />
                                          </Button>
                                          <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-600" title="Remove from bus" aria-label="Remove from bus" onClick={() => handleUnassignStop(assignment.id!)}>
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
      return Array.from(new Set(linked.map((a) => a.busNumber)));
    };

    const normalizedStopQuery = stopFilterQuery.trim().toLowerCase();
    const filteredStops = stops.filter((stop) => {
      const busNames = getAssignedBusNames(stop.id!);
      const isAssigned = busNames[0] !== "Unassigned";

      const byBus =
        stopFilterBusId === "all" ||
        assignments.some((a) => a.stopId === stop.id && a.busId === stopFilterBusId);

      const byAssignment =
        stopFilterAssignment === "all" ||
        (stopFilterAssignment === "assigned" && isAssigned) ||
        (stopFilterAssignment === "unassigned" && !isAssigned);

      const byText =
        !normalizedStopQuery ||
        stop.name.toLowerCase().includes(normalizedStopQuery) ||
        (stop.landmark || "").toLowerCase().includes(normalizedStopQuery) ||
        busNames.some((name) => name.toLowerCase().includes(normalizedStopQuery));

      return byBus && byAssignment && byText;
    });

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput value={stopFilterQuery} onChange={setStopFilterQuery} placeholder="Stop, landmark, or bus number…" />
          <Select value={stopFilterBusId} onValueChange={setStopFilterBusId}>
            <SelectTrigger className="w-[150px] bg-card">
              <Filter className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="All buses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All buses</SelectItem>
              {buses.map((bus) => (
                <SelectItem key={bus.id} value={bus.id!}>{bus.busNumber}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={stopFilterAssignment} onValueChange={(v) => setStopFilterAssignment(v as "all" | "assigned" | "unassigned")}>
            <SelectTrigger className="w-[160px] bg-card">
              <Filter className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="All stops" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stops</SelectItem>
              <SelectItem value="assigned">Assigned</SelectItem>
              <SelectItem value="unassigned">Unassigned ({unassignedStopCount})</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground sm:ml-auto">
            {isFetchingData ? "Loading…" : `${filteredStops.length} of ${stops.length} stops`}
          </p>
        </div>

        <div className={tableWrap}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={theadCls}>
                <tr>
                  <Th>Stop</Th>
                  <Th>Assigned Buses</Th>
                  <Th>Bus Fee / Year</Th>
                  <Th>Location</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {isFetchingData ? (
                  [0, 1, 2, 3].map((i) => (
                    <tr key={i}><td colSpan={5} className="px-4 py-4"><Skeleton className="h-10 w-full rounded-xl" /></td></tr>
                  ))
                ) : filteredStops.length === 0 ? (
                  <tr><td colSpan={5}>
                    <EmptyMessage
                      icon={MapPin}
                      title={stops.length === 0 ? "No stops created yet" : "No stops match current filters"}
                      hint={stops.length === 0 ? "Add your first stop." : "Try changing the bus, assignment or search text."}
                    />
                  </td></tr>
                ) : filteredStops.map((stop) => {
                  const assignedBuses = getAssignedBusNames(stop.id!);
                  const isAssigned = assignedBuses[0] !== "Unassigned";
                  return (
                    <tr key={stop.id} className={rowCls}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-500/15">
                            <MapPin className="h-4 w-4 text-emerald-600" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold leading-tight text-foreground">{stop.name}</p>
                            <p className="mt-0.5 text-xs leading-tight text-muted-foreground">{stop.landmark || "—"}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {isAssigned
                            ? assignedBuses.map((busName) => <Chip key={`${stop.id}-${busName}`} tone="blue" icon={Bus}>{busName}</Chip>)
                            : <Chip tone="amber">Unassigned</Chip>}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-emerald-700 dark:text-emerald-300">
                        {stop.busFee ? `₹${stop.busFee.toLocaleString("en-IN")}` : <span className="font-normal text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        {stop.lat !== 0 && stop.lng !== 0 ? (
                          <a href={mapsLink(stop.lat, stop.lng)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-primary hover:underline">
                            <ExternalLink className="h-3 w-3" /> Open map
                          </a>
                        ) : <span className="text-xs text-muted-foreground">Not set</span>}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Button variant="outline" size="icon" className={outlineIcon} title="Edit stop" aria-label="Edit stop" onClick={() => openEditStop(stop)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="outline" size="icon" className={cn(outlineIcon, "border-red-200 text-red-500 hover:bg-red-50 hover:text-red-600 dark:border-red-500/30 dark:hover:bg-red-500/10")} title="Delete stop" aria-label="Delete stop" onClick={() => handleDeleteStop(stop.id!)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  // ── View: Routes ────────────────────────────────────────────────────────────

  const renderRoutes = () => {
    const normalizedRouteQuery = routeFilterQuery.trim().toLowerCase();
    const filteredRoutes = routes.filter((route) => {
      const byBus = routeFilterBusId === "all" || route.busId === routeFilterBusId;
      const byTrip = routeFilterTripType === "all" || route.tripType === routeFilterTripType;
      const byStatus =
        routeFilterStatus === "all" ||
        (routeFilterStatus === "active" && route.isActive) ||
        (routeFilterStatus === "inactive" && !route.isActive);
      const byText =
        !normalizedRouteQuery ||
        route.routeName.toLowerCase().includes(normalizedRouteQuery) ||
        route.busNumber.toLowerCase().includes(normalizedRouteQuery);
      return byBus && byTrip && byStatus && byText;
    });

    const getStopTimeForTrip = (route: Route, stop: BusStop) => {
      const assignment = assignments.find((a) => a.busId === route.busId && a.stopId === stop.id);
      if (!assignment) return "--:--";
      if (route.tripType === "morning") return assignment.morningTime || "--:--";
      if (route.tripType === "evening") return assignment.eveningTime || "--:--";
      return assignment.morningTime || assignment.eveningTime || "--:--";
    };

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput value={routeFilterQuery} onChange={setRouteFilterQuery} placeholder="Route or bus number…" />
          <Select value={routeFilterBusId} onValueChange={setRouteFilterBusId}>
            <SelectTrigger className="w-[150px] bg-card">
              <Filter className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="All buses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All buses</SelectItem>
              {buses.map((bus) => (
                <SelectItem key={bus.id} value={bus.id!}>{bus.busNumber}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={routeFilterTripType} onValueChange={(v) => setRouteFilterTripType(v as "all" | "morning" | "evening" | "custom")}>
            <SelectTrigger className="w-[150px] bg-card">
              <Filter className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="morning">Morning</SelectItem>
              <SelectItem value="evening">Evening</SelectItem>
              <SelectItem value="custom">Custom</SelectItem>
            </SelectContent>
          </Select>
          <Select value={routeFilterStatus} onValueChange={(v) => setRouteFilterStatus(v as "all" | "active" | "inactive")}>
            <SelectTrigger className="w-[150px] bg-card">
              <Filter className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="All status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All status</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground sm:ml-auto">
            {isFetchingData ? "Loading…" : `${filteredRoutes.length} of ${routes.length} routes`}
          </p>
        </div>

        {isFetchingData ? (
          <div className="grid gap-4">
            <Skeleton className="h-56 rounded-xl" /><Skeleton className="h-56 rounded-xl" />
          </div>
        ) : filteredRoutes.length === 0 ? (
          <Card className="border-0 shadow-sm">
            <CardContent>
              <EmptyMessage
                icon={RouteIcon}
                title={routes.length === 0 ? "No routes created yet" : "No routes match current filters"}
                hint={routes.length === 0 ? <>Click <strong>Add Route</strong> to create a new bus route.</> : "Try changing bus, trip type, status, or search text."}
              />
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-4">
            {buses.map((bus) => {
              const busRoutes = filteredRoutes.filter((r) => r.busId === bus.id);
              if (busRoutes.length === 0) return null;
              const driver = getAssignedDriver(bus);
              return (
                <Card key={bus.id} className="border-0 shadow-sm">
                  <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 pb-3">
                    <CardTitle className="flex items-center gap-2 text-base font-semibold">
                      <Bus className="h-4 w-4 text-primary" /> {bus.busNumber}
                      <span className="text-sm font-normal text-muted-foreground">
                        ({busRoutes.length} route{busRoutes.length === 1 ? "" : "s"})
                      </span>
                    </CardTitle>
                    {driver ? (
                      <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Users className="h-3.5 w-3.5" />
                        <span className="font-medium text-foreground">{driver.name}</span>
                        {driver.phone && <span>{driver.phone}</span>}
                      </span>
                    ) : (
                      <span className="text-xs italic text-muted-foreground">No driver assigned</span>
                    )}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {busRoutes.map((route) => {
                      const routeStops = route.stopIds
                        .map((stopId) => stops.find((s) => s.id === stopId))
                        .filter((s): s is BusStop => Boolean(s));
                      return (
                        <div key={route.id} className="flex items-start gap-3 rounded-xl border border-border bg-muted/30 p-4">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-foreground">{route.routeName}</p>
                              {tripChip(route.tripType)}
                              <StatusPill active={route.isActive} />
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" /> Departs at <strong className="text-foreground">{route.departureTime || "--:--"}</strong>
                              </span>
                              <span>Distance: <strong className="text-foreground">{(route.totalDistanceKm ?? 0).toFixed(2)} km</strong></span>
                              {typeof route.totalDurationMin === "number" && (
                                <span>Duration: <strong className="text-foreground">{route.totalDurationMin} min</strong></span>
                              )}
                              <span><strong className="text-foreground">{routeStops.length}</strong> stop{routeStops.length !== 1 ? "s" : ""}</span>
                            </div>
                            {routeStops.length > 0 && (
                              <div className="mt-3 gap-x-8 rounded-lg border border-border bg-card px-3 py-1.5 sm:columns-2">
                                {routeStops.map((stop, idx) => (
                                  <div key={`${stop.id}-${idx}`} className="flex break-inside-avoid items-center justify-between gap-3 py-1.5">
                                    <div className="flex min-w-0 items-center gap-2">
                                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-50 text-[10px] font-bold text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">
                                        {idx + 1}
                                      </span>
                                      <span className="truncate text-xs font-medium text-foreground">{stop.name}</span>
                                      {(route.uTurnStopIds || []).includes(stop.id!) && (
                                        <span className="shrink-0 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">U-TURN</span>
                                      )}
                                    </div>
                                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{getStopTimeForTrip(route, stop)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <div className="flex shrink-0 gap-2">
                            <Button variant="outline" size="icon" className={outlineIcon} title="Edit route" aria-label="Edit route" onClick={() => openEditRoute(route)}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button variant="outline" size="icon" className={cn(outlineIcon, "border-red-200 text-red-500 hover:bg-red-50 hover:text-red-600 dark:border-red-500/30 dark:hover:bg-red-500/10")} title="Delete route" aria-label="Delete route" onClick={() => handleDeleteRoute(route.id!)}>
                              <Trash2 className="h-4 w-4" />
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
      </div>
    );
  };

  // ── Header action per section ───────────────────────────────────────────────

  const headerAction: Record<TransportView, { label: string; onClick: () => void } | null> = {
    dashboard: null,
    staff: { label: "Add Staff", onClick: () => navigate("/staff/new?role=driver") },
    buses: { label: "Add Bus", onClick: openAddBus },
    stops: { label: "Add Stop", onClick: openAddStop },
    routes: { label: "Add Route", onClick: openAddRoute },
    live: null,
  };
  const action = headerAction[view];

  // ── Main render ─────────────────────────────────────────────────────────────

  return (
    <div className="space-y-5 w-full">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Transport</p>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">{TRANSPORT_VIEWS[view].title}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{TRANSPORT_VIEWS[view].description}</p>
        </div>
        {action && (
          <Button size="sm" className="gap-2" onClick={action.onClick}>
            <Plus className="h-4 w-4" /> {action.label}
          </Button>
        )}
      </div>

      {/* Sections are chosen from the sidebar (Transport → …), which links to /transport?tab=<value>. */}
      {view === "dashboard" && renderDashboard()}
      {view === "staff"     && <TransportStaff />}
      {view === "buses"     && renderBuses()}
      {view === "stops"     && renderStops()}
      {view === "routes"    && renderRoutes()}
      {view === "live"      && <LiveTracking staff={staff} />}

      {/* ── Bus Dialog ── */}
      <Dialog open={busDialogOpen} onOpenChange={setBusDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bus className="h-4 w-4 text-primary" /> {editingBusId ? "Edit Bus" : "Add Bus"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Configure bus number, capacity, and active status.
            </DialogDescription>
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
              <Switch
                id="bus-active"
                checked={busForm.isActive}
                onCheckedChange={(checked) => setBusForm((p) => ({ ...p, isActive: checked }))}
              />
              <Label htmlFor="bus-active" className="text-sm font-normal">Active</Label>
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
            <DialogTitle className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" /> {editingStopId ? "Edit Stop" : "Add Stop"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Set stop location, name, landmark, and bus fee details.
            </DialogDescription>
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
              {stopForm.name.trim().length > 0 && matchedStopNames.length > 0 && (
                <div className="mt-2 rounded-md border border-amber-200 bg-amber-50/50 p-2">
                  <p className="text-[11px] font-medium text-amber-800 mb-1">Similar stop names</p>
                  <div className="flex flex-wrap gap-1.5">
                    {matchedStopNames.map((match) => (
                      <button
                        key={match.id}
                        type="button"
                        onClick={() => setStopForm((p) => ({ ...p, name: match.name }))}
                        className="text-xs px-2 py-1 rounded border border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
                        title={match.landmark ? `Landmark: ${match.landmark}` : ""}
                      >
                        {match.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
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
            <DialogTitle className="flex items-center gap-2">
              <MapPinned className="h-4 w-4 text-primary" /> {editingAssignmentId ? "Edit Assigned Stop" : "Assign Stop To Bus"}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Assign a master stop to a bus and set pickup and drop timings.
            </DialogDescription>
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
                              <span className="font-medium">{stop.name}</span>
                              <span className="text-[11px] text-muted-foreground">
                                {stop.landmark ? `${stop.landmark} · ` : ""}On {assignments.filter((a) => a.stopId === stop.id).length} bus(es)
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
                  <Sun className="h-3.5 w-3.5 text-amber-500" /> Morning Pickup
                </Label>
                <Input type="time" value={assignMorningTime} onChange={(e) => setAssignMorningTime(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="flex items-center gap-1">
                  <Moon className="h-3.5 w-3.5 text-indigo-500" /> Evening Drop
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
        onOpenChange={async (open) => {
          setRouteDialogOpen(open);
          if (!open) {
            setPendingCheckpointSegment(null);
            setRouteFullscreen(false);
            await setBrowserFullscreen(false);
          }
        }}
      >
        <DialogContent className={routeFullscreen ? "w-screen max-w-none h-screen overflow-hidden rounded-none" : "sm:max-w-2xl max-h-[90vh] overflow-y-auto"}>
          <DialogHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <DialogTitle className="flex items-center gap-2">
                <RouteIcon className="h-4 w-4 text-primary" /> {editingRouteId ? "Edit Route" : "Add Route"}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Build route sequence, checkpoints, and map path for the selected bus.
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8"
              onClick={() => { void handleToggleRouteFullscreen(); }}
            >
              {routeFullscreen ? <Minimize2 className="h-4 w-4 mr-1" /> : <Maximize2 className="h-4 w-4 mr-1" />}
              {routeFullscreen ? "Exit Fullscreen" : "Fullscreen"}
            </Button>
          </DialogHeader>
          <div className={routeFullscreen ? "grid gap-3 py-2 h-[calc(100vh-132px)] overflow-hidden" : "grid gap-4 py-2"}>
            {!routeFullscreen && (
              <>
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
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
            </div>

            <div className="flex items-center gap-2">
              <Switch
                id="loop-to-start"
                checked={Boolean(routeForm.loopToStart)}
                onCheckedChange={(loopToStart) => setRouteForm((p) => ({
                  ...p,
                  loopToStart,
                  checkpoints: sanitizeCheckpointsForStopSequence(p.stopIds, p.checkpoints || [], loopToStart),
                }))}
              />
              <Label htmlFor="loop-to-start" className="text-sm font-normal">Return to starting stop</Label>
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
                              <TimePair morning={assignment.morningTime} evening={assignment.eveningTime} />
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
              </>
            )}

            {routeFullscreen ? (
              <div className="flex h-full min-h-0">
                <div className="flex-1 h-full min-h-0 pr-2">
                  <div className="space-y-1 h-full flex flex-col">
                    <Label>Route Path</Label>
                    <div className="flex-1 min-h-0">
                      <RouteMap
                        key={`route-map-full-${routeFullscreen ? "1" : "0"}-${routeForm.stopIds.join("|")}`}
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
                              isUTurn: routeForm.stopIds[idx - 1] === stopId || routeForm.stopIds[idx + 1] === stopId,
                            } as RouteStop;
                          })
                          .filter((s): s is RouteStop => Boolean(s))
                        }
                        uTurnStopIds={routeForm.uTurnStopIds || []}
                        loopToStart={Boolean(routeForm.loopToStart)}
                        checkpoints={sanitizeCheckpointsForStopSequence(routeForm.stopIds, routeForm.checkpoints || [], Boolean(routeForm.loopToStart))}
                        encodedPolyline={routeForm.encodedPolyline}
                        activeCheckpointSegment={pendingCheckpointSegment}
                        compareWithRoutes={getComparisonRoutesForMap()}
                        editable
                        mapHeight="calc(100vh - 220px)"
                        onStopMove={handleMoveRouteStop}
                        onMapClickForCheckpoint={handleMapClickForCheckpoint}
                        onCheckpointMove={handleMoveCheckpoint}
                      />
                    </div>
                  </div>
                </div>

                <div
                  role="separator"
                  aria-orientation="vertical"
                  className="w-1.5 h-full rounded bg-border/80 hover:bg-primary/40 cursor-col-resize"
                  onMouseDown={() => setIsResizingRouteSidebar(true)}
                />

                <div
                  className="h-full min-h-0 pl-2"
                  style={{ width: `${routeSidebarWidth}px`, minWidth: "260px", maxWidth: "55vw" }}
                >
                  <div className="space-y-2 h-full overflow-y-auto pr-1">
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
                                      <TimePair morning={assignment.morningTime} evening={assignment.eveningTime} />
                                    </div>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </CommandList>
                          </Command>
                        </PopoverContent>
                      </Popover>
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        id="loop-to-start-fullscreen"
                        checked={Boolean(routeForm.loopToStart)}
                        onCheckedChange={(loopToStart) => setRouteForm((p) => ({
                          ...p,
                          loopToStart,
                          checkpoints: sanitizeCheckpointsForStopSequence(p.stopIds, p.checkpoints || [], loopToStart),
                        }))}
                      />
                      <Label htmlFor="loop-to-start-fullscreen" className="text-xs font-normal">Return to starting stop</Label>
                    </div>

                    <div className="space-y-1">
                      <Label>Selected Route Sequence * ({routeForm.stopIds.length})</Label>
                      {isRouteMetricsCalculating && (
                        <p className="text-[11px] text-amber-700">Calculating metrics...</p>
                      )}
                      <div className="space-y-1.5 max-h-[42vh] overflow-y-auto rounded-xl border border-border bg-muted/30 p-2">
                        {routeForm.stopIds.length === 0 && (
                          <p className="text-xs text-muted-foreground">Add stops from above. Use U-turn toggle without duplicating stops.</p>
                        )}
                        {routeForm.stopIds.map((stopId, idx) => {
                          const stop = stops.find((s) => s.id === stopId);
                          const assignment = assignments.find((a) => a.busId === routeForm.busId && a.stopId === stopId);
                          const nextStopId = routeForm.stopIds[idx + 1];
                          const leg = nextStopId ? getLegMetric(stopId, nextStopId) : undefined;
                          if (!stop) return null;
                          return (
                            <div key={`${stopId}-${idx}`} className="group flex flex-col gap-1 rounded-lg border border-border bg-card px-2 py-1.5 transition-colors hover:border-primary/30">
                              <div className="text-xs">
                                <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-accent-foreground">{idx + 1}</span><span className="font-semibold">{stop.name}</span>
                                {isUTurnIndex(idx) && (
                                  <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">U-TURN</span>
                                )}
                                <span className="ml-2 text-muted-foreground">
                                  {routeForm.tripType === "morning"
                                    ? (assignment?.morningTime || "--:--")
                                    : routeForm.tripType === "evening"
                                      ? (assignment?.eveningTime || "--:--")
                                      : (assignment?.morningTime || assignment?.eveningTime || "--:--")}
                                </span>
                              </div>
                              {leg && (
                                <div className="text-[11px] text-muted-foreground">
                                  to next: {leg.distanceKm.toFixed(2)} km
                                  {typeof leg.durationMin === "number" && ` · ${leg.durationMin} min`}
                                </div>
                              )}
                              <div className="flex items-center gap-1 flex-wrap opacity-90 group-hover:opacity-100">
                                <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === 0} onClick={() => moveRouteStop(idx, "up")}>↑</Button>
                                <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === routeForm.stopIds.length - 1} onClick={() => moveRouteStop(idx, "down")}>↓</Button>
                                <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => addUTurnAfter(idx)}>{isUTurnIndex(idx) ? "U-turn Off" : "U-turn"}</Button>
                                {idx < routeForm.stopIds.length - 1 && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-6 text-[10px] border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                    onClick={() => startAddCheckpointBetween(stopId, routeForm.stopIds[idx + 1])}
                                  >
                                    Checkpoint
                                  </Button>
                                )}
                                <Button size="icon" variant="ghost" className="h-6 w-6 text-red-500" onClick={() => removeStopFromRoute(idx)}>×</Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {routeForm.loopToStart && routeForm.stopIds.length > 2 && (
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                          onClick={() => startAddCheckpointBetween(routeForm.stopIds[routeForm.stopIds.length - 1], routeForm.stopIds[0])}
                        >
                          Add loop checkpoint (last to first)
                        </Button>
                      </div>
                    )}

                    {(routeForm.checkpoints || []).length > 0 && (
                      <div className="space-y-1">
                        <Label>Checkpoints ({(routeForm.checkpoints || []).length})</Label>
                        <div className="space-y-1 max-h-[26vh] overflow-y-auto border rounded p-2">
                          {(routeForm.checkpoints || []).map((checkpoint, idx) => {
                            const fromStop = stops.find((s) => s.id === checkpoint.fromStopId);
                            const toStop = stops.find((s) => s.id === checkpoint.toStopId);
                            return (
                              <div key={checkpoint.id} className="flex items-center justify-between rounded border bg-background px-2 py-1.5">
                                <div className="text-xs">
                                  <span className="font-semibold text-emerald-700">CP {idx + 1}</span>
                                  <span className="ml-2 text-slate-700">{fromStop?.name || "Unknown"} to {toStop?.name || "Unknown"}</span>
                                </div>
                                <Button size="icon" variant="ghost" className="h-6 w-6 text-red-500" onClick={() => handleDeleteCheckpoint(checkpoint.id)}>×</Button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {pendingCheckpointSegment && (
                      <div className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 px-2 py-1.5">
                        <p className="text-xs text-emerald-800 font-medium">
                          Checkpoint mode: click map to place point.
                        </p>
                        <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => setPendingCheckpointSegment(null)}>
                          Cancel
                        </Button>
                      </div>
                    )}

                    <div className="rounded border bg-muted/30 px-2 py-1.5 text-[11px] text-muted-foreground">
                      Total: {(routeMetricsPreview.legMetrics.length > 0 ? routeMetricsPreview.totalDistanceKm : (routeForm.totalDistanceKm ?? 0)).toFixed(2)} km
                      {typeof (routeMetricsPreview.legMetrics.length > 0 ? routeMetricsPreview.totalDurationMin : routeForm.totalDurationMin) === "number"
                        && ` · ${routeMetricsPreview.legMetrics.length > 0 ? routeMetricsPreview.totalDurationMin : routeForm.totalDurationMin} min`}
                    </div>

                    <p className="text-[11px] text-muted-foreground">Drag the divider left/right to resize this panel.</p>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <Label>Selected Route Sequence * ({routeForm.stopIds.length})</Label>
                  {isRouteMetricsCalculating && (
                    <p className="text-[11px] text-amber-700">Calculating metrics...</p>
                  )}
                  <div className="space-y-1.5 max-h-56 overflow-y-auto rounded-xl border border-border bg-muted/30 p-2">
                    {routeForm.stopIds.length === 0 && (
                      <p className="text-xs text-muted-foreground">Add stops from above. Use U-turn toggle without duplicating stops.</p>
                    )}
                    {routeForm.stopIds.map((stopId, idx) => {
                      const stop = stops.find((s) => s.id === stopId);
                      const assignment = assignments.find((a) => a.busId === routeForm.busId && a.stopId === stopId);
                      const nextStopId = routeForm.stopIds[idx + 1];
                      const leg = nextStopId ? getLegMetric(stopId, nextStopId) : undefined;
                      if (!stop) return null;
                      return (
                        <div key={`${stopId}-${idx}`} className="group flex items-center justify-between rounded-lg border border-border bg-card px-2 py-1.5 transition-colors hover:border-primary/30">
                          <div className="text-xs">
                            <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-accent-foreground">{idx + 1}</span><span className="font-semibold">{stop.name}</span>
                            {isUTurnIndex(idx) && (
                              <span className="ml-2 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">U-TURN</span>
                            )}
                            <span className="ml-2 text-muted-foreground">
                              {routeForm.tripType === "morning"
                                ? (assignment?.morningTime || "--:--")
                                : routeForm.tripType === "evening"
                                  ? (assignment?.eveningTime || "--:--")
                                  : (assignment?.morningTime || assignment?.eveningTime || "--:--")}
                            </span>
                            {leg && (
                              <span className="ml-2 text-muted-foreground">
                                · {leg.distanceKm.toFixed(2)} km{typeof leg.durationMin === "number" ? ` / ${leg.durationMin} min` : ""}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1 opacity-90 group-hover:opacity-100">
                            <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === 0} onClick={() => moveRouteStop(idx, "up")}>↑</Button>
                            <Button size="icon" variant="ghost" className="h-6 w-6" disabled={idx === routeForm.stopIds.length - 1} onClick={() => moveRouteStop(idx, "down")}>↓</Button>
                            <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => addUTurnAfter(idx)}>{isUTurnIndex(idx) ? "U-turn Off" : "U-turn"}</Button>
                            {idx < routeForm.stopIds.length - 1 && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-6 text-[10px] border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                onClick={() => startAddCheckpointBetween(stopId, routeForm.stopIds[idx + 1])}
                              >
                                Checkpoint
                              </Button>
                            )}
                            <Button size="icon" variant="ghost" className="h-6 w-6 text-red-500" onClick={() => removeStopFromRoute(idx)}>×</Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {routeForm.loopToStart && routeForm.stopIds.length > 2 && (
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      onClick={() => startAddCheckpointBetween(routeForm.stopIds[routeForm.stopIds.length - 1], routeForm.stopIds[0])}
                    >
                      Add loop checkpoint (last stop to first stop)
                    </Button>
                  </div>
                )}

                {(routeForm.checkpoints || []).length > 0 && (
                  <div className="space-y-1">
                    <Label>Checkpoints ({(routeForm.checkpoints || []).length})</Label>
                    <div className="space-y-1 max-h-36 overflow-y-auto border rounded p-2">
                      {(routeForm.checkpoints || []).map((checkpoint, idx) => {
                        const fromStop = stops.find((s) => s.id === checkpoint.fromStopId);
                        const toStop = stops.find((s) => s.id === checkpoint.toStopId);
                        return (
                          <div key={checkpoint.id} className="flex items-center justify-between rounded border bg-background px-2 py-1.5">
                            <div className="text-xs">
                              <span className="font-semibold text-emerald-700">CP {idx + 1}</span>
                              <span className="ml-2 text-slate-700">{fromStop?.name || "Unknown"} to {toStop?.name || "Unknown"}</span>
                              <span className="ml-2 text-muted-foreground">({checkpoint.lat.toFixed(5)}, {checkpoint.lng.toFixed(5)})</span>
                            </div>
                            <Button size="icon" variant="ghost" className="h-6 w-6 text-red-500" onClick={() => handleDeleteCheckpoint(checkpoint.id)}>×</Button>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[11px] text-muted-foreground">Green checkpoints force expected road path only where needed between two stops.</p>
                  </div>
                )}

                {pendingCheckpointSegment && (
                  <div className="flex items-center justify-between rounded border border-emerald-200 bg-emerald-50 px-2 py-1.5">
                    <p className="text-xs text-emerald-800 font-medium">
                      Checkpoint mode: click map to place point for selected segment.
                    </p>
                    <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => setPendingCheckpointSegment(null)}>
                      Cancel
                    </Button>
                  </div>
                )}

                {/* Route map visualization */}
                {routeForm.stopIds.length > 0 && (
                  <div className="space-y-1">
                    <Label>Route Path</Label>
                    <RouteMap
                      key={`route-map-normal-${routeFullscreen ? "1" : "0"}-${routeForm.stopIds.join("|")}`}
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
                            isUTurn: routeForm.stopIds[idx - 1] === stopId || routeForm.stopIds[idx + 1] === stopId,
                          } as RouteStop;
                        })
                        .filter((s): s is RouteStop => Boolean(s))
                      }
                      uTurnStopIds={routeForm.uTurnStopIds || []}
                      loopToStart={Boolean(routeForm.loopToStart)}
                      checkpoints={sanitizeCheckpointsForStopSequence(routeForm.stopIds, routeForm.checkpoints || [], Boolean(routeForm.loopToStart))}
                      encodedPolyline={routeForm.encodedPolyline}
                      activeCheckpointSegment={pendingCheckpointSegment}
                      compareWithRoutes={getComparisonRoutesForMap()}
                      editable
                      onStopMove={handleMoveRouteStop}
                      onMapClickForCheckpoint={handleMapClickForCheckpoint}
                      onCheckpointMove={handleMoveCheckpoint}
                    />
                  </div>
                )}
              </>
            )}

            {!routeFullscreen && (
              <div className="flex items-center gap-2">
                <Switch
                  id="active"
                  checked={routeForm.isActive}
                  onCheckedChange={(checked) => setRouteForm((p) => ({ ...p, isActive: checked }))}
                />
                <Label htmlFor="active" className="text-sm font-normal">Active</Label>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRouteDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveRoute} disabled={routeLoading}>{routeLoading ? "Saving…" : "Save Route"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bus fee of a stop changed → offer to update the students at that stop. */}
      <StopFeeApplyDialog changes={stopFeeChanges} onClose={() => setStopFeeChanges(null)} />
    </div>
  );
};

export default Transport;
