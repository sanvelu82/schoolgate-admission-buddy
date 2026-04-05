import { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { BookOpen, Save, IndianRupee, Bus } from "lucide-react";
import { toast } from "sonner";
import {
  subscribeFeeStructures, saveFeeStructure, updateFeeStructure,
  type FeeStructure, type StopFee,
} from "@/lib/feeService";
import { fetchStops, type BusStop } from "@/lib/transportService";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";

const FeeStructurePage = () => {
  const [stops, setStops] = useState<BusStop[]>([]);
  const [structures, setStructures] = useState<FeeStructure[]>([]);
  const [selectedGrade, setSelectedGrade] = useState("");
  const [academicFee, setAcademicFee] = useState(0);
  const [stopFees, setStopFees] = useState<StopFee[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Load stops once on mount
  useEffect(() => {
    fetchStops().then(setStops).catch(() => {});
  }, []);

  // Subscribe to saved fee structures
  useEffect(() => {
    const unsub = subscribeFeeStructures(setStructures);
    return () => unsub();
  }, []);

  // Whenever the selected year or loaded data changes, populate the form
  const populateForm = useCallback(
    (grade: string, allStops: BusStop[], allStructures: FeeStructure[]) => {
      const existing = allStructures.find((s) => s.grade === grade);
      const baseStopFees: StopFee[] = allStops.map((s) => {
        const found = existing?.stopFees?.find((sf) => sf.stopId === s.id);
        return found ?? { stopId: s.id!, stopName: s.name, fee: 0 };
      });
      if (existing) {
        setEditingId(existing.id!);
        setAcademicFee(existing.academicFee);
        setStopFees(baseStopFees);
      } else {
        setEditingId(null);
        setAcademicFee(0);
        setStopFees(baseStopFees);
      }
    },
    [],
  );

  useEffect(() => {
    populateForm(selectedGrade, stops, structures);
  }, [selectedGrade, stops, structures, populateForm]);

  const updateStopFee = (stopId: string, fee: number) =>
    setStopFees((prev) =>
      prev.map((sf) => (sf.stopId === stopId ? { ...sf, fee: Math.max(0, fee) } : sf)),
    );

  const handleSave = async () => {
    if (!selectedGrade) {
      toast.error("Grade is required");
      return;
    }
    setSaving(true);
    try {
      const payload = { grade: selectedGrade, academicFee, stopFees };
      if (editingId) {
        await updateFeeStructure(editingId, payload);
        toast.success("Fee structure updated");
      } else {
        await saveFeeStructure(payload);
        toast.success("Fee structure saved");
      }
    } catch {
      toast.error("Failed to save fee structure");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Fee Structure</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Define academic fees and bus stop fees class-wise.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

        {/* ── Left: edit form ── */}
        <div className="lg:col-span-2">
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-primary" />
                {editingId ? "Edit Fee Structure" : "New Fee Structure"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">

              {/* Grade */}
              <div className="space-y-1 max-w-xs">
                <Label>Grade / Class *</Label>
                <Select value={selectedGrade} onValueChange={setSelectedGrade}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select class" />
                  </SelectTrigger>
                  <SelectContent>
                    {CLASS_OPTIONS.map((grade) => (
                      <SelectItem key={grade} value={grade}>{grade}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* General fees */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="flex items-center gap-1.5">
                    <IndianRupee className="h-3.5 w-3.5 text-primary" /> Academic Fee (₹ per year)
                  </Label>
                  <Input
                    type="number"
                    min={0}
                    value={academicFee}
                    onChange={(e) => setAcademicFee(Math.max(0, Number(e.target.value)))}
                  />
                </div>
              </div>

              {/* Bus stop fees table */}
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <Bus className="h-3.5 w-3.5 text-blue-500" /> Bus Stop Fees (₹ per year)
                </Label>
                {stopFees.length === 0 ? (
                  <div className="border rounded-lg py-8 text-center">
                    <p className="text-sm text-muted-foreground">
                      No bus stops configured yet.
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Add stops in <strong>Transport Management</strong> first, then come back here.
                    </p>
                  </div>
                ) : (
                  <div className="border rounded-lg overflow-hidden">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-muted/50 border-b">
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground">
                            Stop Name
                          </th>
                          <th className="text-left px-4 py-2.5 text-xs font-medium text-muted-foreground w-44">
                            Yearly Bus Fee (₹)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {stopFees.map((sf) => (
                          <tr key={sf.stopId} className="border-b last:border-0 hover:bg-muted/20">
                            <td className="px-4 py-2 font-medium">{sf.stopName}</td>
                            <td className="px-4 py-2">
                              <Input
                                type="number"
                                min={0}
                                className="h-8 text-sm max-w-[130px]"
                                value={sf.fee}
                                onChange={(e) => updateStopFee(sf.stopId, Number(e.target.value))}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <Button onClick={handleSave} disabled={saving}>
                <Save className="h-4 w-4 mr-1.5" />
                {saving ? "Saving…" : editingId ? "Update Structure" : "Save Structure"}
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* ── Right: saved structures list ── */}
        <div>
          <Card className="border-0 shadow-sm">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">Saved Structures</CardTitle>
            </CardHeader>
            <CardContent>
              {structures.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">
                  No structures saved yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {structures.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setSelectedGrade(s.grade)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg border text-sm transition-colors ${
                        selectedGrade === s.grade
                          ? "border-primary bg-primary/5 text-primary font-medium"
                          : "border-border hover:bg-muted"
                      }`}
                    >
                      <p className="font-medium">{s.grade}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Academic: ₹{s.academicFee.toLocaleString()}
                      </p>
                      {!!s.stopFees?.length && (
                        <p className="text-xs text-muted-foreground">
                          {s.stopFees.length} stop fee{s.stopFees.length > 1 ? "s" : ""} configured
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default FeeStructurePage;
