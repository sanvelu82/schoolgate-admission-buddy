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
  getStudentByAdmissionNumber,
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
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Download, Loader2, Printer, Search, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import {
  createAdmissionApplicationPdf,
  downloadAdmissionApplicationPdf,
  printAdmissionApplicationPdf,
} from "@/lib/admissionFormPdf";

const Index = () => {
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<StudentFormData>({
    ...INITIAL_FORM_DATA,
    dateOfAdmission: new Date().toISOString().split("T")[0],
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastRegisteredAdmissionNo, setLastRegisteredAdmissionNo] = useState("");
  const [lastApplicationPdf, setLastApplicationPdf] = useState<Blob | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isLoadingExisting, setIsLoadingExisting] = useState(false);
  const [lookupAdmissionNo, setLookupAdmissionNo] = useState("703");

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
    return [1, 2, ...(needsPreviousSchool(formData.classApplyingFor, formData.admissionType) ? [3] : []), 4, 5, 6, 7, 8, 9, 10, 11];
  }, [formData.admissionType, formData.classApplyingFor]);

  const handleChange = useCallback((updates: Partial<StudentFormData>) => {
    setFormData((prev) => ({ ...prev, ...updates }));
  }, []);

  const stepOrder = getStepOrder();
  const currentIdx = stepOrder.indexOf(currentStep);

  const validatePhotoRequirements = () => {
    if (!formData.studentPhoto) return "Student photo is required.";
    if (!formData.fatherPhoto && !formData.motherPhoto) {
      return "Upload at least one parent photo (father or mother).";
    }
    return "";
  };

  const goNext = () => {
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
      await saveStudent(formData);

      setLastRegisteredAdmissionNo(formData.admissionNumber);
      try {
        const pdfBlob = await createAdmissionApplicationPdf(formData);
        setLastApplicationPdf(pdfBlob);
      } catch (pdfError) {
        console.error(pdfError);
        setLastApplicationPdf(null);
        const message = pdfError instanceof Error ? pdfError.message : "Unknown error";
        toast.warning("Student saved, but PDF generation failed.", {
          description: message,
        });
      }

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

  const handleDownloadApplication = () => {
    if (!lastApplicationPdf) return;
    downloadAdmissionApplicationPdf(lastApplicationPdf, lastRegisteredAdmissionNo);
  };

  const handlePrintApplication = () => {
    if (!lastApplicationPdf) return;
    try {
      printAdmissionApplicationPdf(lastApplicationPdf);
    } catch (error) {
      console.error(error);
      toast.error("Unable to open print preview.");
    }
  };

  const handleGenerateFromCurrentData = async () => {
    setIsGeneratingPdf(true);
    try {
      const pdfBlob = await createAdmissionApplicationPdf(formData);
      setLastApplicationPdf(pdfBlob);
      setLastRegisteredAdmissionNo(formData.admissionNumber);
      toast.success("Application PDF generated from current data.");
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : "Unknown error";
      toast.error("Failed to generate application PDF.", {
        description: message,
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleLoadExistingByAdmissionNo = async () => {
    const target = lookupAdmissionNo.trim();
    if (!target) {
      toast.error("Enter an admission number.");
      return;
    }

    setIsLoadingExisting(true);
    try {
      const record = await getStudentByAdmissionNumber(target);
      if (!record) {
        toast.error(`No record found for admission number ${target}.`);
        return;
      }

      setFormData({
        ...INITIAL_FORM_DATA,
        ...record,
      });
      setCurrentStep(11);
      setLastApplicationPdf(null);
      toast.success(`Loaded admission number ${target} from Firebase.`);
    } catch (error) {
      console.error(error);
      toast.error("Failed to load data from Firebase.");
    } finally {
      setIsLoadingExisting(false);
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
        {currentStep === 11 && (
          <div className="mb-6 p-4 rounded-lg border border-slate-200 bg-slate-50 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-2">
              <Input
                value={lookupAdmissionNo}
                onChange={(e) => setLookupAdmissionNo(e.target.value.replace(/\D/g, ""))}
                className="w-40 bg-white"
                placeholder="Admission no"
              />
              <Button variant="outline" onClick={handleLoadExistingByAdmissionNo} disabled={isLoadingExisting}>
                {isLoadingExisting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Search className="h-4 w-4 mr-2" />}
                Load From Firebase
              </Button>
            </div>
            <Button onClick={handleGenerateFromCurrentData} disabled={isGeneratingPdf}>
              {isGeneratingPdf ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
              Generate PDF (No Save)
            </Button>
          </div>
        )}

        {lastApplicationPdf && (
          <div className="mb-6 p-4 rounded-lg border border-emerald-200 bg-emerald-50 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-sm font-semibold text-emerald-900">Application Form Ready</p>
              <p className="text-sm text-emerald-800">
                Admission No: {lastRegisteredAdmissionNo || "N/A"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={handlePrintApplication} className="border-emerald-300 text-emerald-900 hover:bg-emerald-100">
                <Printer className="h-4 w-4 mr-2" />
                Print Form
              </Button>
              <Button onClick={handleDownloadApplication} className="bg-emerald-700 hover:bg-emerald-800 text-white">
                <Download className="h-4 w-4 mr-2" />
                Download PDF
              </Button>
            </div>
          </div>
        )}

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
