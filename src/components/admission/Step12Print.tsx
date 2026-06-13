

import { useEffect, useMemo, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { getFontEmbedCSS, toBlob, toPng } from "html-to-image";
import html2canvas from "html2canvas";
import { CLASS_OPTIONS, StudentFormData } from "@/lib/admissionTypes";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Printer, Download, RotateCcw, User, Users } from "lucide-react";
import { downloadAdmissionApplicationPdf, printAdmissionApplicationPdf } from "@/lib/admissionFormPdf";
import { getChildrenByParentPhones, type ParentChildStudent } from "@/lib/firestoreService";
import { ParentIdCardFront, ParentIdCardBack } from "@/components/id-cards/ParentIdCard";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Props {
	data: StudentFormData;
	admissionPdf: Blob | null;
	admissionNumber: string;
	onNewRegistration: () => void;
}

interface ChildInfo {
	regNo: string;
	name: string;
	photo: string | null;
	grade: string;
	completionYear: string;
}

function parseCompletionYear(value: string) {
	const trimmed = (value || "").trim();
	if (!trimmed) return 0;
	const numberValue = Number(trimmed);
	if (!Number.isFinite(numberValue)) return 0;
	if (trimmed.length <= 2) return 2000 + numberValue;
	return numberValue;
}

function formatAddress(data: StudentFormData) {
	return [data.doorNumber, data.street, data.areaLocality, data.cityVillage, data.district, data.state, data.pincode]
		.filter(Boolean)
		.join(", ");
}

function getGradeRank(grade?: string) {
	const g = (grade || "").toUpperCase();
	if (g.includes("PRE-KG")) return -3;
	if (g.includes("LKG")) return -2;
	if (g.includes("UKG")) return -1;
	const match = g.match(/\d+/);
	return match ? parseInt(match[0]) : 0;
}

function toChildInfo(r: ParentChildStudent): ChildInfo {
	return {
		regNo: r.registrationNumber || r.admissionNumber,
		name: (r.studentFullName || "").toUpperCase(),
		photo: r.studentPhoto,
		grade: r.classApplyingFor,
		completionYear: r.completionYear,
	};
}

// ─── Main Step12Print Component ───────────────────────────────────────────────

const renderCardToPngBlob = async (element: HTMLElement) => {
	return await toBlob(element, { pixelRatio: 2, cacheBust: true });
};

const downloadPngBlob = (blob: Blob | null, filename: string) => {
	if (!blob) return;
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	URL.revokeObjectURL(url);
};

