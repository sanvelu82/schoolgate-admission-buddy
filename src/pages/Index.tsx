import { useState, useCallback, useEffect } from "react";
import {
  StudentFormData,
  INITIAL_FORM_DATA,
  needsPreviousSchool,
} from "@/lib/admissionTypes";
import {
  saveStudent,
  getNextAdmissionNumber,
  getNextRegistrationNumber,
  checkAadhaarExists,
} from "@/lib/firestoreService";
import { StepNavigation } from "@/components/admission/StepNavigation";
import { Step1StudentInfo } from "@/components/admission/Step1StudentInfo";
import { Step2AdmissionDetails } from "@/components/admission/Step2AdmissionDetails";
import { Step3PreviousSchool } from "@/components/admission/Step3PreviousSchool";
import { Step4ParentDetails } from "@/components/admission/Step4ParentDetails";
import { Step5Address } from "@/components/admission/Step5Address";
import { Step6Photos } from "@/components/admission/Step6Photos";
import { Step7Transport } from "@/components/admission/Step7Transport";
import { Step8Fees } from "@/components/admission/Step8Fees";
import { Step9RTE } from "@/components/admission/Step9RTE";
import { Step10Certificate } from "@/components/admission/Step10Certificate";
import { Step11Review } from "@/components/admission/Step11Review";
import { Step12Print } from "@/components/admission/Step12Print";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { createAdmissionApplicationPdf } from "@/lib/admissionFormPdf";

