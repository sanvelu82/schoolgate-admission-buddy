import { useState, useCallback } from "react";
import {
  StudentFormData,
  INITIAL_FORM_DATA,
  needsPreviousSchool,
  generateRegistrationNumber,
  CLASS_CODES,
} from "@/lib/admissionTypes";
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
import { ChevronLeft, ChevronRight, UserPlus, GraduationCap } from "lucide-react";
import { toast } from "sonner";

// Simple serial counter (in production this would come from DB)
let serialCounter = 1;

const Index = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<StudentFormData>(INITIAL_FORM_DATA);

  const skippedSteps = needsPreviousSchool(formData.classApplyingFor) ? [] : [3];

  const getStepOrder = useCallback(() => {
    return [1, 2, ...(needsPreviousSchool(formData.classApplyingFor) ? [3] : []), 4, 5, 6, 7, 8, 9, 10, 11];
  }, [formData.classApplyingFor]);

  const handleChange = useCallback((updates: Partial<StudentFormData>) => {
    setFormData((prev) => {
      const next = { ...prev, ...updates };
      // Auto-generate registration number
      if (next.batch && next.classApplyingFor && CLASS_CODES[next.classApplyingFor]) {
        next.registrationNumber = generateRegistrationNumber(
          next.batch,
          CLASS_CODES[next.classApplyingFor],
          serialCounter
        );
      }
      return next;
    });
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

  const handleSubmit = () => {
    serialCounter++;
    toast.success("Student registered successfully!", {
      description: `Registration Number: ${formData.registrationNumber}`,
    });
    setFormData(INITIAL_FORM_DATA);
    setCurrentStep(1);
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
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card sticky top-0 z-10">
        <div className="container max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-primary flex items-center justify-center">
              <GraduationCap className="h-5 w-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-foreground">Admission Management</h1>
              <p className="text-xs text-muted-foreground">Private School — Tamil Nadu</p>
            </div>
          </div>
          <span className="text-xs text-muted-foreground hidden sm:block">
            Step {currentIdx + 1} of {stepOrder.length}
          </span>
        </div>
      </header>

      {/* Step Navigation */}
      <div className="border-b bg-card">
        <div className="container max-w-6xl mx-auto px-4 py-2">
          <StepNavigation currentStep={currentStep} onStepClick={(s) => { setCurrentStep(s); window.scrollTo(0, 0); }} skippedSteps={skippedSteps} />
        </div>
      </div>

      {/* Main Content */}
      <main className="container max-w-6xl mx-auto px-4 py-6">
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
            <Button onClick={handleSubmit} size="lg">
              <UserPlus className="h-4 w-4 mr-2" /> Register Student
            </Button>
          ) : (
            <Button onClick={goNext}>
              Next <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          )}
        </div>
      </main>
    </div>
  );
};

export default Index;
