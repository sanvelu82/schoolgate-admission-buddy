import { STEPS } from "@/lib/admissionTypes";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";

interface StepNavigationProps {
  currentStep: number;
  onStepClick: (step: number) => void;
  skippedSteps: number[];
}

export const StepNavigation = ({ currentStep, onStepClick, skippedSteps }: StepNavigationProps) => {
  const visibleSteps = STEPS.filter((s) => !skippedSteps.includes(s.id));

  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-2 px-1">
      {visibleSteps.map((step, idx) => {
        const isActive = step.id === currentStep;
        const isCompleted = step.id < currentStep && !skippedSteps.includes(step.id);

        return (
          <div key={step.id} className="flex items-center">
            <button
              onClick={() => onStepClick(step.id)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all",
                isActive && "bg-primary text-primary-foreground shadow-sm",
                isCompleted && "bg-accent text-accent-foreground",
                !isActive && !isCompleted && "text-muted-foreground hover:bg-muted"
              )}
            >
              {isCompleted && <Check className="h-3 w-3" />}
              <span>{step.short}</span>
            </button>
            {idx < visibleSteps.length - 1 && (
              <span className="text-muted-foreground mx-1 text-xs">›</span>
            )}
          </div>
        );
      })}
    </div>
  );
};