const Index = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<StudentFormData>({
    ...INITIAL_FORM_DATA,
    dateOfAdmission: new Date().toISOString().split("T")[0],
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registeredAdmissionNo, setRegisteredAdmissionNo] = useState("");
  const [admissionPdf, setAdmissionPdf] = useState<Blob | null>(null);
  // Snapshot of saved form data used in step 12 (so the print step always
  // has consistent data even if formData is modified elsewhere)
  const [savedFormSnapshot, setSavedFormSnapshot] = useState<StudentFormData | null>(null);

  useEffect(() => {
    getNextAdmissionNumber().then((num) => {
      setFormData((prev) => ({ ...prev, admissionNumber: String(num) }));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!formData.batch || !formData.completionYear || !formData.classApplyingFor) {
      setFormData((prev) => (prev.registrationNumber ? { ...prev, registrationNumber: "" } : prev));
      return;
    }

    let active = true;
    getNextRegistrationNumber({
      batch: formData.batch,
      completionYear: formData.completionYear,
      classApplyingFor: formData.classApplyingFor,
    }).then((registrationNumber) => {
      if (!active) return;
      setFormData((prev) =>
        prev.registrationNumber === registrationNumber
          ? prev
          : { ...prev, registrationNumber }
      );
    }).catch(() => {});

    return () => {
      active = false;
    };
  }, [formData.batch, formData.completionYear, formData.classApplyingFor]);

  const skippedSteps = needsPreviousSchool(formData.classApplyingFor, formData.admissionType) ? [] : [3];

  const getStepOrder = useCallback(() => {
    return [1, 2, ...(needsPreviousSchool(formData.classApplyingFor, formData.admissionType) ? [3] : []), 4, 5, 6, 7, 8, 9, 10, 11, 12];
  }, [formData.admissionType, formData.classApplyingFor]);

  const handleChange = useCallback((updates: Partial<StudentFormData>) => {
    setFormData((prev) => ({ ...prev, ...updates }));
  }, []);

  const stepOrder = getStepOrder();
  const currentIdx = stepOrder.indexOf(currentStep);

  const [isValidatingAadhaar, setIsValidatingAadhaar] = useState(false);

  const validatePhotoRequirements = () => {
    if (!formData.studentPhoto) return "Student photo is required.";
    if (!formData.fatherPhoto && !formData.motherPhoto) {
      return "Upload at least one parent photo (father or mother).";
    }
    return "";
  };

  const goNext = async () => {
    if (currentStep === 1 && formData.aadhaarNumber && formData.aadhaarNumber.length === 12) {
      setIsValidatingAadhaar(true);
      try {
        const exists = await checkAadhaarExists(formData.aadhaarNumber);
        if (exists) {
          toast.error(`Student already admitted with this Aadhaar Number (${formData.aadhaarNumber})`);
          setIsValidatingAadhaar(false);
          return;
        }
      } catch (err) {
        console.error("Aadhaar validation failed", err);
      }
      setIsValidatingAadhaar(false);
    }

    if (currentStep === 6) {
      const photoError = validatePhotoRequirements();
      if (photoError) {
        toast.error(photoError);
        return;
      }
    }

    if (currentIdx < stepOrder.length - 1) {
      setCurrentStep(stepOrder[currentIdx + 1]);
      window.scrollTo(0, 0);
    }
  };

  const goPrev = () => {
    if (currentIdx > 0) {
      setCurrentStep(stepOrder[currentIdx - 1]);
      window.scrollTo(0, 0);
    }
  };

  const handleSubmit = async () => {
    const photoError = validatePhotoRequirements();
    if (photoError) {
      toast.error(photoError);
      return;
    }

    setIsSubmitting(true);
    try {
      const savedStudent = await saveStudent(formData);

      // Use the complete saved student data which includes the actual uploaded photo URLs
      setFormData(savedStudent);

      let pdfBlob: Blob | null = null;
      try {
        pdfBlob = await createAdmissionApplicationPdf(savedStudent);
      } catch (pdfError) {
        console.error(pdfError);
        const message = pdfError instanceof Error ? pdfError.message : "Unknown error";
        toast.warning("Student saved, but PDF generation failed.", { description: message });
      }

      setRegisteredAdmissionNo(savedStudent.admissionNumber);
      setAdmissionPdf(pdfBlob);
      setSavedFormSnapshot(savedStudent);

      toast.success("Student registered successfully!", {
        description: `Admission Number: ${savedStudent.admissionNumber}`,
      });

      // Move to Print step
      setCurrentStep(12);
      window.scrollTo(0, 0);
    } catch (err) {
      console.error(err);
      toast.error("Failed to save student. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNewRegistration = () => {
    const today = new Date().toISOString().split("T")[0];
    setFormData({ ...INITIAL_FORM_DATA, dateOfAdmission: today });
    setSavedFormSnapshot(null);
    setAdmissionPdf(null);
    setRegisteredAdmissionNo("");
    setCurrentStep(1);
    window.scrollTo(0, 0);
    // Refresh admission number
    getNextAdmissionNumber().then((num) => {
      setFormData((prev) => ({ ...prev, admissionNumber: String(num) }));
    }).catch(() => {});
  };

  const renderStep = () => {
    switch (currentStep) {
      case 1: return <Step1StudentInfo data={formData} onChange={handleChange} />;
      case 2: return <Step2AdmissionDetails data={formData} onChange={handleChange} />;
      case 3: return <Step3PreviousSchool data={formData} onChange={handleChange} />;
      case 4: return <Step4ParentDetails data={formData} onChange={handleChange} />;
      case 5: return <Step5Address data={formData} onChange={handleChange} />;
      case 6: return <Step6Photos data={formData} onChange={handleChange} />;
      case 7: return <Step7Transport data={formData} onChange={handleChange} />;
      case 8: return <Step8Fees data={formData} onChange={handleChange} />;
      case 9: return <Step9RTE data={formData} onChange={handleChange} />;
      case 10: return <Step10Certificate data={formData} onChange={handleChange} />;
      case 11: return <Step11Review data={formData} />;
      case 12: return (
        <Step12Print
          data={savedFormSnapshot ?? formData}
          admissionPdf={admissionPdf}
          admissionNumber={registeredAdmissionNo || formData.admissionNumber}
          onNewRegistration={handleNewRegistration}
        />
      );
      default: return null;
    }
  };

  return (
    <div className="bg-white min-h-screen">
      {/* Step Navigation */}
      <div className="border-b bg-white sticky top-20 z-[5] shadow-sm">
        <div className="px-4 py-3 flex items-center justify-center">
          <StepNavigation currentStep={currentStep} onStepClick={(s) => { setCurrentStep(s); window.scrollTo(0, 0); }} skippedSteps={skippedSteps} />
        </div>
      </div>

      {/* Main Content — full width */}
      <form
        className="p-8 w-full"
        onSubmit={(e) => {
          e.preventDefault();
          if (currentStep === 11) {
            handleSubmit();
          } else {
            goNext();
          }
        }}
      >
        {renderStep()}

        {/* Navigation Buttons — hidden on step 12 (it has its own actions) */}
        {currentStep !== 12 && (
          <div className="flex justify-between items-center mt-8 pb-8">
            <Button
              type="button"
              variant="outline"
              onClick={goPrev}
              disabled={currentIdx === 0}
            >
              <ChevronLeft className="h-4 w-4 mr-1" /> Previous
            </Button>

            {currentStep === 11 ? (
              <Button type="submit" size="lg" disabled={isSubmitting}>
                <UserPlus className="h-4 w-4 mr-2" />
                {isSubmitting ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving...</>
                ) : "Register Student"}
              </Button>
            ) : (
              <Button type="submit" disabled={isValidatingAadhaar}>
                {isValidatingAadhaar ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Verifying...</> : <>Next <ChevronRight className="h-4 w-4 ml-1" /></>}
              </Button>
            )}
          </div>
        )}
      </form>
    </div>
  );
};

export default Index;
