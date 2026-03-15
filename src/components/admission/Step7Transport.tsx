import { useState, useEffect } from "react";
import { StudentFormData } from "@/lib/admissionTypes";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { subscribeBuses, subscribeStops, type Bus, type BusStop } from "@/lib/transportService";
import { Badge } from "@/components/ui/badge";
import { Bus, MapPin, IndianRupee } from "lucide-react";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step7Transport = ({ data, onChange }: Props) => {
  const [stops, setStops] = useState<BusStop[]>([]);
  const [buses, setBuses] = useState<Bus[]>([]);

  useEffect(() => {
    const unsubscribeStops = subscribeStops(setStops);
    const unsubscribeBuses = subscribeBuses(setBuses);
    return () => {
      unsubscribeStops();
      unsubscribeBuses();
    };
  }, []);

  const getBusNumber = (stop: BusStop) => {
    return buses.find((b) => b.id === stop.busId)?.busNumber || stop.busNumber || "";
  };

  const handleStopSelect = (stopId: string) => {
    if (stopId === "__none__") {
      onChange({
        stopId: "",
        vanNumber: "",
        pickupLocation: "",
        vanFee: 0,
        totalFee: data.academicFee + data.additionalFees.reduce((s, f) => s + f.amount, 0),
        finalFee: data.academicFee + data.additionalFees.reduce((s, f) => s + f.amount, 0) - data.rteAmount,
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
      finalFee: total - data.rteAmount,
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
        finalFee: base - data.rteAmount,
      });
    } else {
      onChange({ transportRequired: v });
    }
  };

  const selectedStop = stops.find((s) => s.id === data.stopId);
  const selectedBusNumber = selectedStop ? getBusNumber(selectedStop) : "";

  // Group stops by bus for the dropdown
  const busGroups = stops.reduce<Record<string, BusStop[]>>((acc, stop) => {
    const key = getBusNumber(stop) || stop.busId;
    if (!acc[key]) acc[key] = [];
    acc[key].push(stop);
    return acc;
  }, {});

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
              <FormField label="Select Bus Stop" required>
                {stops.length === 0 ? (
                  <p className="text-sm text-muted-foreground italic">
                    No stops configured yet. Please add stops in Transport → Manage Stops.
                  </p>
                ) : (
                  <Select value={data.stopId || "__none__"} onValueChange={handleStopSelect}>
                    <SelectTrigger className="w-full max-w-md">
                      <SelectValue placeholder="Choose a stop…" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">— Select a stop —</SelectItem>
                      {Object.entries(busGroups).map(([busNum, groupStops]) => (
                        <div key={busNum}>
                          <div className="px-2 py-1.5 text-xs font-semibold text-muted-foreground flex items-center gap-1.5 bg-muted/40">
                            <Bus className="h-3 w-3" /> Bus {busNum}
                          </div>
                          {groupStops.map((stop) => (
                            <SelectItem key={stop.id} value={stop.id!}>
                              {stop.name}{stop.landmark ? ` (${stop.landmark})` : ""} — ₹{stop.busFee ?? 0}/yr
                            </SelectItem>
                          ))}
                        </div>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>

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

