import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { subscribeBuses, subscribeStops, subscribeBusStopAssignments, subscribeRoutes, type Bus as BusType, type BusStop, type BusStopAssignment, type Route } from "@/lib/transportService";
import { Bus, BookOpen } from "lucide-react";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";

export const Step3Role = ({ data, updateData }: { data: any, updateData: (d: any) => void }) => {
  const [buses, setBuses] = useState<BusType[]>([]);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [assignments, setAssignments] = useState<BusStopAssignment[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);

  useEffect(() => {
    const unsub1 = subscribeBuses(setBuses);
    const unsub2 = subscribeStops(setStops);
    const unsub3 = subscribeBusStopAssignments(setAssignments);
    const unsub4 = subscribeRoutes(setRoutes);
    return () => { unsub1(); unsub2(); unsub3(); unsub4(); };
  }, []);

  const handleClassToggle = (cls: string) => {
    const prev = data.classes || [];
    const updated = prev.includes(cls) ? prev.filter((c: string) => c !== cls) : [...prev, cls];
    updateData({ classes: updated });
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-foreground">Role & Assignments</h2>
        <p className="text-sm text-muted-foreground mt-1">Specify their role and related responsibilities.</p>
      </div>

      <div className="space-y-6 max-w-2xl">
        <div className="space-y-2 max-w-sm">
          <Label>Job Role <span className="text-red-500">*</span></Label>
          <Select value={data.role} onValueChange={(v) => updateData({ role: v, assignedBusId: "", assignedBusNumber: "", subject: "", classes: [] })}>
            <SelectTrigger>
              <SelectValue placeholder="Select a role" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="principal">Principal</SelectItem>
              <SelectItem value="teacher">Teacher / Faculty</SelectItem>
              <SelectItem value="support">Support Staff</SelectItem>
              <SelectItem value="driver">Bus/Van Driver</SelectItem>
              <SelectItem value="transport_admin">Transport Administrator</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {data.role === "teacher" && (
          <div className="p-4 border rounded-xl bg-slate-50/50 space-y-4">
            <div className="flex items-center gap-2 text-indigo-700 font-semibold mb-2">
              <BookOpen className="h-5 w-5" /> Teaching Assignments
            </div>
            <div className="space-y-2 max-w-sm">
              <Label>Primary Subject <span className="text-red-500">*</span></Label>
              <Input 
                value={data.subject || ""} 
                onChange={e => updateData({ subject: e.target.value })} 
                placeholder="e.g. Mathematics, Science"
              />
            </div>
            <div className="space-y-2">
              <Label>Assigned Classes</Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {CLASS_OPTIONS.map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => handleClassToggle(cls)}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors border ${
                      (data.classes || []).includes(cls) 
                        ? "bg-indigo-100 border-indigo-200 text-indigo-700" 
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {cls}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <Label>Assigned Sections</Label>
              <div className="flex flex-wrap gap-2 mt-2">
                {['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      const prev = data.sections || [];
                      const updated = prev.includes(sec) ? prev.filter((s: string) => s !== sec) : [...prev, sec];
                      updateData({ sections: updated });
                    }}
                    className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors border ${
                      (data.sections || []).includes(sec) 
                        ? "bg-indigo-100 border-indigo-200 text-indigo-700" 
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {sec}
                  </button>
                ))}
              </div>
            </div>
            
            <div className="pt-4 mt-4 border-t border-slate-200/50">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox" 
                  id="needs-transport"
                  checked={data.needsTransport || false}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    updateData({ needsTransport: checked, stopId: checked ? data.stopId : "", assignedBusId: "", assignedBusNumber: "" });
                  }}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
                />
                <Label htmlFor="needs-transport" className="cursor-pointer">Needs School Transport?</Label>
              </div>

              {data.needsTransport && (
                <div className="space-y-4 max-w-sm mt-3 pl-6">
                  <div className="space-y-2">
                    <Label>Assign Bus</Label>
                    <Select
                      value={data.assignedBusId || ""}
                      onValueChange={(busId) => {
                        const busNumber = buses.find((b) => b.id === busId)?.busNumber || "";
                        updateData({ assignedBusId: busId, assignedBusNumber: busNumber, stopId: "" });
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select a bus" />
                      </SelectTrigger>
                      <SelectContent>
                        {buses.map((b) => (
                          <SelectItem key={b.id} value={b.id!}>{b.busNumber}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {data.assignedBusId && (
                    <div className="space-y-2">
                      <Label>Assign Boarding Stop</Label>
                      <Select 
                        value={data.stopId || ""} 
                        onValueChange={(stopId) => updateData({ stopId })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select a stop" />
                        </SelectTrigger>
                        <SelectContent>
                          {(() => {
                            const filtered = stops.filter((s) => 
                              assignments.some((a) => a.stopId === s.id && a.busId === data.assignedBusId) ||
                              routes.some((r) => r.busId === data.assignedBusId && r.stopIds.includes(s.id!)) ||
                              s.busId === data.assignedBusId
                            );
                            if (filtered.length === 0) {
                              return <SelectItem value="__none__" disabled>No stops configured</SelectItem>;
                            }
                            return filtered.map((s) => (
                              <SelectItem key={s.id} value={s.id!}>{s.name}</SelectItem>
                            ));
                          })()}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {data.role === "driver" && (
          <div className="p-4 border rounded-xl bg-blue-50/50 space-y-4">
            <div className="flex items-center gap-2 text-blue-700 font-semibold mb-2">
              <Bus className="h-5 w-5" /> Transport Assignment
            </div>
            <div className="space-y-2 max-w-sm">
              <Label>Assign a Vehicle</Label>
              <Select 
                value={data.assignedBusId || "__none__"} 
                onValueChange={(val) => {
                  if (val === "__none__") updateData({ assignedBusId: "", assignedBusNumber: "" });
                  else {
                    const bus = buses.find(b => b.id === val);
                    updateData({ assignedBusId: val, assignedBusNumber: bus?.busNumber || "" });
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select a vehicle" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— No vehicle assigned —</SelectItem>
                  {buses.map(b => (
                    <SelectItem key={b.id} value={b.id!}>
                      {b.busNumber} • {b.capacity} seats {b.isActive ? "" : "(Inactive)"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <div className="flex items-center gap-2 pt-2">
          <input
            type="checkbox" 
            id="staff-active"
            checked={data.isActive}
            onChange={(e) => updateData({ isActive: e.target.checked })}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-600"
          />
          <Label htmlFor="staff-active" className="cursor-pointer">Active Profile</Label>
        </div>
      </div>
    </div>
  );
};
