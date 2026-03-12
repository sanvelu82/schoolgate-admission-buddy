import { useState, useCallback, useEffect } from "react";
import {
  StudentFormData,
  INITIAL_FORM_DATA,
  needsPreviousSchool,
} from "@/lib/admissionTypes";
import { saveStudent, getNextAdmissionNumber } from "@/lib/firestoreService";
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
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, UserPlus } from "lucide-react";
import { toast } from "sonner";

const Index = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<StudentFormData>({
    ...INITIAL_FORM_DATA,
    dateOfAdmission: new Date().toISOString().split("T")[0],
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    getNextAdmissionNumber().then((num) => {
      setFormData((prev) => ({ ...prev, admissionNumber: String(num) }));
    }).catch(() => {});
  }, []);

  const skippedSteps = needsPreviousSchool(formData.classApplyingFor) ? [] : [3];

  const getStepOrder = useCallback(() => {
    return [1, 2, ...(needsPreviousSchool(formData.classApplyingFor) ? [3] : []), 4, 5, 6, 7, 8, 9, 10, 11];
  }, [formData.classApplyingFor]);

  const handleChange = useCallback((updates: Partial<StudentFormData>) => {
    setFormData((prev) => ({ ...prev, ...updates }));
  }, []);

  const stepOrder = getStepOrder();
  const currentIdx = stepOrder.indexOf(currentStep);

  const goNext = () => {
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
    setIsSubmitting(true);
    try {
      await saveStudent(formData);
      toast.success("Student registered successfully!", {
        description: `Admission Number: ${formData.admissionNumber}`,
      });
      const today = new Date().toISOString().split("T")[0];
      setFormData({ ...INITIAL_FORM_DATA, dateOfAdmission: today });
      setCurrentStep(1);
      // Refresh admission number for next student
      getNextAdmissionNumber().then((num) => {
        setFormData((prev) => ({ ...prev, admissionNumber: String(num) }));
      }).catch(() => {});
    } catch (err) {
      console.error(err);
      toast.error("Failed to save student. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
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
      <div className="p-8 w-full">
        {renderStep()}

        {/* Navigation Buttons */}
        <div className="flex justify-between items-center mt-8 pb-8">
          <Button
            variant="outline"
            onClick={goPrev}
            disabled={currentIdx === 0}
          >
            <ChevronLeft className="h-4 w-4 mr-1" /> Previous
          </Button>

          {currentStep === 11 ? (
            <Button onClick={handleSubmit} size="lg" disabled={isSubmitting}>
              <UserPlus className="h-4 w-4 mr-2" />
              {isSubmitting ? "Saving..." : "Register Student"}
            </Button>
          ) : (
            <Button onClick={goNext}>
              Next <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Index;
