import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step10Certificate = ({ data, onChange }: Props) => (
  <div className="animate-fade-in space-y-6">
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Certificate Information</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1">
        <p className="text-sm text-muted-foreground mb-4">Certificates are verified offline. Enter the certificate numbers below.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormField label="Birth Certificate Number" required>
            <Input value={data.birthCertificateNumber} onChange={(e) => onChange({ birthCertificateNumber: e.target.value })} placeholder="Enter birth certificate number" />
          </FormField>
          <FormField label="Community Certificate Number">
            <Input value={data.communityCertificateNumber} onChange={(e) => onChange({ communityCertificateNumber: e.target.value })} placeholder="Optional" />
          </FormField>
        </div>
      </CardContent>
    </Card>
  </div>
);
