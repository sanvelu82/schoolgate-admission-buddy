import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { DoorOpen, GraduationCap, History } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import StartYearCard from "@/components/promotion/StartYearCard";
import PromoteSection from "@/components/promotion/PromoteSection";
import ReadyToLeaveList from "@/components/promotion/ReadyToLeaveList";
import PromotionHistory from "@/components/promotion/PromotionHistory";
import { CLASS_OPTIONS } from "@/lib/admissionTypes";
import { subscribeStudents } from "@/lib/firestoreService";
import { subscribeAllFeeBills, subscribeFeeStructures, type FeeBill, type FeeStructure } from "@/lib/feeService";
import { subscribeStops, type BusStop } from "@/lib/transportService";
import { compareClasses } from "@/lib/pendingFeeReport";
import {
  subscribeAcademicYearSettings, subscribeLeavingStudents,
  type AcademicYearSettings, type LeavingStudent, type PromotionStudent,
} from "@/lib/academicYearService";

const TABS = ["promote", "leaving", "history"] as const;
type PromotionTab = (typeof TABS)[number];
const isTab = (t: string | null): t is PromotionTab => TABS.includes(t as PromotionTab);

/**
 * New academic year: start the year with its fees, promote each class +
 * section, the Ready to Leave list, and the promotion history (undo).
 */
const Promotion = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: PromotionTab = isTab(tabParam) ? tabParam : "promote";

  const [settings, setSettings] = useState<AcademicYearSettings | null>(null);
  const [students, setStudents] = useState<PromotionStudent[] | null>(null);
  const [bills, setBills] = useState<FeeBill[] | null>(null);
  const [structures, setStructures] = useState<FeeStructure[] | null>(null);
  const [stops, setStops] = useState<BusStop[]>([]);
  const [leavers, setLeavers] = useState<LeavingStudent[] | null>(null);

  useEffect(() => subscribeAcademicYearSettings(setSettings, () => toast.error("Unable to load the academic year")), []);
  useEffect(() => subscribeStudents((rows) => setStudents(rows as unknown as PromotionStudent[]), () => toast.error("Unable to load students")), []);
  useEffect(() => subscribeAllFeeBills(setBills, () => toast.error("Unable to load fee bills")), []);
  useEffect(() => subscribeFeeStructures(setStructures, () => toast.error("Unable to load fee configuration")), []);
  useEffect(() => subscribeStops(setStops, () => toast.error("Unable to load bus stops")), []);
  useEffect(() => subscribeLeavingStudents(setLeavers, () => toast.error("Unable to load the Ready to Leave list")), []);

  // School classes in order, plus any other class that has a fee set.
  const classes = useMemo(() => {
    const extra = (structures ?? []).map((s) => s.grade).filter((g) => g && !CLASS_OPTIONS.includes(g));
    return [...new Set([...CLASS_OPTIONS, ...extra])].sort(compareClasses);
  }, [structures]);

  const handleTabChange = (value: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", value);
    setSearchParams(next, { replace: true });
  };

  const loading = students === null || bills === null || structures === null;

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-screen-xl mx-auto w-full">
      <div className="min-w-0">
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <GraduationCap className="h-7 w-7 text-primary" /> New Academic Year
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Set next year's fees, promote students class by class, and handle students leaving school.</p>
      </div>

      <Tabs value={tab} onValueChange={handleTabChange}>
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="promote" className="gap-1.5"><GraduationCap className="h-4 w-4" /> Promote</TabsTrigger>
          <TabsTrigger value="leaving" className="gap-1.5">
            <DoorOpen className="h-4 w-4" /> Ready to Leave{leavers && leavers.length > 0 ? ` (${leavers.length})` : ""}
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5"><History className="h-4 w-4" /> Promotion History</TabsTrigger>
        </TabsList>

        <TabsContent value="promote" className="mt-4 space-y-5">
          <StartYearCard settings={settings} classes={classes} structures={structures ?? []} stops={stops} />
          <PromoteSection
            settings={settings}
            classes={classes}
            students={students ?? []}
            bills={bills ?? []}
            structures={structures ?? []}
            stops={stops}
            loading={loading}
          />
        </TabsContent>
        <TabsContent value="leaving" className="mt-4">
          <ReadyToLeaveList leavers={leavers ?? []} bills={bills ?? []} loading={leavers === null || bills === null} />
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <PromotionHistory />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Promotion;
