import React, { useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, Loader2, Edit3 } from "lucide-react";
import { toast } from "sonner";
import { renderCardToPngBlob, downloadPngBlob } from "@/lib/idCardExport";
import { StaffIdCardFront, getStaffExpiryDate } from "./StaffIdCard";
import type { StaffMember } from "@/lib/facultyService";

const ROLE_LABELS: Record<string, string> = {
	principal: "Principal",
	teacher: "Teacher",
	driver: "Driver",
	support: "Support Staff",
	transport_admin: "Transport Admin",
};

interface PrintStaffIdCardModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	staff: StaffMember | null;
}

export const PrintStaffIdCardModal = ({ open, onOpenChange, staff }: PrintStaffIdCardModalProps) => {
	const staffRef = useRef<HTMLDivElement>(null);
	const [isExporting, setIsExporting] = useState<string | null>(null);

	// Editable address (same pattern as student)
	const [customAddress, setCustomAddress] = useState("");
	const [showAddressEdit, setShowAddressEdit] = useState(false);
	const [initialized, setInitialized] = useState(false);

	if (!staff) return null;

	// Initialize address on first render (same logic as student address)
	if (!initialized) {
		const addr = [staff.areaLocality, staff.cityVillage, staff.district].filter(Boolean).join(", ");
		setCustomAddress(addr);
		setInitialized(true);
	}

	const expiryDate = getStaffExpiryDate();
	const role = ROLE_LABELS[staff.role] || "Staff";

	const handleDownload = async () => {
		if (!staffRef.current) return;
		setIsExporting("staff");
		try {
			const blob = await renderCardToPngBlob(staffRef.current);
			downloadPngBlob(blob, `Staff_ID_${staff.staffId || staff.name.replace(/\s+/g, "_")}.png`);
			toast.success("Staff ID Card downloaded successfully!");
		} catch (err) {
			console.error(err);
			toast.error("Failed to generate ID card");
		} finally {
			setIsExporting(null);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6">
				<DialogHeader className="mb-4">
					<DialogTitle>Print Staff ID Card</DialogTitle>
					<DialogDescription>Preview and download high-resolution PNG ID card for printing. Expiry: 3 years from download date.</DialogDescription>
				</DialogHeader>

				<div className="flex-1 overflow-y-auto space-y-12 pr-4 pb-4">
					{/* Staff ID Section */}
					<div className="space-y-4">
						<div className="flex items-center justify-between">
							<h3 className="text-lg font-semibold text-slate-800">Staff ID Card</h3>
							<Button onClick={handleDownload} disabled={!!isExporting} className="gap-2 bg-blue-600 hover:bg-blue-700">
								{isExporting === "staff" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
								Download Staff ID
							</Button>
						</div>

						{showAddressEdit && (
							<div className="bg-blue-50/50 p-4 rounded-lg border border-blue-100 flex flex-col gap-2">
								<label className="text-sm font-medium text-slate-700">Override Printed Address</label>
								<Input
									value={customAddress}
									onChange={e => setCustomAddress(e.target.value)}
									placeholder="Enter address to print..."
									className="bg-white"
								/>
								<p className="text-xs text-slate-500">This address will only be used for this ID card and will not be saved to the database.</p>
							</div>
						)}

						<div className="flex flex-col items-center gap-3 bg-slate-50 p-6 rounded-xl border border-slate-100">
							<Button variant="ghost" size="sm" onClick={() => setShowAddressEdit(!showAddressEdit)} className="text-blue-600 gap-1.5 self-end">
								<Edit3 className="h-3.5 w-3.5" /> Edit Print Address
							</Button>
							<div ref={staffRef} className="light-scope">
								<StaffIdCardFront
									name={staff.name}
									dob={role}
									fatherName={staff.phone}
									phone={staff.email || ""}
									address={customAddress}
									staffId={staff.staffId || ""}
									photoUrl={staff.photo || null}
									expiryDate={expiryDate}
								/>
							</div>
						</div>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
};
