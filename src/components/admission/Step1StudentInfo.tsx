import { StudentFormData } from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useState, useEffect } from "react";
import { checkAadhaarExists } from "@/lib/firestoreService";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step1StudentInfo = ({ data, onChange, editingStudentId }: Props & { editingStudentId?: string }) => {
  const [duplicateError, setDuplicateError] = useState(false);
  const [isValidating, setIsValidating] = useState(false);

  useEffect(() => {
    if (data.aadhaarNumber && data.aadhaarNumber.length === 12) {
      setIsValidating(true);
      const targetId = data.registrationNumber || data.admissionNumber || editingStudentId;
      checkAadhaarExists(data.aadhaarNumber, [editingStudentId, targetId])
        .then(exists => setDuplicateError(!!exists))
        .catch(() => setDuplicateError(false))
        .finally(() => setIsValidating(false));
    } else {
      setDuplicateError(false);
    }
  }, [data.aadhaarNumber, editingStudentId]);

  return (
  <div className="animate-fade-in space-y-6">
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Student Basic Information</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <FormField label="Admission Number" required>
          <Input value={data.admissionNumber} disabled placeholder="Auto-generated" className="bg-muted" />
        </FormField>

        <FormField label="Registration Number">
          <Input value={data.registrationNumber} disabled placeholder="Auto-generated after class/batch selection" className="bg-muted" />
        </FormField>

        <FormField label="Student Full Name (as per Aadhaar)" required className="md:col-span-2">
          <Input value={data.studentFullName} onChange={(e) => onChange({ studentFullName: e.target.value })} placeholder="Enter full name as per Aadhaar" />
        </FormField>

        <FormField label="Gender" required>
          <Select value={data.gender} onValueChange={(v) => onChange({ gender: v })}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Male">Male</SelectItem>
              <SelectItem value="Female">Female</SelectItem>
              <SelectItem value="Other">Other</SelectItem>
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Date of Birth" required>
          <Input type="date" value={data.dateOfBirth} onChange={(e) => onChange({ dateOfBirth: e.target.value })} />
        </FormField>

        <FormField label="Blood Group">
          <Select value={data.bloodGroup} onValueChange={(v) => onChange({ bloodGroup: v })}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((bg) => (
                <SelectItem key={bg} value={bg}>{bg}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Aadhaar Number" required>
          <Input value={data.aadhaarNumber} onChange={(e) => onChange({ aadhaarNumber: e.target.value.replace(/\D/g, "").slice(0, 12) })} placeholder="12-digit Aadhaar number" maxLength={12} className={duplicateError ? "border-red-500 focus-visible:ring-red-500" : ""} />
          {data.aadhaarNumber && data.aadhaarNumber.length < 12 && (
            <p className="text-xs text-red-500 mt-1">Must be exactly 12 digits</p>
          )}
          {isValidating && (
            <p className="text-xs text-blue-500 mt-1">Checking Aadhaar...</p>
          )}
          {duplicateError && !isValidating && (
            <p className="text-xs text-red-500 mt-1 font-semibold">Student already admitted with this Aadhaar Number</p>
          )}
        </FormField>

        <FormField label="Religion" required>
          <Select value={data.religion} onValueChange={(v) => onChange({ religion: v })}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              {["Hindu", "Muslim", "Christian", "Sikh", "Buddhist", "Jain", "Other"].map((r) => (
                <SelectItem key={r} value={r}>{r}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Community" required>
          <Select value={data.community} onValueChange={(v) => onChange({ community: v })}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              {["OC", "BC", "MBC", "SC", "ST"].map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Mother Tongue" required>
          <Select value={data.motherTongue} onValueChange={(v) => onChange({ motherTongue: v })}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              {["Tamil", "English", "Telugu", "Kannada", "Malayalam", "Hindi", "Urdu", "Other"].map((l) => (
                <SelectItem key={l} value={l}>{l}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Nationality" required>
          <Input value={data.nationality} onChange={(e) => onChange({ nationality: e.target.value })} />
        </FormField>
      </CardContent>
    </Card>
  </div>
  );
};
