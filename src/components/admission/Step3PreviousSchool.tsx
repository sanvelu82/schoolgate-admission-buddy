import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step3PreviousSchool = ({ data, onChange }: Props) => (
  <div className="animate-fade-in space-y-6">
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Previous School Details</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <FormField label="EMIS Number">
          <Input value={data.emisNumber} onChange={(e) => onChange({ emisNumber: e.target.value })} placeholder="Enter EMIS number" />
        </FormField>

        <FormField label="Previous School Name" required className="md:col-span-2">
          <Input value={data.previousSchoolName} onChange={(e) => onChange({ previousSchoolName: e.target.value })} placeholder="Enter school name" />
        </FormField>

        <FormField label="Last Class Studied" required>
          <Select value={data.lastClassStudied} onValueChange={(v) => onChange({ lastClassStudied: v })}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              {["LKG", "UKG", "I", "II", "III", "IV"].map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Board" required>
          <Select value={data.board} onValueChange={(v) => onChange({ board: v })}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="State Board">State Board</SelectItem>
              <SelectItem value="CBSE">CBSE</SelectItem>
              <SelectItem value="ICSE">ICSE</SelectItem>
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Transfer Certificate Number">
          <Input value={data.transferCertificateNumber} onChange={(e) => onChange({ transferCertificateNumber: e.target.value })} placeholder="TC Number" />
        </FormField>

        <FormField label="TC Date">
          <Input type="date" value={data.tcDate} onChange={(e) => onChange({ tcDate: e.target.value })} />
        </FormField>

        <FormField label="Reason for Leaving" className="md:col-span-2">
          <Input value={data.reasonForLeaving} onChange={(e) => onChange({ reasonForLeaving: e.target.value })} placeholder="Enter reason" />
        </FormField>
      </CardContent>
    </Card>
  </div>
);
