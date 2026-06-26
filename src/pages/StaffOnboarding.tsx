import { useState, useCallback, useEffect } from "react";
import { useNavigate, useSearchParams, useParams } from "react-router-dom";
import { type StaffMember, type StaffRole, addStaff, updateStaff, subscribeStaff } from "@/lib/facultyService";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { StepNavigation } from "@/components/admission/StepNavigation";
import { Step1Personal } from "@/components/staff-form/Step1Personal";
import { Step2Address } from "@/components/staff-form/Step2Address";
import { Step3Role } from "@/components/staff-form/Step3Role";
import { Step4Review } from "@/components/staff-form/Step4Review";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";

const STEPS = [
  { id: 1, label: "Personal Info", short: "Personal" },
  { id: 2, label: "Address", short: "Address" },
  { id: 3, label: "Role Details", short: "Role" },
  { id: 4, label: "Review", short: "Review" },
];

export const emptyStaffForm = (role: StaffRole): Omit<StaffMember, "id"> => ({
  name: "", phone: "", email: "", photo: "", role,
  doorNumber: "", street: "", areaLocality: "", cityVillage: "", district: "Dharmapuri", state: "Tamil Nadu", pincode: "",
  subject: "", classes: [], needsTransport: false, stopId: "", assignedBusId: "", assignedBusNumber: "", isActive: true,
});

const StaffOnboarding = () => {
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const initialRole = (searchParams.get("role") as StaffRole) || "teacher";
  
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<Omit<StaffMember, "id">>(emptyStaffForm(initialRole));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isFetching, setIsFetching] = useState(!!id);
  const [generatedStaffId, setGeneratedStaffId] = useState("");

  useEffect(() => {
    if (!id) {
      setIsFetching(false);
      return;
    }
    const fetchStaff = async () => {
      try {
        const snap = await getDoc(doc(db, "staff", id));
        if (snap.exists()) {
          setFormData(snap.data() as Omit<StaffMember, "id">);
        } else {
          toast.error("Staff member not found");
          navigate("/faculty");
        }
      } catch (err) {
        toast.error("Failed to load staff details");
      } finally {
        setIsFetching(false);
      }
    };
    fetchStaff();
  }, [id, navigate]);

  const validateStep = (step: number) => {
    if (step === 1) {
      if (!formData.name.trim()) return "Name is required.";
      if (!formData.phone.trim() || formData.phone.length < 10) return "Valid 10-digit phone number is required.";
    } else if (step === 2) {
      if (!formData.doorNumber?.trim() || !formData.street?.trim() || !formData.cityVillage?.trim() || !formData.pincode?.trim()) {
        return "Door Number, Street, City, and Pincode are required fields.";
      }
    } else if (step === 3) {
      if (!formData.role) return "Role is required.";
      if (formData.role === "teacher" && !formData.subject?.trim()) return "Subject is required for teachers.";
    }
    return null;
  };

  const nextStep = () => {
    const error = validateStep(currentStep);
    if (error) {
      toast.error(error);
      return;
    }
    setCurrentStep((prev) => Math.min(prev + 1, STEPS.length));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const prevStep = () => {
    setCurrentStep((prev) => Math.max(prev - 1, 1));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleUpdate = useCallback((updates: Partial<StaffMember>) => {
    setFormData((prev) => ({ ...prev, ...updates }));
  }, []);

  const handleSubmit = async () => {
    const error = validateStep(3);
    if (error) { toast.error(error); return; }

    setIsSubmitting(true);
    try {
      if (id) {
        await updateStaff(id, formData);
        toast.success("Staff profile updated successfully!");
        navigate(formData.role === "driver" || formData.role === "transport_admin" ? "/transport" : "/faculty");
      } else {
        const newStaffId = await addStaff(formData);
        setGeneratedStaffId(newStaffId);
        toast.success(`Staff member added successfully (${newStaffId})`);
      }
    } catch (err: any) {
      console.error(err);
      toast.error("Failed to save staff member: " + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (generatedStaffId) {
    return (
      <div className="p-6 max-w-2xl mx-auto space-y-6">
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-8 flex flex-col items-center justify-center text-center space-y-4">
          <div className="h-16 w-16 bg-emerald-100 rounded-full flex items-center justify-center text-emerald-600">
            <UserPlus className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-bold text-emerald-800">Staff Successfully Added!</h2>
          <p className="text-emerald-700">Generated ID: <span className="font-mono font-bold bg-white px-2 py-1 rounded">{generatedStaffId}</span></p>
          <div className="pt-4 flex gap-4">
            <Button onClick={() => {
              setFormData(emptyStaffForm(initialRole));
              setCurrentStep(1);
              setGeneratedStaffId("");
            }} variant="outline">Add Another</Button>
            <Button onClick={() => navigate(formData.role === "driver" || formData.role === "transport_admin" ? "/transport" : "/faculty")}>
              Go to List
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (isFetching) {
    return <div className="p-10 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-indigo-500" /></div>;
  }

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-6 animate-in fade-in zoom-in-95 duration-200">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{id ? "Edit Staff Profile" : "Add New Staff"}</h1>
          <p className="text-sm text-muted-foreground mt-1">Complete the onboarding details.</p>
        </div>
      </div>

      <StepNavigation steps={STEPS as any} currentStep={currentStep} onStepClick={(step) => {
        if (step < currentStep) setCurrentStep(step);
      }} />

      <div className="bg-card border shadow-sm rounded-xl p-4 sm:p-6">
        {currentStep === 1 && <Step1Personal data={formData} updateData={handleUpdate} />}
        {currentStep === 2 && <Step2Address data={formData} updateData={handleUpdate} />}
        {currentStep === 3 && <Step3Role data={formData} updateData={handleUpdate} />}
        {currentStep === 4 && <Step4Review data={formData} />}
      </div>

      <div className="flex items-center justify-between pt-4">
        <Button variant="outline" onClick={prevStep} disabled={currentStep === 1 || isSubmitting}>
          <ChevronLeft className="mr-2 h-4 w-4" /> Previous
        </Button>
        {currentStep < STEPS.length ? (
          <Button onClick={nextStep} className="bg-indigo-600 hover:bg-indigo-700 text-white">
            Next <ChevronRight className="ml-2 h-4 w-4" />
          </Button>
        ) : (
          <Button onClick={handleSubmit} disabled={isSubmitting} className="bg-emerald-600 hover:bg-emerald-700 text-white">
            {isSubmitting ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Saving...</>
            ) : (
              "Confirm & Save Staff"
            )}
          </Button>
        )}
      </div>
    </div>
  );
};

export default StaffOnboarding;
