import { useEffect, useRef } from "react";
import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { getFeeStructureByGrade } from "@/lib/feeService";
import { toAmount } from "@/lib/feeBillLogic";
import { computeFeeTotals, readFeeDetails, storedTotalsDiffer } from "@/lib/studentFeeEdit";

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
        const { totalFee, finalFee } = computeFeeTotals({
          academicFee: toAmount(structure.academicFee),
          vanFee: toAmount(data.vanFee),
          additionalFees,
          scholarshipAmount: toAmount(data.scholarshipAmount),
          rteAmount: toAmount(data.rteAmount),
        });
        onChange({
          academicFee: toAmount(structure.academicFee),
          ...(additionalFees !== data.additionalFees ? { additionalFees } : {}),
          totalFee,
          finalFee,
        });
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [data.classApplyingFor]);

  const recalcWith = (patch: Partial<StudentFormData>) => {
    const next = readFeeDetails({ ...data, ...patch });
    const { totalFee, finalFee } = computeFeeTotals(next);
    onChange({ ...patch, totalFee, finalFee });
  };

  const updateFee = (key: "academicFee" | "vanFee" | "scholarshipAmount" | "rteAmount", val: string) => {
    recalcWith({ [key]: Math.max(0, Number(val) || 0) });
  };

  const addAdditionalFee = () => {
    recalcWith({ additionalFees: [...(data.additionalFees ?? []), { name: "", amount: 0 }] });
  };

  const updateAdditionalFee = (idx: number, field: "name" | "amount", val: string) => {
    const newFees = [...(data.additionalFees ?? [])];
    newFees[idx] = field === "amount"
      ? { ...newFees[idx], amount: Math.max(0, Number(val) || 0) }
      : { ...newFees[idx], name: val };
    recalcWith({ additionalFees: newFees });
  };

  const removeAdditionalFee = (idx: number) => {
    recalcWith({ additionalFees: (data.additionalFees ?? []).filter((_, i) => i !== idx) });
  };

  const showBusFee = keepStoredFee || data.transportRequired === "Yes" || toAmount(data.vanFee) > 0;
  const showRteField = keepStoredFee || toAmount(data.rteAmount) > 0;
  const partsTotals = computeFeeTotals(readFeeDetails(data));
  const storedTotal = toAmount(data.totalFee);
  const storedFinal = toAmount(data.finalFee);
  const currentFeeBeforeDiscounts =
    storedTotal > 0 ? storedTotal : (partsTotals.totalFee > 0 ? partsTotals.totalFee : storedFinal);
  const currentFinalFee =
    data.finalFee !== undefined && data.finalFee !== null
      ? Math.max(0, Number(data.finalFee) || 0)
      : Math.max(0, partsTotals.finalFee);
  const hasDiscounts = toAmount(data.scholarshipAmount) + toAmount(data.rteAmount) > 0;
  const effectiveFinalFee =
    currentFinalFee === 0 && !hasDiscounts && currentFeeBeforeDiscounts > 0
      ? currentFeeBeforeDiscounts
      : currentFinalFee;
  const oldBalance = toAmount(data.oldBalance);
  const totalFeeWithOldBalance = effectiveFinalFee + oldBalance;

  return (
    <div className="animate-fade-in space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Fee Structure</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {keepStoredFee && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
              <FormField label="Old Balance (₹)">
                <Input
                  type="number"
                  min={0}
                  value={data.oldBalance || ""}
                  onChange={(e) => onChange({ oldBalance: Math.max(0, Number(e.target.value) || 0) })}
                  placeholder="0"
                />
              </FormField>
              <FormField label="Old Balance Note (optional)">
                <Input
                  value={data.oldBalanceNote ?? ""}
                  maxLength={200}
                  onChange={(e) => onChange({ oldBalanceNote: e.target.value })}
                  placeholder="e.g. 2025-26 dues"
                />
              </FormField>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Academic Fee" required>
              <Input type="number" min={0} value={data.academicFee || ""} onChange={(e) => updateFee("academicFee", e.target.value)} placeholder="₹" />
            </FormField>
            {showBusFee && (
              <FormField label="Van / Bus Fee">
                <Input type="number" min={0} value={data.vanFee || ""} onChange={(e) => updateFee("vanFee", e.target.value)} placeholder="₹" />
              </FormField>
            )}
            <FormField label="Scholarship Discount">
              <Input
                type="number"
                min={0}
                value={data.scholarshipAmount || ""}
                onChange={(e) => updateFee("scholarshipAmount", e.target.value)}
                placeholder="₹"
              />
            </FormField>
            {showRteField && (
              <FormField label="RTE Amount">
                <Input
                  type="number"
                  min={0}
                  value={data.rteAmount || ""}
                  onChange={(e) => updateFee("rteAmount", e.target.value)}
                  placeholder="₹"
                />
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

          {keepStoredFee && storedTotalsDiffer(data) && (
            <p className="flex gap-2 text-xs text-amber-700 bg-amber-50 rounded-md p-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              This student's saved total doesn't match the fee parts (often older records). Changing only the old balance keeps it as it is; changing any fee part recalculates it from the parts.
            </p>
          )}

          <div className="pt-4 border-t mt-4 flex justify-end">
            <div className="text-right space-y-1">
              {keepStoredFee ? (
                <>
                  <p className="text-xs text-muted-foreground">
                    Current Year Fee: ₹{currentFeeBeforeDiscounts.toLocaleString("en-IN")}
                  </p>
                  {(hasDiscounts || effectiveFinalFee !== currentFeeBeforeDiscounts) && (
                    <p className="text-xs text-muted-foreground">
                      Final after discounts: ₹{effectiveFinalFee.toLocaleString("en-IN")}
                    </p>
                  )}
                  {oldBalance > 0 && (
                    <p className="text-xs text-amber-700 font-medium">
                      Old Balance: + ₹{oldBalance.toLocaleString("en-IN")}
                    </p>
                  )}
                  <p className="text-sm text-muted-foreground pt-1">Total Fee</p>
                  <p className="text-2xl font-bold text-foreground">
                    ₹{totalFeeWithOldBalance.toLocaleString("en-IN")}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">Total Fee</p>
                  <p className="text-2xl font-bold text-foreground">
                    ₹{currentFeeBeforeDiscounts.toLocaleString("en-IN")}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Final after discounts: ₹{effectiveFinalFee.toLocaleString("en-IN")}
                  </p>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
