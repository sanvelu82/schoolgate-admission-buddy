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
    const amount = Number(val) || 0;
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

              {data.rteStatus === "Approved" && (
                <FormField label="RTE Amount" required>
                  <Input type="number" value={data.rteAmount || ""} onChange={(e) => handleAmountChange(e.target.value)} placeholder="₹" />
                </FormField>
              )}
            </div>
          )}

          <div className="pt-4 border-t mt-4 grid grid-cols-2 md:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Total Fee</p>
              <p className="text-lg font-semibold">₹{data.totalFee.toLocaleString("en-IN")}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Scholarship</p>
              <p className="text-lg font-semibold text-primary">- ₹{(data.scholarshipAmount || 0).toLocaleString("en-IN")}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">RTE Amount</p>
              <p className="text-lg font-semibold text-primary">- ₹{data.rteAmount.toLocaleString("en-IN")}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Final Fee</p>
              <p className="text-lg font-bold">₹{(data.finalFee || data.totalFee).toLocaleString("en-IN")}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
