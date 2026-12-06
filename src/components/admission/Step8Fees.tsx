import { useEffect, useRef } from "react";
import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2 } from "lucide-react";
import { getFeeStructureByGrade } from "@/lib/feeService";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
  /**
   * Editing a saved student: keep the stored fee when the form opens and only
   * fill in the class's configured fee if the class is changed. (The configured
   * fee may already be next academic year's while the student is still in this one.)
   */
  keepStoredFee?: boolean;
}

export const Step8Fees = ({ data, onChange, keepStoredFee = false }: Props) => {
  // Class the stored fee belongs to (edit mode): no refill while the class stays the same.
  const storedFeeClass = useRef(keepStoredFee ? data.classApplyingFor : null);
  const calcTotal = (acadFee: number, vanFee: number, addFees: { name: string; amount: number }[]) => {
    return acadFee + vanFee + addFees.reduce((sum, f) => sum + f.amount, 0);
  };

  useEffect(() => {
    if (storedFeeClass.current !== null && data.classApplyingFor === storedFeeClass.current) return;
    if (!data.classApplyingFor) return;

    let active = true;
    getFeeStructureByGrade(data.classApplyingFor)
      .then((structure) => {
        if (!active || !structure) return;
        // Fee parts set for the class (books, exam …) fill an empty list; typed ones are kept.
        const classParts = (Array.isArray(structure.additionalFees) ? structure.additionalFees : [])
          .filter((p) => p && String(p.name ?? "").trim() && Number(p.amount) > 0)
          .map((p) => ({ name: String(p.name).trim(), amount: Number(p.amount) }));
        const additionalFees = data.additionalFees.length === 0 && classParts.length ? classParts : data.additionalFees;
        const total = calcTotal(structure.academicFee ?? 0, data.vanFee, additionalFees);
        onChange({
          academicFee: structure.academicFee ?? 0,
          ...(additionalFees !== data.additionalFees ? { additionalFees } : {}),
          totalFee: total,
          finalFee: total - data.rteAmount - (data.scholarshipAmount || 0),
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [data.classApplyingFor]);

  const updateFee = (key: "academicFee" | "vanFee", val: string) => {
    const num = Math.max(0, Number(val) || 0);
    const updates = { [key]: num } as Partial<StudentFormData>;
    const newTotal = calcTotal(
      key === "academicFee" ? num : data.academicFee,
      key === "vanFee" ? num : data.vanFee,
      data.additionalFees
    );
    updates.totalFee = newTotal;
    updates.finalFee = newTotal - data.rteAmount - (data.scholarshipAmount || 0);
    onChange(updates);
  };

  const addAdditionalFee = () => {
    const newFees = [...data.additionalFees, { name: "", amount: 0 }];
    const total = calcTotal(data.academicFee, data.vanFee, newFees);
    onChange({
      additionalFees: newFees,
      totalFee: total,
      finalFee: total - data.rteAmount - (data.scholarshipAmount || 0),
    });
  };

  const updateAdditionalFee = (idx: number, field: "name" | "amount", val: string) => {
    const newFees = [...data.additionalFees];
    if (field === "amount") {
      newFees[idx] = { ...newFees[idx], amount: Number(val) || 0 };
    } else {
      newFees[idx] = { ...newFees[idx], name: val };
    }
    const total = calcTotal(data.academicFee, data.vanFee, newFees);
    onChange({
      additionalFees: newFees,
      totalFee: total,
      finalFee: total - data.rteAmount - (data.scholarshipAmount || 0),
    });
  };

  const removeAdditionalFee = (idx: number) => {
    const newFees = data.additionalFees.filter((_, i) => i !== idx);
    const total = calcTotal(data.academicFee, data.vanFee, newFees);
    onChange({
      additionalFees: newFees,
      totalFee: total,
      finalFee: total - data.rteAmount - (data.scholarshipAmount || 0),
    });
  };

  const handleScholarshipChange = (value: string) => {
    const scholarshipAmount = Math.max(0, Number(value) || 0);
    onChange({
      scholarshipAmount,
      finalFee: data.totalFee - data.rteAmount - scholarshipAmount,
    });
  };

  return (
    <div className="animate-fade-in space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Fee Structure</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Academic Fee" required>
              <Input type="number" min={0} value={data.academicFee || ""} onChange={(e) => updateFee("academicFee", e.target.value)} placeholder="₹" />
            </FormField>
            {data.transportRequired === "Yes" && (
              <FormField label="Van Fee">
                <Input type="number" min={0} value={data.vanFee || ""} onChange={(e) => updateFee("vanFee", e.target.value)} placeholder="₹" />
              </FormField>
            )}
            <FormField label="Scholarship Discount">
              <Input
                type="number"
                min={0}
                value={data.scholarshipAmount || ""}
                onChange={(e) => handleScholarshipChange(e.target.value)}
                placeholder="₹"
              />
            </FormField>
          </div>

          {data.additionalFees.length > 0 && (
            <div className="space-y-3 pt-2">
              <p className="text-sm font-medium text-foreground">Additional Fees</p>
              {data.additionalFees.map((fee, idx) => (
                <div key={idx} className="flex gap-3 items-end">
                  <FormField label="Fee Name" className="flex-1">
                    <Input value={fee.name} onChange={(e) => updateAdditionalFee(idx, "name", e.target.value)} placeholder="e.g. Lab Fee" />
                  </FormField>
                  <FormField label="Amount" className="w-40">
                    <Input type="number" min={0} value={fee.amount || ""} onChange={(e) => updateAdditionalFee(idx, "amount", e.target.value)} placeholder="₹" />
                  </FormField>
                  <Button variant="ghost" size="icon" onClick={() => removeAdditionalFee(idx)} className="mb-0.5">
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <Button variant="outline" size="sm" onClick={addAdditionalFee} className="mt-2">
            <Plus className="h-4 w-4 mr-1" /> Add Fee
          </Button>

          <div className="pt-4 border-t mt-4 flex justify-end">
            <div className="text-right">
              <p className="text-sm text-muted-foreground">Total Fee</p>
              <p className="text-2xl font-bold text-foreground">₹{data.totalFee.toLocaleString("en-IN")}</p>
              <p className="text-sm text-muted-foreground mt-1">Final after discounts: ₹{Math.max(0, data.finalFee || 0).toLocaleString("en-IN")}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
