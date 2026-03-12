import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plus, Trash2 } from "lucide-react";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step8Fees = ({ data, onChange }: Props) => {
  const calcTotal = (admFee: number, acadFee: number, vanFee: number, addFees: { name: string; amount: number }[]) => {
    return admFee + acadFee + vanFee + addFees.reduce((sum, f) => sum + f.amount, 0);
  };

  const updateFee = (key: "admissionFee" | "academicFee" | "vanFee", val: string) => {
    const num = Math.max(0, Number(val) || 0);
    const updates = { [key]: num } as Partial<StudentFormData>;
    const newTotal = calcTotal(
      key === "admissionFee" ? num : data.admissionFee,
      key === "academicFee" ? num : data.academicFee,
      key === "vanFee" ? num : data.vanFee,
      data.additionalFees
    );
    updates.totalFee = newTotal;
    updates.finalFee = newTotal - data.rteAmount;
    onChange(updates);
  };

  const addAdditionalFee = () => {
    const newFees = [...data.additionalFees, { name: "", amount: 0 }];
    const total = calcTotal(data.admissionFee, data.academicFee, data.vanFee, newFees);
    onChange({ additionalFees: newFees, totalFee: total, finalFee: total - data.rteAmount });
  };

  const updateAdditionalFee = (idx: number, field: "name" | "amount", val: string) => {
    const newFees = [...data.additionalFees];
    if (field === "amount") {
      newFees[idx] = { ...newFees[idx], amount: Number(val) || 0 };
    } else {
      newFees[idx] = { ...newFees[idx], name: val };
    }
    const total = calcTotal(data.admissionFee, data.academicFee, data.vanFee, newFees);
    onChange({ additionalFees: newFees, totalFee: total, finalFee: total - data.rteAmount });
  };

  const removeAdditionalFee = (idx: number) => {
    const newFees = data.additionalFees.filter((_, i) => i !== idx);
    const total = calcTotal(data.admissionFee, data.academicFee, data.vanFee, newFees);
    onChange({ additionalFees: newFees, totalFee: total, finalFee: total - data.rteAmount });
  };

  return (
    <div className="animate-fade-in space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Fee Structure</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <FormField label="Admission Fee" required>
              <Input type="number" min={0} value={data.admissionFee || ""} onChange={(e) => updateFee("admissionFee", e.target.value)} placeholder="₹" />
            </FormField>
            <FormField label="Academic Fee" required>
              <Input type="number" min={0} value={data.academicFee || ""} onChange={(e) => updateFee("academicFee", e.target.value)} placeholder="₹" />
            </FormField>
            {data.transportRequired === "Yes" && (
              <FormField label="Van Fee">
                <Input type="number" min={0} value={data.vanFee || ""} onChange={(e) => updateFee("vanFee", e.target.value)} placeholder="₹" />
              </FormField>
            )}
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
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
