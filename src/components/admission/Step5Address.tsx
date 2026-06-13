import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

const TN_DISTRICTS = [
  "Ariyalur", "Chengalpattu", "Chennai", "Coimbatore", "Cuddalore", "Dharmapuri",
  "Dindigul", "Erode", "Kallakurichi", "Kancheepuram", "Karur", "Krishnagiri",
  "Madurai", "Mayiladuthurai", "Nagapattinam", "Namakkal", "Nilgiris", "Perambalur",
  "Pudukkottai", "Ramanathapuram", "Ranipet", "Salem", "Sivaganga", "Tenkasi",
  "Thanjavur", "Theni", "Thoothukudi", "Tiruchirappalli", "Tirunelveli",
  "Tirupattur", "Tirupur", "Tiruvallur", "Tiruvannamalai", "Tiruvarur",
  "Vellore", "Viluppuram", "Virudhunagar"
];

export const Step5Address = ({ data, onChange }: Props) => (
  <div className="animate-fade-in space-y-6">
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Address Details</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <FormField label="Door Number" required>
          <Input value={data.doorNumber} onChange={(e) => onChange({ doorNumber: e.target.value })} placeholder="e.g. 12/3A" />
        </FormField>
        <FormField label="Street" required>
          <Input value={data.street} onChange={(e) => onChange({ street: e.target.value })} placeholder="Street name" />
        </FormField>
        <FormField label="Area / Locality" required>
          <Input value={data.areaLocality} onChange={(e) => onChange({ areaLocality: e.target.value })} placeholder="Area or locality" />
        </FormField>
        <FormField label="City / Village" required>
          <Input value={data.cityVillage} onChange={(e) => onChange({ cityVillage: e.target.value })} placeholder="City or village" />
        </FormField>
        <FormField label="District" required>
          <Select value={data.district || "Dharmapuri"} onValueChange={(v) => onChange({ district: v })}>
            <SelectTrigger><SelectValue placeholder="Select district" /></SelectTrigger>
            <SelectContent>
              {TN_DISTRICTS.map((d) => (
                <SelectItem key={d} value={d}>{d}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField label="State" required>
          <Input value={data.state} onChange={(e) => onChange({ state: e.target.value })} />
        </FormField>
        <FormField label="Pincode" required>
          <Input value={data.pincode} onChange={(e) => onChange({ pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder="6-digit pincode" maxLength={6} />
        </FormField>
      </CardContent>
    </Card>
  </div>
);