export const Step12Print = ({ data, admissionPdf, admissionNumber, onNewRegistration }: Props) => {
	const [parentMode, setParentMode] = useState<"father" | "mother">(
		data.fatherPhoto ? "father" : "mother"
	);
	const printRef = useRef<HTMLDivElement>(null);
	const frontPrintRef = useRef<HTMLDivElement>(null);
	const backPrintRef = useRef<HTMLDivElement>(null);
	const [children, setChildren] = useState<ChildInfo[]>([]);
	const [isLoadingChildren, setIsLoadingChildren] = useState(false);
	const [isExporting, setIsExporting] = useState<string | false>(false);

	const isFather      = parentMode === "father";
	const displayName   = isFather ? data.fatherName    : data.motherName;
	const displayPhone  = data.fatherMobile || data.motherMobile;
	const displayEmail  = isFather ? (data.fatherEmail ?? "") : (data.motherEmail ?? "");
	const displayGender = isFather ? "M" : "F";
	const displayPhoto  = isFather ? data.fatherPhoto   : data.motherPhoto;

	const today      = new Date();
	const pad        = (n: number) => String(n).padStart(2, "0");
	const issuedDate = `${today.getFullYear()} ${pad(today.getMonth() + 1)} ${pad(today.getDate())}`;
	const expiryYear = useMemo(() => {
		const firstChildYear = parseCompletionYear(children[0]?.completionYear || "");
		if (firstChildYear > 0) return firstChildYear;

		const currentStudentYear = parseCompletionYear(data.completionYear);
		if (currentStudentYear > 0) return currentStudentYear;

		return today.getFullYear() + 1;
	}, [children, data.completionYear, today]);
	const expiryDate = `${expiryYear} 04 30`;
	const address    = formatAddress(data);

	const hasFatherPhoto = !!data.fatherPhoto;
	const hasMotherPhoto = !!data.motherPhoto;

	useEffect(() => {
		let active = true;

		const loadChildren = async () => {
			setIsLoadingChildren(true);
			try {
				const rows = await getChildrenByParentPhones(data.fatherMobile || "", data.motherMobile || "");
				if (!active) return;

				const sorted = rows
					.slice()
					.sort((a, b) => {
						const gradeDiff = getGradeRank(b.classApplyingFor) - getGradeRank(a.classApplyingFor);
						if (gradeDiff !== 0) return gradeDiff;
						return (a.studentFullName || "").localeCompare(b.studentFullName || "");
					})
					.slice(0, 4)
					.map(toChildInfo);

				if (sorted.length > 0) {
					setChildren(sorted);
					return;
				}
			} catch {
				// Fall back to current student below.
			}

			if (!active) return;
			setChildren([
				{
					regNo: data.registrationNumber || data.admissionNumber,
					name: (data.studentFullName || "").toUpperCase(),
					photo: data.studentPhoto,
					grade: data.classApplyingFor,
					completionYear: data.completionYear,
				},
			]);
		};

		loadChildren().finally(() => {
			if (active) setIsLoadingChildren(false);
		});

		return () => {
			active = false;
		};
	}, [data.fatherMobile, data.motherMobile, data.registrationNumber, data.admissionNumber, data.studentFullName, data.studentPhoto, data.classApplyingFor, data.completionYear]);

	const childCountText = useMemo(() => {
		if (isLoadingChildren) return "Loading children...";
		return `${children.length} child${children.length === 1 ? "" : "ren"} (sorted by grade)`;
	}, [children.length, isLoadingChildren]);

	const handlePrintAdmissionForm = () => {
		if (!admissionPdf) return;
		try {
			printAdmissionApplicationPdf(admissionPdf);
		} catch {
			console.error("Unable to open print preview.");
			downloadAdmissionApplicationPdf(admissionPdf, admissionNumber);
			toast.warning("Popup blocked. Downloaded PDF instead.");
		}
	};

	const handleDownloadAdmissionForm = () => {
		if (!admissionPdf) return;
		downloadAdmissionApplicationPdf(admissionPdf, admissionNumber);
	};

	const handleDownloadBoth = async () => {
		setIsExporting("parentBoth");
		try {
			if (!frontPrintRef.current || !backPrintRef.current) throw new Error("Elements not found");

			const frontBlob = await renderCardToPngBlob(frontPrintRef.current.querySelector<HTMLElement>(".id-card-front") || frontPrintRef.current);
			downloadPngBlob(frontBlob, `${displayName}_Parent_ID_Front.png`);

			await new Promise(resolve => setTimeout(resolve, 500));

			const backBlob = await renderCardToPngBlob(backPrintRef.current.querySelector<HTMLElement>(".id-card-back") || backPrintRef.current);
			downloadPngBlob(backBlob, `${displayName}_Parent_ID_Back.png`);

			toast.success(`Downloaded Parent ID Card Front and Back`);
		} catch (e) {
            console.error(e);
			toast.error("Failed to generate ID card image.");
		} finally {
			setIsExporting(false);
		}
	};

	return (
		<div className="animate-fade-in space-y-6">
			<div className="flex items-center justify-between">
				<div>
					<h2 className="text-xl font-bold text-slate-800">Registration Complete!</h2>
					<p className="text-sm text-muted-foreground mt-1">Print the admission form and ID cards below.</p>
				</div>
				<Badge variant="outline" className="border-emerald-300 text-emerald-700 bg-emerald-50 text-sm px-3 py-1">
					Reg: {data.registrationNumber || data.admissionNumber}
				</Badge>
			</div>

			{/* Admission Form */}
			<Card>
				<CardHeader className="pb-3">
					<CardTitle className="text-base flex items-center gap-2">
						<Printer className="h-4 w-4 text-violet-600" /> Admission Form
					</CardTitle>
				</CardHeader>
				<CardContent>
					{admissionPdf ? (
						<div className="flex gap-3">
							<Button variant="outline" onClick={handlePrintAdmissionForm} className="border-violet-300 text-violet-800 hover:bg-violet-50">
								<Printer className="h-4 w-4 mr-2" /> Print Form
							</Button>
							<Button onClick={handleDownloadAdmissionForm} className="bg-violet-600 hover:bg-violet-700 text-white">
								<Download className="h-4 w-4 mr-2" /> Download PDF
							</Button>
						</div>
					) : (
						<p className="text-sm text-muted-foreground">Admission form PDF is not available.</p>
					)}
				</CardContent>
			</Card>

			{/* Parent ID Card */}
			<Card>
				<CardHeader className="pb-3">
					<CardTitle className="text-base flex items-center gap-2">
						<Users className="h-4 w-4 text-blue-600" /> Parent ID Card
					</CardTitle>
				</CardHeader>
				<CardContent className="space-y-4">
					{/* Father / Mother toggle */}
					<div className="flex items-center gap-3 flex-wrap">
						<span className="text-sm text-muted-foreground">Print for:</span>
						<div className="flex rounded-lg border border-slate-200 overflow-hidden">
							<button
								onClick={() => setParentMode("father")}
								disabled={!hasFatherPhoto}
								className={cn(
									"px-4 py-1.5 text-sm font-medium transition-colors flex items-center gap-1.5",
									parentMode === "father" ? "bg-blue-600 text-white" : "bg-white text-slate-600 hover:bg-slate-50",
									!hasFatherPhoto && "opacity-50 cursor-not-allowed"
								)}
							>
								<User className="h-3.5 w-3.5" /> Father
							</button>
							<button
								onClick={() => setParentMode("mother")}
								disabled={!hasMotherPhoto}
								className={cn(
									"px-4 py-1.5 text-sm font-medium transition-colors flex items-center gap-1.5 border-l border-slate-200",
									parentMode === "mother" ? "bg-pink-500 text-white" : "bg-white text-slate-600 hover:bg-slate-50",
									!hasMotherPhoto && "opacity-50 cursor-not-allowed"
								)}
							>
								<User className="h-3.5 w-3.5" /> Mother
							</button>
						</div>
						{data.parentIdNumber && (
							<Badge variant="secondary" className="text-xs font-mono">
								ID: {data.parentIdNumber}
							</Badge>
						)}
					</div>

					{/* Card preview — this div's innerHTML is copied into the print window */}
					<div ref={printRef} className="flex flex-wrap gap-8 items-start overflow-x-auto pb-2">
						<div ref={frontPrintRef} className="flex flex-col items-center gap-2">
							<span className="id-print-label text-xs font-semibold text-slate-500 uppercase tracking-wide">Front Side</span>
							<ParentIdCardFront
								parentId={data.parentIdNumber || "SVVP---"}
								name={displayName}
								gender={displayGender}
								phone={displayPhone}
								email={displayEmail}
								address={address}
								photoUrl={displayPhoto}
								issuedDate={issuedDate}
								expiryDate={expiryDate}
							/>
						</div>
						<div ref={backPrintRef} className="flex flex-col items-center gap-2">
							<span className="id-print-label text-xs font-semibold text-slate-500 uppercase tracking-wide">Back Side</span>
							<ParentIdCardBack children={children} />
						</div>
					</div>

					<p className="text-xs text-slate-500">{childCountText}</p>

					<div className="flex gap-3 mt-2 flex-wrap">
						<Button onClick={handleDownloadBoth} disabled={!!isExporting} className="bg-blue-600 hover:bg-blue-700 text-white gap-2">
							{isExporting === "parentBoth" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
							Download Both Sides
						</Button>
					</div>
				</CardContent>
			</Card>

			{/* New Registration */}
			<div className="flex justify-end pt-4 pb-8">
				<Button variant="outline" onClick={onNewRegistration} className="gap-2">
					<RotateCcw className="h-4 w-4" /> New Registration
				</Button>
			</div>
		</div>
	);
};

