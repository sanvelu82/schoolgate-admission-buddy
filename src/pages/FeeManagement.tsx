import { useMemo, useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IndianRupee, BookOpen, Bus, Pencil, Save, Search, Plus, X } from "lucide-react";
import { toast } from "sonner";
import {
  subscribeFeeStructures, saveFeeStructure, updateFeeStructure,
  type FeeStructure,
} from "@/lib/feeService";
import { subscribeStops, updateStop, type BusStop } from "@/lib/transportService";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";

const FeeManagement = () => {
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [savingAcademic, setSavingAcademic] = useState(false);
  const [savingBus, setSavingBus] = useState(false);
  const [editingAcademicGrade, setEditingAcademicGrade] = useState<string | null>(null);
  const [editingStopId, setEditingStopId] = useState<string | null>(null);
  const [academicDraft, setAcademicDraft] = useState<Record<string, number>>({});
  const [busFeeDraft, setBusFeeDraft] = useState<Record<string, number>>({});
  const [stopSearch, setStopSearch] = useState("");

  useEffect(() => {
    const unsub = subscribeFeeStructures(setFeeStructures);
    const unsubStops = subscribeStops(setStops, () => {
      toast.error("Unable to load bus stops");
    });
    return () => {
      unsub();
      unsubStops();
    };
  }, []);

  const feeByGrade = useMemo(() => {
    const map = new Map<string, FeeStructure>();
    feeStructures.forEach((row) => {
      if (row.grade && !map.has(row.grade)) {
        map.set(row.grade, row);
      }
    });
    return map;
  }, [feeStructures]);

  const filteredStops = useMemo(() => {
    const q = stopSearch.trim().toLowerCase();
    if (!q) return stops;
    return stops.filter((stop) => {
      const hay = `${stop.name} ${stop.landmark || ""} ${stop.busNumber || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [stops, stopSearch]);

  const beginAcademicEdit = (grade: string, currentFee: number) => {
    setEditingAcademicGrade(grade);
    setAcademicDraft((prev) => ({ ...prev, [grade]: currentFee }));
  };

  const saveAcademicFee = async (grade: string) => {
    const value = Math.max(0, Number(academicDraft[grade] ?? 0));
    setSavingAcademic(true);
    try {
      const existing = feeByGrade.get(grade);
      if (existing?.id) {
        await updateFeeStructure(existing.id, { grade, academicFee: value });
      } else {
        await saveFeeStructure({ grade, academicFee: value, stopFees: [] });
      }
      setEditingAcademicGrade(null);
      toast.success(`Academic fee saved for ${grade}`);
    } catch {
      toast.error("Failed to save academic fee");
    } finally {
      setSavingAcademic(false);
    }
  };

  const beginBusEdit = (stop: BusStop) => {
    if (!stop.id) return;
    setEditingStopId(stop.id);
    setBusFeeDraft((prev) => ({ ...prev, [stop.id!]: Math.max(0, Number(stop.busFee || 0)) }));
  };

  const saveBusFee = async (stop: BusStop) => {
    if (!stop.id) return;
    const value = Math.max(0, Number(busFeeDraft[stop.id] ?? 0));
    setSavingBus(true);
    try {
      await updateStop(stop.id, { busFee: value });
      setEditingStopId(null);
      toast.success(`Bus fee updated for ${stop.name}`);
    } catch {
      toast.error("Failed to update bus fee");
    } finally {
      setSavingBus(false);
    }
  };

  const newBillPlaceholder = () => {
    toast.info("New Bill flow will be added next", {
      description: "Button is ready. Tell me what fields you want in the bill form.",
    });
  };

  const academicRows = CLASS_OPTIONS.map((grade) => {
    const row = feeByGrade.get(grade);
    return {
      grade,
      id: row?.id,
      fee: row?.academicFee ?? 0,
    };
  });

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">Fee Management</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Manage fee collection and class-wise yearly fee settings.</p>
      </div>

      <Tabs defaultValue="collection">
        <TabsList>
          <TabsTrigger value="collection">Fee Collection</TabsTrigger>
          <TabsTrigger value="structure">Fee Structure</TabsTrigger>
        </TabsList>

        <TabsContent value="collection" className="mt-4">
          <Card className="border-0 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <IndianRupee className="h-5 w-5" /> Fee Collection
              </CardTitle>
              <Button onClick={newBillPlaceholder}>
                <Plus className="h-4 w-4 mr-1.5" /> New Bill
              </Button>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Bill list and payment collection workflow can be implemented next.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="structure" className="mt-4 space-y-4">
          <Tabs defaultValue="academic">
            <TabsList>
              <TabsTrigger value="academic">Academic Fee</TabsTrigger>
              <TabsTrigger value="bus">Bus Fee</TabsTrigger>
            </TabsList>

            <TabsContent value="academic" className="mt-4">
              <Card className="border-0 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-primary" /> Class-wise Academic Fee (Yearly)
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="border rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/40 border-b text-xs text-muted-foreground">
                          <th className="text-left px-4 py-2.5 font-medium">Class</th>
                          <th className="text-left px-4 py-2.5 font-medium w-48">Academic Fee (₹ / year)</th>
                          <th className="text-left px-4 py-2.5 font-medium w-36">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {academicRows.map((row) => {
                          const isEditing = editingAcademicGrade === row.grade;
                          const draftValue = academicDraft[row.grade] ?? row.fee;

                          return (
                            <tr key={row.grade} className="border-b last:border-0 hover:bg-muted/20">
                              <td className="px-4 py-2.5 font-semibold">{row.grade}</td>
                              <td className="px-4 py-2.5">
                                {isEditing ? (
                                  <Input
                                    type="number"
                                    min={0}
                                    className="h-8 max-w-[170px]"
                                    value={draftValue}
                                    onChange={(e) => setAcademicDraft((prev) => ({
                                      ...prev,
                                      [row.grade]: Math.max(0, Number(e.target.value || 0)),
                                    }))}
                                  />
                                ) : (
                                  <span className="font-medium">₹{row.fee.toLocaleString("en-IN")}</span>
                                )}
                              </td>
                              <td className="px-4 py-2.5">
                                {isEditing ? (
                                  <div className="flex items-center gap-2">
                                    <Button size="sm" onClick={() => saveAcademicFee(row.grade)} disabled={savingAcademic}>
                                      <Save className="h-3.5 w-3.5 mr-1" /> Save
                                    </Button>
                                    <Button size="sm" variant="outline" onClick={() => setEditingAcademicGrade(null)}>
                                      <X className="h-3.5 w-3.5 mr-1" /> Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <Button size="sm" variant="outline" onClick={() => beginAcademicEdit(row.grade, row.fee)}>
                                    <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                                  </Button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="bus" className="mt-4">
              <Card className="border-0 shadow-sm">
                <CardHeader className="pb-3 space-y-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <Bus className="h-4 w-4 text-primary" /> Bus Stop Fee (Yearly)
                  </CardTitle>
                  <div className="relative max-w-sm">
                    <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      className="pl-9"
                      placeholder="Search stop, landmark, bus number..."
                      value={stopSearch}
                      onChange={(e) => setStopSearch(e.target.value)}
                    />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="border rounded-xl overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/40 border-b text-xs text-muted-foreground">
                          <th className="text-left px-4 py-2.5 font-medium">Stop Name</th>
                          <th className="text-left px-4 py-2.5 font-medium">Landmark</th>
                          <th className="text-left px-4 py-2.5 font-medium">Bus Number</th>
                          <th className="text-left px-4 py-2.5 font-medium w-44">Bus Fee (₹ / year)</th>
                          <th className="text-left px-4 py-2.5 font-medium w-36">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredStops.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                              No stops found for this search.
                            </td>
                          </tr>
                        ) : (
                          filteredStops.map((stop) => {
                            const isEditing = editingStopId === stop.id;
                            const draft = stop.id ? busFeeDraft[stop.id] : undefined;
                            const value = draft ?? Math.max(0, Number(stop.busFee || 0));

                            return (
                              <tr key={stop.id} className="border-b last:border-0 hover:bg-muted/20">
                                <td className="px-4 py-2.5 font-medium">{stop.name}</td>
                                <td className="px-4 py-2.5 text-muted-foreground">{stop.landmark || "—"}</td>
                                <td className="px-4 py-2.5">{stop.busNumber || "—"}</td>
                                <td className="px-4 py-2.5">
                                  {isEditing ? (
                                    <Input
                                      type="number"
                                      min={0}
                                      className="h-8 max-w-[170px]"
                                      value={value}
                                      onChange={(e) => {
                                        if (!stop.id) return;
                                        setBusFeeDraft((prev) => ({
                                          ...prev,
                                          [stop.id!]: Math.max(0, Number(e.target.value || 0)),
                                        }));
                                      }}
                                    />
                                  ) : (
                                    <span className="font-medium">₹{Math.max(0, Number(stop.busFee || 0)).toLocaleString("en-IN")}</span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5">
                                  {isEditing ? (
                                    <div className="flex items-center gap-2">
                                      <Button size="sm" onClick={() => saveBusFee(stop)} disabled={savingBus}>
                                        <Save className="h-3.5 w-3.5 mr-1" /> Save
                                      </Button>
                                      <Button size="sm" variant="outline" onClick={() => setEditingStopId(null)}>
                                        <X className="h-3.5 w-3.5 mr-1" /> Cancel
                                      </Button>
                                    </div>
                                  ) : (
                                    <Button size="sm" variant="outline" onClick={() => beginBusEdit(stop)}>
                                      <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                                    </Button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default FeeManagement;
