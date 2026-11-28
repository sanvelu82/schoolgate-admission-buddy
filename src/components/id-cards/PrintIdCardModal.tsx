import React, { useRef, useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Download, Loader2, User, Edit3 } from "lucide-react";
import { toast } from "sonner";
import { StudentFormData } from "@/lib/admissionTypes";
import { renderCardToPngBlob, downloadPngBlob } from "@/lib/idCardExport";
import { StudentIdCardFront } from "./StudentIdCard";
import { ParentIdCardFront, ParentIdCardBack, ChildInfo } from "./ParentIdCard";
import { getChildrenByParentPhones } from "@/lib/firestoreService";
import { cn } from "@/lib/utils";

interface PrintIdCardModalProps {
	isOpen: boolean;
	onClose: () => void;
	student: StudentFormData & { id: string };
}

function parseCompletionYear(value: string) {
	const trimmed = (value || "").trim();
	if (!trimmed) return 0;
	const numberValue = Number(trimmed);
	if (!Number.isFinite(numberValue)) return 0;
	if (trimmed.length <= 2) return 2000 + numberValue;
	return numberValue;
}

export function PrintIdCardModal({ isOpen, onClose, student }: PrintIdCardModalProps) {
	const studentRef = useRef<HTMLDivElement>(null);
	const parentFrontRef = useRef<HTMLDivElement>(null);
	const parentBackRef = useRef<HTMLDivElement>(null);

	const [isExporting, setIsExporting] = useState<string | null>(null);
	const [childrenList, setChildrenList] = useState<ChildInfo[]>([]);

	const today = new Date();
	const pad = (n: number) => String(n).padStart(2, "0");
	const issuedDate = `${today.getFullYear()} ${pad(today.getMonth() + 1)} ${pad(today.getDate())}`;

	let expiryYear = parseCompletionYear(student.completionYear);
	if (!expiryYear && student.registrationNumber) {
		const yy = student.registrationNumber.substring(2, 4);
		if (yy && !isNaN(parseInt(yy))) {
			expiryYear = 2000 + parseInt(yy);
		}
	}
	if (!expiryYear) expiryYear = today.getFullYear() + 1;
	const studentExpiryDate = `30/04/${expiryYear}`;
	const expiryDate = `${expiryYear} 04 30`;

	const parentId = student.parentIdNumber || "";

	const [parentMode, setParentMode] = useState<"father" | "mother">(student.fatherPhoto ? "father" : "mother");
	const isFather = parentMode === "father";

	const parentDisplayName = isFather ? student.fatherName : student.motherName;
	const parentPhone = student.fatherMobile || student.motherMobile;
	const parentEmail = isFather ? (student.fatherEmail ?? "") : (student.motherEmail ?? "");
	const parentGender = isFather ? "M" : "F";
	const parentPhoto = isFather ? student.fatherPhoto : student.motherPhoto;
	
	const [customStudentAddress, setCustomStudentAddress] = useState(() => 
		[student.areaLocality, student.cityVillage, student.district].filter(Boolean).join(", ")
	);

	const [customParentAddress, setCustomParentAddress] = useState(() => 
		[student.doorNumber, student.street, student.areaLocality, student.cityVillage, student.district, student.state, student.pincode].filter(Boolean).join(", ")
	);

	const [showStudentAddressEdit, setShowStudentAddressEdit] = useState(false);
	const [showParentAddressEdit, setShowParentAddressEdit] = useState(false);

	useEffect(() => {
		if (!isOpen) return;
		let active = true;
		const loadChildren = async () => {
			try {
				const rows = await getChildrenByParentPhones(student.fatherMobile || "", student.motherMobile || "");
				if (!active) return;
				const sorted = rows.map(r => ({
					regNo: r.registrationNumber || r.admissionNumber,
					name: (r.studentFullName || "").toUpperCase(),
					photo: r.studentPhoto,
					grade: r.classApplyingFor,
					completionYear: r.completionYear,
				}));
				if (sorted.length > 0) {
					setChildrenList(sorted);
					return;
				}
			} catch (e) {}
			if (active) {
				setChildrenList([{
					regNo: student.registrationNumber || student.admissionNumber,
					name: (student.studentFullName || "").toUpperCase(),
					photo: student.studentPhoto,
					grade: student.classApplyingFor,
					completionYear: student.completionYear,
				}]);
			}
		};
		loadChildren();
		return () => { active = false; };
	}, [isOpen, student]);

	const handleDownloadBoth = async () => {
		setIsExporting("parentBoth");
		try {
			if (!parentFrontRef.current || !parentBackRef.current) throw new Error("Elements not found");

			const frontBlob = await renderCardToPngBlob(parentFrontRef.current);
			downloadPngBlob(frontBlob, `${parentDisplayName}_Parent_ID_Front.png`);

			await new Promise(resolve => setTimeout(resolve, 500));

			const backBlob = await renderCardToPngBlob(parentBackRef.current);
			downloadPngBlob(backBlob, `${parentDisplayName}_Parent_ID_Back.png`);

			toast.success(`Downloaded Parent ID Card Front and Back`);
		} catch (error) {
			console.error(error);
			toast.error("Failed to generate ID card");
		} finally {
			setIsExporting(null);
		}
	};

	return (
		<Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6">
				<DialogHeader className="mb-4">
					<DialogTitle>Print ID Cards</DialogTitle>
					<DialogDescription>Preview and download high-resolution PNG ID cards for printing.</DialogDescription>
				</DialogHeader>

				<div className="flex-1 overflow-y-auto space-y-12 pr-4 pb-4">
					{/* Student ID Section */}
					<div className="space-y-4">
						<div className="flex items-center justify-between">
							<h3 className="text-lg font-semibold text-slate-800">Student ID Card</h3>
							<Button onClick={() => {
								setIsExporting("student");
								renderCardToPngBlob(studentRef.current!)
									.then(blob => {
										downloadPngBlob(blob, `${student.studentFullName}_Student_ID.png`);
										toast.success(`Downloaded Student ID`);
									})
									.catch(err => {
										console.error(err);
										toast.error("Failed to generate ID card");
									})
									.finally(() => setIsExporting(null));
							}} disabled={!!isExporting} className="gap-2 bg-blue-600 hover:bg-blue-700">
								{isExporting === "student" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
								Download Student ID
							</Button>
						</div>
						
						{showStudentAddressEdit && (
							<div className="bg-blue-50/50 p-4 rounded-lg border border-blue-100 flex flex-col gap-2">
								<label className="text-sm font-medium text-slate-700">Override Printed Student Address</label>
								<Input 
									value={customStudentAddress} 
									onChange={e => setCustomStudentAddress(e.target.value)}
									placeholder="Enter address to print..."
									className="bg-white"
								/>
								<p className="text-xs text-slate-500">This address will only be used for this ID card and will not be saved to the database.</p>
							</div>
						)}

						<div className="flex flex-col items-center gap-3 bg-slate-50 p-6 rounded-xl border border-slate-100">
							<Button variant="ghost" size="sm" onClick={() => setShowStudentAddressEdit(!showStudentAddressEdit)} className="text-blue-600 gap-1.5 self-end">
								<Edit3 className="h-3.5 w-3.5" /> Edit Print Address
							</Button>
							<div ref={studentRef} className="light-scope">
								<StudentIdCardFront
									name={student.studentFullName}
									dob={student.dateOfBirth?.split("-").reverse().join("/") || ""}
									fatherName={student.fatherName}
									phone={student.fatherMobile || student.motherMobile}
									address={customStudentAddress}
									regNo={student.registrationNumber || student.admissionNumber}
									photoUrl={student.studentPhoto}
									transportRequired={student.transportRequired as any}
									expiryDate={studentExpiryDate}
								/>
							</div>
						</div>
					</div>

					{/* Parent ID Section */}
					<div className="space-y-4">
						<div className="flex items-center justify-between">
							<div className="flex items-center gap-4">
								<h3 className="text-lg font-semibold text-slate-800">Parent ID Card</h3>
								<div className="flex rounded-lg border border-slate-200 overflow-hidden ml-2">
									<button
										onClick={() => setParentMode("father")}
										disabled={!student.fatherPhoto}
										className={cn(
											"px-3 py-1 text-sm font-medium transition-colors flex items-center gap-1.5",
											parentMode === "father" ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50",
											!student.fatherPhoto && "opacity-50 cursor-not-allowed"
										)}
									>
										<User className="h-3.5 w-3.5" /> Father
									</button>
									<button
										onClick={() => setParentMode("mother")}
										disabled={!student.motherPhoto}
										className={cn(
											"px-3 py-1 text-sm font-medium transition-colors flex items-center gap-1.5 border-l border-slate-200",
											parentMode === "mother" ? "bg-pink-500 text-white" : "bg-white text-slate-600 hover:bg-slate-50",
											!student.motherPhoto && "opacity-50 cursor-not-allowed"
										)}
									>
										<User className="h-3.5 w-3.5" /> Mother
									</button>
								</div>
							</div>
							<Button onClick={handleDownloadBoth} disabled={!!isExporting} variant="outline" className="gap-2">
								{isExporting === "parentBoth" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
								Download Both Sides
							</Button>
						</div>

						{showParentAddressEdit && (
							<div className="bg-pink-50/50 p-4 rounded-lg border border-pink-100 flex flex-col gap-2">
								<label className="text-sm font-medium text-slate-700">Override Printed Parent Address</label>
								<Textarea 
									value={customParentAddress} 
									onChange={e => setCustomParentAddress(e.target.value)}
									placeholder="Enter address to print..."
									className="bg-white min-h-[60px]"
								/>
								<p className="text-xs text-slate-500">This address will only be used for this ID card and will not be saved to the database.</p>
							</div>
						)}

						<div className="flex flex-col items-center gap-3 bg-slate-50 p-6 rounded-xl border border-slate-100">
							<Button variant="ghost" size="sm" onClick={() => setShowParentAddressEdit(!showParentAddressEdit)} className="text-pink-600 gap-1.5 self-end">
								<Edit3 className="h-3.5 w-3.5" /> Edit Print Address
							</Button>
							<div className="flex flex-wrap gap-8 justify-center">
							<div className="space-y-2">
								<p className="text-sm text-center font-medium text-slate-500">Front Side</p>
								<div ref={parentFrontRef} className="light-scope">
									<ParentIdCardFront
										parentId={parentId}
										name={parentDisplayName}
										gender={parentGender}
										phone={parentPhone}
										email={parentEmail}
										address={customParentAddress}
										photoUrl={parentPhoto}
										issuedDate={issuedDate}
										expiryDate={expiryDate}
									/>
								</div>
							</div>
							<div className="space-y-2">
								<p className="text-sm text-center font-medium text-slate-500">Back Side</p>
								<div ref={parentBackRef} className="light-scope">
									<ParentIdCardBack children={childrenList} />
								</div>
							</div>
							</div>
						</div>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
