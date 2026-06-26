import { STEPS } from "@/lib/admissionTypes";
import { cn } from "@/lib/utils";
import {
  Check,
  User,
  ClipboardList,
  School,
  Users,
  MapPin,
  Camera,
  Bus,
  IndianRupee,
  FileText,
  Award,
  ClipboardCheck,
  Printer,
} from "lucide-react";

const STEP_ICONS: Record<number, React.ElementType> = {
  1: User,
  2: ClipboardList,
  3: School,
  4: Users,
  5: MapPin,
  6: Camera,
  7: Bus,
  8: IndianRupee,
  9: FileText,
  10: Award,
  11: ClipboardCheck,
  12: Printer,
};

interface StepDef {
  id: number;
  short: string;
  label?: string;
}

interface StepNavigationProps {
  currentStep: number;
  onStepClick: (step: number) => void;
  skippedSteps?: number[];
  steps?: StepDef[];
}

export const StepNavigation = ({ currentStep, onStepClick, skippedSteps = [], steps = STEPS }: StepNavigationProps) => {
  const visibleSteps = steps.filter((s) => !skippedSteps.includes(s.id));

  return (
    <div className="flex items-center justify-center w-full overflow-x-auto px-4 py-1">
      {visibleSteps.map((step, idx) => {
        const isActive = step.id === currentStep;
        const isCompleted = step.id < currentStep && !skippedSteps.includes(step.id);
        const Icon = STEP_ICONS[step.id] ?? User;
        const isLast = idx === visibleSteps.length - 1;

        return (
          <div key={step.id} className="flex items-center">
            {/* Step item */}
            <button
              onClick={() => onStepClick(step.id)}
              className="flex flex-col items-center gap-1 group shrink-0 focus:outline-none"
            >
              {/* Circle */}
              <div
                className={cn(
                  "h-8 w-8 rounded-full flex items-center justify-center border-2 transition-all",
                  isActive && "bg-violet-600 border-violet-600 text-white shadow-md shadow-violet-200",
                  isCompleted && "bg-violet-500 border-violet-500 text-white",
                  !isActive && !isCompleted && "bg-white border-slate-200 text-slate-400 group-hover:border-violet-300 group-hover:text-violet-400"
                )}
              >
                {isCompleted
                  ? <Check className="h-3 w-3" />
                  : <Icon className="h-3 w-3" />}
              </div>
              {/* Label */}
              <span
                className={cn(
                  "text-[9px] font-semibold whitespace-nowrap transition-colors",
                  isActive && "text-violet-600",
                  isCompleted && "text-violet-500",
                  !isActive && !isCompleted && "text-slate-400"
                )}
              >
                {step.short}
              </span>
            </button>

            {/* Connector line */}
            {!isLast && (
              <div className="w-8 mx-0.5 mb-4 shrink-0">
                <div
                  className={cn(
                    "h-px w-full rounded-full transition-colors",
                    isCompleted ? "bg-violet-400" : "bg-slate-200"
                  )}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
