import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step4ParentDetails = ({ data, onChange }: Props) => (
  <div className="animate-fade-in space-y-6">
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Parent Contact Details</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <FormField label="Primary Mobile Number (Father)" required>
          <Input
            value={data.fatherMobile}
            onChange={(e) => onChange({ fatherMobile: e.target.value.replace(/\D/g, "").slice(0, 10) })}
            placeholder="10-digit primary mobile"
            maxLength={10}
          />
          {data.fatherMobile && data.fatherMobile.length < 10 && (
            <p className="text-xs text-red-500 mt-1">Must be exactly 10 digits</p>
          )}
        </FormField>
        <FormField label="Alternate Mobile Number (Mother)">
          <Input
            value={data.motherMobile}
            onChange={(e) => onChange({ motherMobile: e.target.value.replace(/\D/g, "").slice(0, 10) })}
            placeholder="10-digit alternate mobile"
            maxLength={10}
          />
          {data.motherMobile && data.motherMobile.length < 10 && (
            <p className="text-xs text-red-500 mt-1">Must be exactly 10 digits</p>
          )}
        </FormField>
        <FormField label="Email Address (Common)">
          <Input
            type="email"
            value={data.fatherEmail || data.motherEmail || ""}
            onChange={(e) => onChange({ fatherEmail: e.target.value, motherEmail: e.target.value })}
            placeholder="parent@example.com"
          />
        </FormField>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Father's Details</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <FormField label="Father Name" required>
          <Input value={data.fatherName} onChange={(e) => onChange({ fatherName: e.target.value })} placeholder="Enter father's name" />
        </FormField>
        <FormField label="Qualification">
          <Input value={data.fatherQualification} onChange={(e) => onChange({ fatherQualification: e.target.value })} placeholder="e.g. B.Com, MBA" />
        </FormField>
        <FormField label="Occupation">
          <Input value={data.fatherOccupation} onChange={(e) => onChange({ fatherOccupation: e.target.value })} placeholder="e.g. Business, Engineer" />
        </FormField>
      </CardContent>
    </Card>

    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Mother's Details</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <FormField label="Mother Name" required>
          <Input value={data.motherName} onChange={(e) => onChange({ motherName: e.target.value })} placeholder="Enter mother's name" />
        </FormField>
        <FormField label="Qualification">
          <Input value={data.motherQualification} onChange={(e) => onChange({ motherQualification: e.target.value })} placeholder="e.g. B.Sc, M.A" />
        </FormField>
        <FormField label="Occupation">
          <Input value={data.motherOccupation} onChange={(e) => onChange({ motherOccupation: e.target.value })} placeholder="e.g. Homemaker, Teacher" />
        </FormField>
      </CardContent>
    </Card>
  </div>
);
