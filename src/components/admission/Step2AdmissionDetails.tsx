import { StudentFormData, CLASS_OPTIONS, calculateBatchAndCompletion } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step2AdmissionDetails = ({ data, onChange }: Props) => {
  const handleClassChange = (cls: string) => {
    const year = data.dateOfAdmission ? new Date(data.dateOfAdmission).getFullYear() : new Date().getFullYear();
    const { batch, completionYear } = calculateBatchAndCompletion(cls, year);
    const autoType = ["II", "III", "IV", "V"].includes(cls) ? "Transfer" : "New Admission";
    onChange({ classApplyingFor: cls, batch, completionYear, admissionType: autoType });
  };

  const handleDateChange = (date: string) => {
    onChange({ dateOfAdmission: date });
    if (data.classApplyingFor) {
      const year = new Date(date).getFullYear();
      const { batch, completionYear } = calculateBatchAndCompletion(data.classApplyingFor, year);
      onChange({ dateOfAdmission: date, batch, completionYear });
    }
  };

  return (
    <div className="animate-fade-in space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Admission Details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <FormField label="Class Applying For" required>
            <Select value={data.classApplyingFor} onValueChange={handleClassChange}>
              <SelectTrigger><SelectValue placeholder="Select Class" /></SelectTrigger>
              <SelectContent>
                {CLASS_OPTIONS.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Section">
            <Select value={data.section} onValueChange={(v) => onChange({ section: v })}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                {["A", "B", "C", "D"].map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Medium of Instruction" required>
            <Select value={data.mediumOfInstruction} onValueChange={(v) => onChange({ mediumOfInstruction: v })}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Tamil">Tamil</SelectItem>
                <SelectItem value="English">English</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Admission Type" required>
            <Select value={data.admissionType} onValueChange={(v) => onChange({ admissionType: v })}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="New Admission">New Admission</SelectItem>
                <SelectItem value="Transfer">Transfer</SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          <FormField label="Date of Admission" required>
            <Input type="date" value={data.dateOfAdmission} onChange={(e) => handleDateChange(e.target.value)} />
          </FormField>

          <FormField label="Batch (LKG Start Year)">
            <Input value={data.batch ? `20${data.batch}` : ""} disabled className="bg-muted" placeholder="Auto-calculated" />
          </FormField>

          <FormField label="Completion Year (Class V)">
            <Input value={data.completionYear} disabled className="bg-muted" placeholder="Auto-calculated" />
          </FormField>
        </CardContent>
      </Card>
    </div>
  );
};
