import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step7Transport = ({ data, onChange }: Props) => (
  <div className="animate-fade-in space-y-6">
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Transport Details</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <FormField label="Transport Required" required>
          <Select value={data.transportRequired} onValueChange={(v) => onChange({ transportRequired: v })}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Yes">Yes</SelectItem>
              <SelectItem value="No">No</SelectItem>
            </SelectContent>
          </Select>
        </FormField>

        {data.transportRequired === "Yes" && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
            <FormField label="Van Number" required>
              <Input value={data.vanNumber} onChange={(e) => onChange({ vanNumber: e.target.value })} placeholder="e.g. Van 03" />
            </FormField>
            <FormField label="Pickup Location" required>
              <Input value={data.pickupLocation} onChange={(e) => onChange({ pickupLocation: e.target.value })} placeholder="Pickup point" />
            </FormField>
            <FormField label="Drop Location" required>
              <Input value={data.dropLocation} onChange={(e) => onChange({ dropLocation: e.target.value })} placeholder="Drop point" />
            </FormField>
          </div>
        )}
      </CardContent>
    </Card>
  </div>
);
