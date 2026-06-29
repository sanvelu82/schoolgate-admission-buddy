import { useState, useEffect } from "react";
import { StudentFormData } from "@/lib/admissionTypes";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { subscribeBuses, subscribeStops, type Bus, type BusStop, subscribeBusStopAssignments, type BusStopAssignment, subscribeRoutes, type Route } from "@/lib/transportService";
import { Badge } from "@/components/ui/badge";
import { Bus, Check, ChevronsUpDown, IndianRupee, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step7Transport = ({ data, onChange }: Props) => {
  const [stops, setStops] = useState<BusStop[]>([]);
  const [buses, setBuses] = useState<Bus[]>([]);
  const [assignments, setAssignments] = useState<BusStopAssignment[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [stopPickerOpen, setStopPickerOpen] = useState(false);
  const [selectedBusId, setSelectedBusId] = useState<string>("");

  useEffect(() => {
    if (data.stopId && stops.length > 0 && buses.length > 0 && !selectedBusId) {
      // 1. Try to find the exact bus explicitly saved for this student
      if (data.vanNumber) {
        const savedBus = buses.find(b => b.busNumber === data.vanNumber);
        if (savedBus) {
          setSelectedBusId(savedBus.id!);
          return;
        }
      }

      // 2. Fall back to the first assignment for this stop
      const assignment = assignments.find((a) => a.stopId === data.stopId);
      if (assignment) {
        setSelectedBusId(assignment.busId);
      } else {
        const route = routes.find((r) => r.stopIds.includes(data.stopId));
        if (route) {
          setSelectedBusId(route.busId);
        } else {
          const stop = stops.find((s) => s.id === data.stopId);
          if (stop?.busId) setSelectedBusId(stop.busId);
        }
      }
    }
  }, [data.stopId, data.vanNumber, stops, buses, assignments, routes, selectedBusId]);

  const filteredStops = selectedBusId 
    ? stops.filter((s) => 
        assignments.some((a) => a.stopId === s.id && a.busId === selectedBusId) || 
        routes.some((r) => r.busId === selectedBusId && r.stopIds.includes(s.id!)) ||
        s.busId === selectedBusId
      ) 
    : [];

  useEffect(() => {
    const unsubscribeStops = subscribeStops(setStops);
    const unsubscribeBuses = subscribeBuses(setBuses);
    const unsubscribeAssignments = subscribeBusStopAssignments(setAssignments);
    const unsubscribeRoutes = subscribeRoutes(setRoutes);
    return () => {
      unsubscribeStops();
      unsubscribeBuses();
      unsubscribeAssignments();
      unsubscribeRoutes();
    };
  }, []);

  const getBusNumber = (stop: BusStop) => {
    if (selectedBusId) {
      const bus = buses.find((b) => b.id === selectedBusId);
      if (bus) return bus.busNumber;
    }
    const assignment = assignments.find((a) => a.stopId === stop.id);
    const route = routes.find((r) => r.stopIds.includes(stop.id!));
    const busId = assignment ? assignment.busId : (route ? route.busId : stop.busId);
    return buses.find((b) => b.id === busId)?.busNumber || stop.busNumber || "";
  };

  const handleStopSelect = (stopId: string) => {
    if (stopId === "__none__") {
      onChange({
        stopId: "",
        vanNumber: "",
        pickupLocation: "",
        vanFee: 0,
        totalFee: data.academicFee + data.additionalFees.reduce((s, f) => s + f.amount, 0),
        finalFee:
          data.academicFee +
          data.additionalFees.reduce((s, f) => s + f.amount, 0) -
          data.rteAmount -
          (data.scholarshipAmount || 0),
      });
      return;
    }
    const stop = stops.find((s) => s.id === stopId);
    if (!stop) return;
    const baseFee = data.academicFee + data.additionalFees.reduce((s, f) => s + f.amount, 0);
    const total = baseFee + (stop.busFee ?? 0);
    onChange({
      stopId: stop.id!,
      vanNumber: getBusNumber(stop),
      pickupLocation: stop.name,
      vanFee: stop.busFee ?? 0,
      totalFee: total,
      finalFee: total - data.rteAmount - (data.scholarshipAmount || 0),
    });
  };

  const handleTransportChange = (v: string) => {
    if (v === "No") {
      const base = data.academicFee + data.additionalFees.reduce((s, f) => s + f.amount, 0);
      onChange({
        transportRequired: "No",
        stopId: "",
        vanFee: 0,
        vanNumber: "",
        pickupLocation: "",
        dropLocation: "",
        totalFee: base,
        finalFee: base - data.rteAmount - (data.scholarshipAmount || 0),
      });
    } else {
      onChange({ transportRequired: v });
    }
  };

  const selectedStop = stops.find((s) => s.id === data.stopId);
  const selectedBusNumber = selectedStop ? getBusNumber(selectedStop) : "";

  const stopLabel = (stop: BusStop) => {
    const busNo = getBusNumber(stop) || "—";
    const landmark = stop.landmark ? ` (${stop.landmark})` : "";
    return `${stop.name}${landmark} · Bus ${busNo} · ₹${stop.busFee ?? 0}/yr`;
  };

  return (
    <div className="animate-fade-in space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Transport Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormField label="Transport Required" required>
            <Select value={data.transportRequired} onValueChange={handleTransportChange}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Yes">Yes</SelectItem>
                <SelectItem value="No">No</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          {data.transportRequired === "Yes" && (
            <>
              <FormField label="Select Bus" required>
                <Select
                  value={selectedBusId}
                  onValueChange={(val) => {
                    setSelectedBusId(val);
                    if (data.stopId) handleStopSelect("__none__");
                  }}
                >
                  <SelectTrigger className="w-full max-w-md"><SelectValue placeholder="Choose a bus..." /></SelectTrigger>
                  <SelectContent>
                    {buses.map((b) => (
                      <SelectItem key={b.id} value={b.id!}>{b.busNumber}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              {selectedBusId && (
                <FormField label="Select Bus Stop" required>
                  {filteredStops.length === 0 ? (
                    <p className="text-sm text-muted-foreground italic">
                      No stops configured for this bus.
                    </p>
                  ) : (
                    <Popover open={stopPickerOpen} onOpenChange={setStopPickerOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          variant="outline"
                          role="combobox"
                          aria-expanded={stopPickerOpen}
                          className="w-full max-w-md justify-between"
                        >
                          {selectedStop ? stopLabel(selectedStop) : "Choose a stop..."}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-[420px] p-0" align="start">
                        <Command>
                          <CommandInput placeholder="Search stop, bus, landmark..." />
                          <CommandList>
                            <CommandEmpty>No stop found.</CommandEmpty>
                            <CommandGroup>
                              <CommandItem
                                value="none"
                                onSelect={() => {
                                  handleStopSelect("__none__");
                                  setStopPickerOpen(false);
                                }}
                              >
                                <Check className={cn("mr-2 h-4 w-4", !selectedStop ? "opacity-100" : "opacity-0")} />
                                — Select a stop —
                              </CommandItem>
                              {filteredStops.map((stop) => (
                                <CommandItem
                                  key={stop.id}
                                  value={`${stop.name} ${stop.landmark || ""} ${getBusNumber(stop)} ${stop.busFee ?? 0}`}
                                  onSelect={() => {
                                    handleStopSelect(stop.id!);
                                    setStopPickerOpen(false);
                                  }}
                                >
                                  <Check className={cn("mr-2 h-4 w-4", data.stopId === stop.id ? "opacity-100" : "opacity-0")} />
                                  {stopLabel(stop)}
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  )}
                </FormField>
              )}

              {selectedStop && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg border bg-muted/30">
                  <div className="flex items-center gap-2 text-sm">
                    <Bus className="h-4 w-4 text-blue-500 shrink-0" />
                    <div>
                      <p className="text-xs text-muted-foreground">Bus Number</p>
                      <p className="font-medium">{selectedBusNumber || "—"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="h-4 w-4 text-emerald-500 shrink-0" />
                    <div>
                      <p className="text-xs text-muted-foreground">Pickup Stop</p>
                      <p className="font-medium">{selectedStop.name}</p>
                      {selectedStop.landmark && (
                        <p className="text-xs text-muted-foreground">{selectedStop.landmark}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    <IndianRupee className="h-4 w-4 text-emerald-600 shrink-0" />
                    <div>
                      <p className="text-xs text-muted-foreground">Yearly Bus Fee</p>
                      <p className="font-bold text-emerald-700 text-base">₹{selectedStop.busFee ?? 0}</p>
                      <Badge variant="secondary" className="text-[10px] mt-0.5">Auto-added to fees</Badge>
                    </div>
                  </div>
                  {(selectedStop.morningTime || selectedStop.eveningTime) && (
                    <div className="col-span-full flex gap-6 text-xs text-muted-foreground pt-1 border-t">
                      {selectedStop.morningTime && <span>🌅 Morning pickup: <strong>{selectedStop.morningTime}</strong></span>}
                      {selectedStop.eveningTime && <span>🌇 Evening drop: <strong>{selectedStop.eveningTime}</strong></span>}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

