import { useState } from "react";
import {
  StudentFormData,
  CLASS_OPTIONS,
  PREVIOUS_SCHOOL_EMPTY_FIELDS,
  calculateBatchAndCompletion,
  classRequiresAdmissionTypeChoice,
  getAdmissionTypeOptions,
  getDefaultAdmissionType,
  needsPreviousSchool,
} from "@/lib/admissionTypes";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField } from "./FormField";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

interface Props {
  data: StudentFormData;
  onChange: (updates: Partial<StudentFormData>) => void;
}

export const Step2AdmissionDetails = ({ data, onChange }: Props) => {
  const [pendingAdmissionTypeClass, setPendingAdmissionTypeClass] = useState<string | null>(null);
  const mediumValue = data.mediumOfInstruction || "English";

  const applyClassSelection = (cls: string, admissionType: string) => {
    const year = data.dateOfAdmission ? new Date(data.dateOfAdmission).getFullYear() : new Date().getFullYear();
    const { batch, completionYear } = calculateBatchAndCompletion(cls, year);

    onChange({
      classApplyingFor: cls,
      batch,
      completionYear,
      admissionType,
      ...(needsPreviousSchool(cls, admissionType) ? {} : PREVIOUS_SCHOOL_EMPTY_FIELDS),
    });
  };

  const handleClassChange = (cls: string) => {
    if (classRequiresAdmissionTypeChoice(cls)) {
      applyClassSelection(cls, "");
      setPendingAdmissionTypeClass(cls);
      return;
    }

    applyClassSelection(cls, getDefaultAdmissionType(cls));
    setPendingAdmissionTypeClass(null);
  };

  const handleAdmissionTypeChange = (admissionType: string) => {
    onChange({
      admissionType,
      ...(needsPreviousSchool(data.classApplyingFor, admissionType) ? {} : PREVIOUS_SCHOOL_EMPTY_FIELDS),
    });
    setPendingAdmissionTypeClass(null);
  };

  const handleDateChange = (date: string) => {
    onChange({ dateOfAdmission: date });
    if (data.classApplyingFor) {
      const year = new Date(date).getFullYear();
      const { batch, completionYear } = calculateBatchAndCompletion(data.classApplyingFor, year);
      onChange({ dateOfAdmission: date, batch, completionYear });
    }
  };

  const admissionTypeOptions = getAdmissionTypeOptions(data.classApplyingFor);

  return (
    <>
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
              <Select value={mediumValue} onValueChange={(v) => onChange({ mediumOfInstruction: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Tamil">Tamil</SelectItem>
                  <SelectItem value="English">English</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Admission Type" required>
              <Select value={data.admissionType} onValueChange={handleAdmissionTypeChange} disabled={!data.classApplyingFor}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>
                  {admissionTypeOptions.map((type) => (
                    <SelectItem key={type} value={type}>{type}</SelectItem>
                  ))}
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

      <AlertDialog open={Boolean(pendingAdmissionTypeClass)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Select Admission Type</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingAdmissionTypeClass} standard can be admitted as Direct or Transfer. Choose the admission type to continue.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => handleAdmissionTypeChange("Direct")}>
              Direct
            </Button>
            <Button onClick={() => handleAdmissionTypeChange("Transfer")}>
              Transfer
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
