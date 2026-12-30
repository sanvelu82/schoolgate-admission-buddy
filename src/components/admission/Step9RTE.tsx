import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step9RTE = ({ data, onChange }: Props) => {
  const handleRTEApplied = (val: string) => {
    if (val === "No") {
      onChange({
        rteApplied: val,
        rteApplicationNumber: "",
        rteStatus: "",
        rteAmount: 0,
        finalFee: data.totalFee - (data.scholarshipAmount || 0),
      });
    } else {
      onChange({
        rteApplied: val,
        rteStatus: "Pending",
        rteAmount: 0,
        finalFee: data.totalFee - (data.scholarshipAmount || 0),
      });
    }
  };

  const handleStatusChange = (status: string) => {
    if (status === "Pending" || status === "Rejected") {
      onChange({
        rteStatus: status,
        rteAmount: 0,
        finalFee: data.totalFee - (data.scholarshipAmount || 0),
      });
    } else {
      onChange({ rteStatus: status });
    }
  };

  const handleAmountChange = (val: string) => {
    const amount = Math.max(0, Number(val) || 0);
    onChange({
      rteAmount: amount,
      finalFee: data.totalFee - amount - (data.scholarshipAmount || 0),
    });
  };

  return (
    <div className="animate-fade-in space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">RTE Details (Right to Education)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <FormField label="RTE Applied" required>
            <Select value={data.rteApplied} onValueChange={handleRTEApplied}>
              <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Yes">Yes</SelectItem>
                <SelectItem value="No">No</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          {data.rteApplied === "Yes" && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
              <FormField label="RTE Application Number" required>
                <Input value={data.rteApplicationNumber} onChange={(e) => onChange({ rteApplicationNumber: e.target.value })} placeholder="Application number" />
              </FormField>
              <FormField label="RTE Status" required>
                <Select value={data.rteStatus} onValueChange={handleStatusChange}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Rejected">Rejected</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              {(data.rteStatus === "Approved" || (data.rteAmount || 0) > 0) && (
                <FormField label="RTE Amount" required>
                  <Input type="number" min={0} value={data.rteAmount || ""} onChange={(e) => handleAmountChange(e.target.value)} placeholder="₹" />
                </FormField>
              )}
            </div>
          )}

          {data.rteApplied !== "Yes" && (data.rteAmount || 0) > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
              <FormField label="RTE Amount">
                <Input type="number" min={0} value={data.rteAmount || ""} onChange={(e) => handleAmountChange(e.target.value)} placeholder="₹" />
              </FormField>
            </div>
          )}

          <div className="pt-4 border-t mt-4 grid grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Current Year Fee</p>
              <p className="text-lg font-semibold">₹{(data.totalFee || 0).toLocaleString("en-IN")}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Scholarship</p>
              <p className="text-lg font-semibold text-primary">- ₹{(data.scholarshipAmount || 0).toLocaleString("en-IN")}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">RTE Amount</p>
              <p className="text-lg font-semibold text-primary">- ₹{(data.rteAmount || 0).toLocaleString("en-IN")}</p>
            </div>
            {(data.oldBalance || 0) > 0 && (
              <div>
                <p className="text-sm text-muted-foreground">Old Balance</p>
                <p className="text-lg font-semibold text-amber-700">+ ₹{(data.oldBalance || 0).toLocaleString("en-IN")}</p>
              </div>
            )}
            <div>
              <p className="text-sm text-muted-foreground">Final Fee</p>
              <p className="text-lg font-bold">
                ₹{(Math.max(0, Number.isFinite(Number(data.finalFee)) ? Number(data.finalFee) : (data.totalFee || 0)) + (Number(data.oldBalance) || 0)).toLocaleString("en-IN")}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
