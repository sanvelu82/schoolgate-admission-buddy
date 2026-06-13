import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, BellRing } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  addStopAlertGroup,
  deleteStopAlertGroup,
  updateStopAlertGroup,
  type Bus,
  type BusStop,
  type Route,
  type StopAlertGroup,
} from "@/lib/transportService";

type Props = {
  buses: Bus[];
  routes: Route[];
  stops: BusStop[];
  groups: StopAlertGroup[];
};

type GroupForm = {
  name: string;
  routeId: string;
  triggerStopId: string;
  targetStopIds: string[];
  cooldownMinutes: number;
  isActive: boolean;
};

const EMPTY_FORM: GroupForm = {
  name: "",
  routeId: "",
  triggerStopId: "",
  targetStopIds: [],
  cooldownMinutes: 15,
  isActive: true,
};

export function AlertGroupsConfig({ buses, routes, stops, groups }: Props) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<GroupForm>(EMPTY_FORM);

  const stopById = useMemo(() => {
    const map = new Map<string, BusStop>();
    stops.forEach((s) => {
      if (s.id) map.set(s.id, s);
    });
    return map;
  }, [stops]);

  const routeById = useMemo(() => {
    const map = new Map<string, Route>();
    routes.forEach((r) => {
      if (r.id) map.set(r.id, r);
    });
    return map;
  }, [routes]);

  const selectedRoute = form.routeId ? routeById.get(form.routeId) : undefined;
  const routeStopIds = selectedRoute?.stopIds ?? [];

  const routeStops = routeStopIds
    .map((stopId) => stopById.get(stopId))
    .filter((stop): stop is BusStop => Boolean(stop && stop.id));

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (group: StopAlertGroup) => {
    setEditingId(group.id ?? null);
    setForm({
      name: group.name,
      routeId: group.routeId,
      triggerStopId: group.triggerStopId,
      targetStopIds: group.targetStopIds ?? [],
      cooldownMinutes: group.cooldownMinutes ?? 15,
      isActive: group.isActive,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.routeId) {
      toast.error("Route is required");
      return;
    }
    if (!form.triggerStopId) {
      toast.error("Trigger stop is required");
      return;
    }
    if (form.targetStopIds.length === 0) {
      toast.error("Select at least one target stop");
      return;
    }

    const route = routeById.get(form.routeId);
    if (!route?.id || !route.busId) {
      toast.error("Selected route is invalid");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name: form.name.trim() || "Stop Alert Group",
        routeId: route.id,
        busId: route.busId,
        triggerStopId: form.triggerStopId,
        targetStopIds: form.targetStopIds,
        cooldownMinutes: form.cooldownMinutes,
        isActive: form.isActive,
      };

      if (editingId) {
        await updateStopAlertGroup(editingId, payload);
        toast.success("Alert group updated");
      } else {
        await addStopAlertGroup(payload);
        toast.success("Alert group created");
      }
      setDialogOpen(false);
    } catch {
      toast.error("Failed to save alert group");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this alert group?")) return;
    try {
      await deleteStopAlertGroup(id);
      toast.success("Alert group deleted");
    } catch {
      toast.error("Failed to delete alert group");
    }
  };

  const routeLabel = (routeId: string) => routeById.get(routeId)?.routeName ?? "Unknown route";
  const stopLabel = (stopId: string) => stopById.get(stopId)?.name ?? "Unknown stop";
  const busLabel = (busId: string) => buses.find((b) => b.id === busId)?.busNumber ?? busId;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <BellRing className="h-5 w-5" />
              Stop Alert Groups
            </CardTitle>
            <Button onClick={openAdd} className="gap-2">
              <Plus className="h-4 w-4" />
              Add Alert Group
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {groups.length === 0 && (
            <div className="h-44 grid place-items-center rounded-md border text-sm text-muted-foreground">
              No alert groups configured yet.
            </div>
          )}

          {groups.length > 0 && (
            <div className="space-y-3">
              {groups.map((group) => (
                <div key={group.id} className="rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{group.name}</p>
                      <Badge variant={group.isActive ? "default" : "secondary"}>
                        {group.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEdit(group)} className="gap-1">
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      {group.id && (
                        <Button variant="outline" size="sm" onClick={() => handleDelete(group.id!)} className="gap-1">
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 text-sm text-muted-foreground space-y-1">
                    <p>Bus: {busLabel(group.busId)} | Route: {routeLabel(group.routeId)}</p>
                    <p>Trigger: {stopLabel(group.triggerStopId)}</p>
                    <p>Targets: {group.targetStopIds.map((id) => stopLabel(id)).join(", ")}</p>
                    <p>Cooldown: {group.cooldownMinutes ?? 15} min</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit Alert Group" : "Create Alert Group"}</DialogTitle>
            <DialogDescription>
              Configure which stops should be alerted when bus crosses a trigger stop.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Group Name</Label>
              <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            </div>

            <div className="space-y-1.5">
              <Label>Route</Label>
              <Select
                value={form.routeId || undefined}
                onValueChange={(value) =>
                  setForm((prev) => ({
                    ...prev,
                    routeId: value,
                    triggerStopId: "",
                    targetStopIds: [],
                  }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select route" />
                </SelectTrigger>
                <SelectContent>
                  {routes
                    .filter((r) => r.id)
                    .map((route) => (
                      <SelectItem key={route.id} value={route.id!}>
                        {route.routeName} ({busLabel(route.busId)})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Trigger Stop</Label>
              <Select
                value={form.triggerStopId || undefined}
                onValueChange={(value) => setForm((prev) => ({ ...prev, triggerStopId: value }))}
                disabled={routeStops.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select trigger stop" />
                </SelectTrigger>
                <SelectContent>
                  {routeStops.map((stop) => (
                    <SelectItem key={stop.id} value={stop.id!}>
                      {stop.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Target Stops</Label>
              <div className="max-h-44 overflow-auto rounded-md border p-2 space-y-1">
                {routeStops.map((stop) => {
                  const checked = form.targetStopIds.includes(stop.id!);
                  return (
                    <label key={stop.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const checkedNow = e.target.checked;
                          setForm((prev) => ({
                            ...prev,
                            targetStopIds: checkedNow
                              ? [...prev.targetStopIds, stop.id!]
                              : prev.targetStopIds.filter((id) => id !== stop.id),
                          }));
                        }}
                      />
                      <span>{stop.name}</span>
                    </label>
                  );
                })}
                {routeStops.length === 0 && (
                  <p className="text-xs text-muted-foreground">Select route to choose targets.</p>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Cooldown Minutes</Label>
              <Input
                type="number"
                min={1}
                value={form.cooldownMinutes}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    cooldownMinutes: Math.max(1, Number(e.target.value || 15)),
                  }))
                }
              />
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
              />
              Active
            </label>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={loading}>{loading ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
