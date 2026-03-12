import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IndianRupee, BookOpen, Save } from "lucide-react";
import { toast } from "sonner";
import {
  subscribeFeeStructures, saveFeeStructure, updateFeeStructure,
  type FeeStructure,
} from "@/lib/feeService";
import { fetchStops, type BusStop } from "@/lib/transportService";

const CURRENT_YEAR = new Date().getFullYear();
const DEFAULT_YEAR = `${CURRENT_YEAR}-${CURRENT_YEAR + 1}`;

const EMPTY_FS = (): Omit<FeeStructure, "id"> => ({
  academicYear: DEFAULT_YEAR,
  admissionFee: 0,
  academicFee: 0,
  stopFees: [],
});

const FeeManagement = () => {
  const [feeStructures, setFeeStructures] = useState<FeeStructure[]>([]);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [saving, setSaving] = useState(false);
  const [fs, setFs] = useState<Omit<FeeStructure, "id">>(EMPTY_FS());
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeFeeStructures(setFeeStructures);
    fetchStops()
      .then((allStops) => {
        setStops(allStops);
        setFs((prev) => ({
          ...prev,
          stopFees: allStops.map((s) => ({ stopId: s.id!, stopName: s.name, fee: 0 })),
        }));
      })
      .catch(() => {});
    return () => unsub();
  }, []);

  const loadStructureForEdit = (structure: FeeStructure) => {
    setEditingId(structure.id!);
    setFs({
      academicYear: structure.academicYear,
      admissionFee: structure.admissionFee,
      academicFee: structure.academicFee,
      stopFees: stops.map((s) => {
        const existing = structure.stopFees?.find((sf) => sf.stopId === s.id);
        return existing ?? { stopId: s.id!, stopName: s.name, fee: 0 };
      }),
    });
  };

  const updateStopFee = (stopId: string, fee: number) => {
    setFs((prev) => ({
      ...prev,
      stopFees: prev.stopFees.map((sf) =>
        sf.stopId === stopId ? { ...sf, fee: Math.max(0, fee) } : sf
      ),
    }));
  };

  const handleSave = async () => {
    if (!fs.academicYear.trim()) {
      toast.error("Academic year is required");
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateFeeStructure(editingId, fs);
        toast.success("Fee structure updated");
      } else {
        await saveFeeStructure(fs);
        toast.success("Fee structure saved");
      }
    } catch {
      toast.error("Failed to save fee structure");
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setFs({
      ...EMPTY_FS(),
      stopFees: stops.map((s) => ({ stopId: s.id!, stopName: s.name, fee: 0 })),
    });
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">Fee Management</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Define fee structures and track collections.</p>
      </div>

      <Tabs defaultValue="structure">
        <TabsList>
          <TabsTrigger value="collection">Fee Collection</TabsTrigger>
          <TabsTrigger value="structure">Fee Structure</TabsTrigger>
        </TabsList>

        {/* ── Fee Collection Tab (placeholder) ── */}
        <TabsContent value="collection" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <IndianRupee className="h-5 w-5" /> Fee Collection
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Fee collection, receipts, and pending payments will be available here.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Fee Structure Tab ── */}
        <TabsContent value="structure" className="mt-4 space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Edit Form */}
            <div className="lg:col-span-2">
              <Card className="border-0 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-primary" />
                    {editingId ? "Edit Fee Structure" : "New Fee Structure"}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="space-y-1">
                    <Label>Academic Year *</Label>
                    <Input
                      value={fs.academicYear}
                      onChange={(e) => setFs((p) => ({ ...p, academicYear: e.target.value }))}
                      placeholder="e.g. 2025-2026"
                      className="max-w-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <Label>Admission Fee (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={fs.admissionFee}
                        onChange={(e) => setFs((p) => ({ ...p, admissionFee: Math.max(0, Number(e.target.value)) }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Academic Fee (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={fs.academicFee}
                        onChange={(e) => setFs((p) => ({ ...p, academicFee: Math.max(0, Number(e.target.value)) }))}
                      />
                    </div>
                  </div>

                  {fs.stopFees.length > 0 ? (
                    <div className="space-y-2">
                      <Label>Bus Stop Fees (₹ / term)</Label>
                      <div className="border rounded-lg overflow-hidden">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
                              <th className="text-left px-3 py-2 font-medium">Stop Name</th>
                              <th className="text-left px-3 py-2 font-medium w-32">Fee (₹)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {fs.stopFees.map((sf) => (
                              <tr key={sf.stopId} className="border-b last:border-0">
                                <td className="px-3 py-1.5">{sf.stopName}</td>
                                <td className="px-3 py-1.5">
                                  <Input
                                    type="number"
                                    min={0}
                                    className="h-7 text-sm"
                                    value={sf.fee}
                                    onChange={(e) => updateStopFee(sf.stopId, Number(e.target.value))}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      No bus stops configured yet. Add stops in Transport Management first.
                    </p>
                  )}

                  <div className="flex gap-2">
                    <Button onClick={handleSave} disabled={saving}>
                      <Save className="h-4 w-4 mr-1.5" />
                      {saving ? "Saving…" : editingId ? "Update" : "Save Structure"}
                    </Button>
                    {editingId && (
                      <Button variant="outline" onClick={resetForm}>New</Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Saved Structures List */}
            <div>
              <Card className="border-0 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base font-semibold">Saved Structures</CardTitle>
                </CardHeader>
                <CardContent>
                  {feeStructures.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-6">No structures saved yet.</p>
                  ) : (
                    <div className="space-y-2">
                      {feeStructures.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => loadStructureForEdit(s)}
                          className={`w-full text-left px-3 py-2 rounded-lg border text-sm transition-colors ${
                            editingId === s.id
                              ? "border-primary bg-primary/5 text-primary font-medium"
                              : "border-border hover:bg-muted"
                          }`}
                        >
                          <p className="font-medium">{s.academicYear}</p>
                          <p className="text-xs text-muted-foreground">
                            Admission: ₹{s.admissionFee} · Academic: ₹{s.academicFee}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default FeeManagement;
