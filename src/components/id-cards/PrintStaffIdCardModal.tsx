import { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, Loader2 } from "lucide-react";
import { renderCardToPngBlob, downloadPngBlob } from "@/lib/idCardExport";
import { StaffIdCard } from "./StaffIdCard";
import type { StaffMember } from "@/lib/facultyService";
import { toast } from "sonner";

interface PrintStaffIdCardModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: StaffMember | null;
}

export const PrintStaffIdCardModal = ({ open, onOpenChange, staff }: PrintStaffIdCardModalProps) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState(false);

  if (!staff) return null;

  const handleDownload = async () => {
    if (!cardRef.current) return;
    setExporting(true);
    try {
      const blob = await renderCardToPngBlob(cardRef.current);
      downloadPngBlob(blob, `Staff_ID_${staff.staffId || staff.name.replace(/\\s+/g, "_")}.png`);
      toast.success("ID Card downloaded successfully!");
    } catch (err) {
      console.error(err);
      toast.error("Failed to generate ID card");
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Staff ID Card Preview</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col items-center justify-center py-6 bg-slate-50 rounded-lg border border-slate-100 my-4">
          <div ref={cardRef} className="bg-white shadow-sm border border-slate-200">
            <StaffIdCard staff={staff} />
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={handleDownload} disabled={exporting} className="bg-indigo-600 hover:bg-indigo-700">
            {exporting ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Exporting...</>
            ) : (
              <><Download className="mr-2 h-4 w-4" /> Download ID Card</>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
