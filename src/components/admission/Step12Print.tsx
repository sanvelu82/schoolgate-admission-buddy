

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
import { cn } from "@/lib/utils";

interface Props {
	data: StudentFormData;
	admissionPdf: Blob | null;
	admissionNumber: string;
	onNewRegistration: () => void;
}

// ─── Template paths ──────────────────────────────────────────────────────────
// Place your template images in:
//   public/id-card/front.png  — front of the parent ID card
//   public/id-card/back.png   — back side (child/children details)
const FRONT_TEMPLATE = "/id-card/front.png";
const BACK_TEMPLATE  = "/id-card/back.png";

const PARENT_NAME_BOX = {
	x: 215.1,
	y: 140.2,
	width: 107.1,
	scaleY: 1.4,
	scaleX: 1.4,
};

const FRONT_PARENT_PHOTO_BOX = {
	x: 204,
	y: 668,
	width: 925,
	height: 1096,
};

const FRONT_CARD_NUMBER_BOX = {
	x: 372.63,
	y: 477.76,
	width: 596.89,
	height: 110.48,
};

const FRONT_GENDER_BOX = {
	x: 1242.02,
	y: 1058.86,
	width: 69.09,
	height: 124.35,
};

const FRONT_PHONE_BOX = {
	x: 1554.03,
	y: 1071.32,
	width: 650.3,
	height: 92.89,
};

const FRONT_ADDRESS_BOX = {
	x: 1237.43,
	y: 1314.76,
	width: 966.9,
	height: 193.85,
};

const FRONT_EMAIL_BOX = {
	x: 1239.43,
	y: 1649.76,
	width: 774.67,
	height: 63.38,
};

const FRONT_ISSUED_BOX = {
	x: 1199.03,
	y: 2037.45,
	width: 455.05,
	height: 81.9,
};

const FRONT_EXPIRY_BOX = {
	x: 1848.03,
	y: 2038.45,
	width: 455.05,
	height: 81.9,
};

const PHOTO_CORNER_RADIUS = "1px";
const QR_CORNER_RADIUS = "1px";
const TRANSPARENT_PIXEL = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==";

const ROUNDED_ID_FONT_FAMILY = '"Arial Rounded MT Bold", "Arial Rounded MT", Arial, sans-serif';
const PHOTOSHOP_TRACKING_200 = "0.2em";

const CARD_TEXT_EFFECT: React.CSSProperties = {
	mixBlendMode: "multiply",
	// filter: "drop-shadow(0px 0px 0.5px rgba(0,0,0,0.97))",
	textShadow: "0 0 0.5px rgba(0,0,0,0.97)",
};

function formatAddress(data: StudentFormData) {
	return [data.doorNumber, data.street, data.areaLocality, data.cityVillage, data.district, data.state, data.pincode]
		.filter(Boolean)
		.join(", ");
}

function capitalizeWords(text: string) {
	return text
		.toLowerCase()
		.replace(/\b\w/g, (char) => char.toUpperCase());
}

// ─── Parent ID Card — Front ───────────────────────────────────────────────────
// Template PNG is the background layer. Dynamic fields sit on top using
// percentage-based absolute positioning so they scale with the container.

function ParentIdCardFront({
	parentId,
	name,
	gender,
	phone,
	email,
	address,
	photoUrl,
	issuedDate,
	expiryDate,
}: {
	parentId: string;
	name: string;
	gender: string;
	phone: string;
	email: string;
	address: string;
	photoUrl: string | null;
	issuedDate: string;
	expiryDate: string;
}) {
	const qrData = parentId;
	const displayName = name ? capitalizeWords(name) : "\u2014";
	const displayAddress = address || "\u2014";
	const addressLineHeight = 1.1;
	const addressFontSize = fitTextToLineCount(
		displayAddress,
		Math.max(0, toCardX(FRONT_ADDRESS_BOX.width) * 0.82),
		3,
		7.0,
		"'Univers Next Typewriter Pro', monospace"
	);

	const TEXT: React.CSSProperties = {
		position: "absolute",
		color: "#111",
		fontFamily: "'Univers Next Typewriter Pro', monospace",
		lineHeight: 1.3,
		...CARD_TEXT_EFFECT,
	};

	return (
		<div
			className="id-card-front"
			style={{
				position: "relative",
				width: "600px",
				height: "378px",
				borderRadius: "10px",
				overflow: "hidden",
				boxShadow: "0 4px 16px rgba(0,0,0,0.22)",
				flexShrink: 0,
			}}
		>
			{/* Template background image */}
			<img
				src={FRONT_TEMPLATE}
				alt=""
				crossOrigin="anonymous"
				style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill", display: "block", userSelect: "none" }}
				draggable={false}
			/>

			{/* Parent ID number — top left, above the photo */}
			<div style={{ ...TEXT, top: scaleToCardY(FRONT_CARD_NUMBER_BOX.y), left: scaleToCardX(FRONT_PARENT_PHOTO_BOX.x), width: scaleToCardX(FRONT_PARENT_PHOTO_BOX.width), height: scaleToCardY(FRONT_CARD_NUMBER_BOX.height), display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: "14.40pt", fontWeight: 700, fontFamily: ROUNDED_ID_FONT_FAMILY, letterSpacing: PHOTOSHOP_TRACKING_200 }}>
				{parentId}
			</div>

			{/* Parent photo */}
			<div style={{ position: "absolute", top: scaleToCardY(FRONT_PARENT_PHOTO_BOX.y), left: scaleToCardX(FRONT_PARENT_PHOTO_BOX.x), width: scaleToCardX(FRONT_PARENT_PHOTO_BOX.width), height: scaleToCardY(FRONT_PARENT_PHOTO_BOX.height), overflow: "hidden", borderRadius: PHOTO_CORNER_RADIUS, boxShadow: "0 0 0 3px rgba(0,0,0,0.51)", backgroundColor: "white" }}>
				{photoUrl && (
					<img src={photoUrl} alt="Parent" crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
				)}
			</div>
			{/* Given Name */}
			<div style={{ ...TEXT, top: `${PARENT_NAME_BOX.y}px`, left: `${PARENT_NAME_BOX.x}px`, width: `${PARENT_NAME_BOX.width}px`, opacity: 0.97, fontSize: `${fitTextToWidth(displayName, PARENT_NAME_BOX.width, 10.40, "'Univers Next Typewriter Pro', monospace")}pt`, fontWeight: 700, whiteSpace: "nowrap", transform: `scale(${PARENT_NAME_BOX.scaleX}, ${PARENT_NAME_BOX.scaleY})`, transformOrigin: "top left" }}>
				{displayName}
			</div>

			{/* Gender */}
			<div style={{ ...TEXT, top: scaleToCardY(FRONT_GENDER_BOX.y), left: scaleToCardX(FRONT_GENDER_BOX.x), width: scaleToCardX(FRONT_GENDER_BOX.width), minHeight: scaleToCardY(FRONT_GENDER_BOX.height), display: "flex", alignItems: "center", fontSize: "14.90pt", fontWeight: 700 }}>
				{gender || "\u2014"}
			</div>

			{/* Phone */}
			<div style={{ ...TEXT, top: scaleToCardY(FRONT_PHONE_BOX.y), left: scaleToCardX(FRONT_PHONE_BOX.x), width: scaleToCardX(FRONT_PHONE_BOX.width), minHeight: scaleToCardY(FRONT_PHONE_BOX.height), display: "flex", alignItems: "center", fontSize: "10.64pt", fontWeight: 700 }}>
				{phone ? phone.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3") : "\u2014"}
			</div>

			{/* Address (multi-line) */}
			<div style={{ ...TEXT, top: scaleToCardY(FRONT_ADDRESS_BOX.y), left: scaleToCardX(FRONT_ADDRESS_BOX.x), width: scaleToCardX(FRONT_ADDRESS_BOX.width), minHeight: scaleToCardY(FRONT_ADDRESS_BOX.height), fontSize: `${addressFontSize}pt`, lineHeight: addressLineHeight, whiteSpace: "pre-wrap", wordBreak: "break-word", overflow: "visible" }}>
				{displayAddress}
			</div>

			{/* Email */}
			<div style={{ ...TEXT, top: scaleToCardY(FRONT_EMAIL_BOX.y), left: scaleToCardX(FRONT_EMAIL_BOX.x), width: scaleToCardX(FRONT_EMAIL_BOX.width), minHeight: scaleToCardY(FRONT_EMAIL_BOX.height), fontSize: "7.0pt" }}>
				{email || "\u2014"}
			</div>

			{/* QR Code */}
			<div style={{ position: "absolute", top: "47.89%", left: "66.44%", width: "24.69%", height: "36.24%", overflow: "hidden", borderRadius: QR_CORNER_RADIUS, boxShadow: "0 0 0 5px #ffffff" }}>
				<QRCodeSVG value={qrData} width="100%" height="100%" level="M" includeMargin={false} style={{ width: "100%", height: "100%", display: "block", transform: "scale(1.03)", transformOrigin: "center" }} />
			</div>

			{/* Date of issued */}
			<div style={{ ...TEXT, top: scaleToCardY(FRONT_ISSUED_BOX.y), left: scaleToCardX(FRONT_ISSUED_BOX.x), width: scaleToCardX(FRONT_ISSUED_BOX.width), minHeight: scaleToCardY(FRONT_ISSUED_BOX.height), display: "flex", alignItems: "center", fontSize: "9.2pt", fontWeight: 700 }}>
				{issuedDate}
			</div>

			{/* Date of expiry */}
			<div style={{ ...TEXT, top: scaleToCardY(FRONT_EXPIRY_BOX.y), left: scaleToCardX(FRONT_EXPIRY_BOX.x), width: scaleToCardX(FRONT_EXPIRY_BOX.width), minHeight: scaleToCardY(FRONT_EXPIRY_BOX.height), display: "flex", alignItems: "center", fontSize: "9.2pt", fontWeight: 700 }}>
				{expiryDate}
			</div>
		</div>
	);
}

// ─── Parent ID Card — Back ────────────────────────────────────────────────────

interface ChildInfo {
	regNo: string;
	name: string;
	photo: string | null;
	grade: string;
	completionYear: string;
}

const TEMPLATE_WIDTH = 3451;
const TEMPLATE_HEIGHT = 2177;
const CARD_WIDTH = 600;
const CARD_HEIGHT = 378;

const toCardX = (value: number) => (value / TEMPLATE_WIDTH) * CARD_WIDTH;
const toCardY = (value: number) => (value / TEMPLATE_HEIGHT) * CARD_HEIGHT;
const scaleToCardX = (value: number) => `${toCardX(value)}px`;
const scaleToCardY = (value: number) => `${toCardY(value)}px`;

const pointsToPixels = (points: number) => (points * 96) / 72;

function measureTextWidth(text: string, fontSizePt: number, fontFamily: string, letterSpacingEm = 0) {
	const fontSizePx = pointsToPixels(fontSizePt);
	const spacingPx = letterSpacingEm * fontSizePx;

	if (typeof document === "undefined") {
		return text.length * fontSizePx * 0.62 + Math.max(0, text.length - 1) * spacingPx;
	}

	const canvas = document.createElement("canvas");
	const context = canvas.getContext("2d");
	if (!context) {
		return text.length * fontSizePx * 0.62 + Math.max(0, text.length - 1) * spacingPx;
	}

	context.font = `700 ${fontSizePx}px ${fontFamily}`;
	return context.measureText(text).width + Math.max(0, text.length - 1) * spacingPx;
}

function fitTextToWidth(text: string, maxWidthPx: number, baseFontSizePt: number, fontFamily: string, letterSpacingEm = 0) {
	if (!text) return baseFontSizePt;

	let nextFontSize = baseFontSizePt;
	while (nextFontSize > 6) {
		const width = measureTextWidth(text, nextFontSize, fontFamily, letterSpacingEm);
		if (width <= maxWidthPx) return nextFontSize;
		nextFontSize -= 0.25;
	}

	return 6;
}

function countWrappedLines(text: string, maxWidthPx: number, fontSizePt: number, fontFamily: string, letterSpacingEm = 0) {
	if (!text) return 1;

	let lines = 1;
	let currentLine = "";

	for (const char of text) {
		if (char === "\n") {
			lines += 1;
			currentLine = "";
			continue;
		}

		const nextLine = currentLine + char;
		const nextWidth = measureTextWidth(nextLine, fontSizePt, fontFamily, letterSpacingEm);

		if (nextWidth > maxWidthPx && currentLine.length > 0) {
			lines += 1;
			currentLine = char;
		} else {
			currentLine = nextLine;
		}
	}

	return lines;
}

function fitTextToLineCount(text: string, maxWidthPx: number, maxLines: number, baseFontSizePt: number, fontFamily: string, letterSpacingEm = 0) {
	if (!text) return baseFontSizePt;

	let nextFontSize = baseFontSizePt;
	while (nextFontSize > 3) {
		const lineCount = countWrappedLines(text, maxWidthPx, nextFontSize, fontFamily, letterSpacingEm);
		if (lineCount <= maxLines) return nextFontSize;
		nextFontSize -= 0.25;
	}

	return 3;
}

const BACK_SLOT_PHOTO_BOXES = [
	{ x: 129, y: 566, width: 677, height: 802 },
	{ x: 955, y: 566, width: 677, height: 802 },
	{ x: 1781, y: 566, width: 677, height: 802 },
	{ x: 2607, y: 566, width: 677, height: 802 },
] as const;

const BACK_SLOT_REG_BOXES = [
	{ x: 184.63, y: 1460.76, width: 571.4, height: 110.48 },
	{ x: 1024.63, y: 1460.76, width: 571.4, height: 110.48 },
	{ x: 1864.63, y: 1460.76, width: 571.4, height: 110.48 },
	{ x: 2704.63, y: 1460.76, width: 571.4, height: 110.48 },
] as const;

const BACK_SLOT_NAME_BOXES = [
	{ x: 222.02, y: 1596.86, height: 81.09 },
	{ x: 1062.02, y: 1596.86, height: 81.09 },
	{ x: 1902.02, y: 1596.86, height: 81.09 },
	{ x: 2742.02, y: 1596.86, height: 81.09 },
] as const;

function ParentIdCardBack({ children }: { children: ChildInfo[] }) {
	return (
		<div
			className="id-card-back"
			style={{
				position: "relative",
				width: "600px",
				height: "378px",
				borderRadius: "10px",
				overflow: "hidden",
				boxShadow: "0 4px 16px rgba(0,0,0,0.22)",
				flexShrink: 0,
			}}
		>
			{/* Template background image */}
			<img
				src={BACK_TEMPLATE}
				alt=""
				crossOrigin="anonymous"
				style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill", display: "block", userSelect: "none" }}
				draggable={false}
			/>

			{children.slice(0, 4).map((child, i) => {
				const photoBox = BACK_SLOT_PHOTO_BOXES[i];
				const regBox = BACK_SLOT_REG_BOXES[i];
				const nameBox = BACK_SLOT_NAME_BOXES[i];
				if (!photoBox) return null;
				const studentNameFontSize = fitTextToWidth(child.name, toCardX(photoBox.width), 10.9, "'Univers Next Typewriter Pro', monospace");

				return (
				<div key={i}>
					{/* Photo */}
					<div
						style={{
							position: "absolute",
							top: scaleToCardY(photoBox.y),
							left: scaleToCardX(photoBox.x),
							width: scaleToCardX(photoBox.width),
							height: scaleToCardY(photoBox.height),
							overflow: "hidden",
							borderRadius: PHOTO_CORNER_RADIUS,
							boxShadow: "0 0 0 3px rgba(0,0,0,0.51)",
						}}
					>
						{child.photo && (
							<img src={child.photo} alt={child.name} crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
						)}
					</div>

					{/* Registration number */}
					{child.regNo && (
						<div
							style={{
								...CARD_TEXT_EFFECT,
								position: "absolute",
								top: scaleToCardY(regBox.y),
								left: scaleToCardX(photoBox.x + (photoBox.width - regBox.width) / 2),
								width: scaleToCardX(regBox.width),
								height: scaleToCardY(regBox.height),
								display: "flex",
								alignItems: "center",
								justifyContent: "center",
								textAlign: "center",
								fontSize: "14.40pt",
								fontWeight: 700,
								fontFamily: ROUNDED_ID_FONT_FAMILY,
								letterSpacing: PHOTOSHOP_TRACKING_200,
							}}
						>
							{child.regNo}
						</div>
					)}

					{/* Student name */}
					{child.name && (
						<div
							style={{
								...CARD_TEXT_EFFECT,
								position: "absolute",
								top: scaleToCardY(nameBox.y),
								left: scaleToCardX(photoBox.x),
								width: scaleToCardX(photoBox.width),
								minHeight: scaleToCardY(nameBox.height),
								display: "flex",
								alignItems: "flex-start",
								justifyContent: "center",
								textAlign: "center",
								fontSize: `${studentNameFontSize}pt`,
								fontWeight: 700,
								lineHeight: 1.1,
								whiteSpace: "nowrap",
								overflow: "visible",
							}}
						>
							{child.name}
						</div>
					)}
				</div>
				);
			})}
		</div>
	);
}

function getGradeRank(grade: string) {
	const normalized = grade.trim().toUpperCase();
	const rank = CLASS_OPTIONS.findIndex((item) => item.toUpperCase() === normalized);
	return rank === -1 ? Number.MAX_SAFE_INTEGER : rank;
}

function toChildInfo(student: ParentChildStudent): ChildInfo {
	return {
		regNo: student.registrationNumber || student.admissionNumber,
		name: (student.studentFullName || "").toUpperCase(),
		photo: student.studentPhoto,
		grade: student.classApplyingFor,
		completionYear: student.completionYear,
	};
}

function parseCompletionYear(value: string) {
	const trimmed = (value || "").trim();
	if (!trimmed) return 0;

	const numberValue = Number(trimmed);
	if (!Number.isFinite(numberValue)) return 0;

	if (trimmed.length <= 2) return 2000 + numberValue;
	return numberValue;
}

const CARD_EXPORT_SCALE = 5;
let fontEmbedCssCache: string | null = null;

function blobToDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result || ""));
		reader.onerror = () => reject(new Error("Unable to read image blob"));
		reader.readAsDataURL(blob);
	});
}

async function inlineImagesInNode(node: HTMLElement) {
	const images = Array.from(node.querySelectorAll("img"));

	await Promise.all(images.map(async (img) => {
		const src = img.getAttribute("src");
		if (!src || src.startsWith("data:")) return;

		try {
			const response = await fetch(src, { mode: "cors" });
			if (!response.ok) {
				img.setAttribute("src", TRANSPARENT_PIXEL);
				return;
			}
			const blob = await response.blob();
			const dataUrl = await blobToDataUrl(blob);
			img.setAttribute("src", dataUrl);
		} catch {
			// If an image cannot be fetched/inlined, use a transparent pixel to keep export working.
			img.setAttribute("src", TRANSPARENT_PIXEL);
		}
	}));
}

async function getFontEmbedCss(element: HTMLElement) {
	if (fontEmbedCssCache) return fontEmbedCssCache;
	fontEmbedCssCache = await getFontEmbedCSS(element);
	return fontEmbedCssCache;
}

async function dataUrlToBlob(dataUrl: string) {
	const response = await fetch(dataUrl);
	if (!response.ok) throw new Error("Unable to convert data URL to blob");
	return response.blob();
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error("Unable to create PNG blob from canvas"));
		}, "image/png");
	});
}

async function createExportClone(element: HTMLElement) {
	const clone = element.cloneNode(true) as HTMLElement;
	clone.style.position = "fixed";
	clone.style.left = "-10000px";
	clone.style.top = "0";
	clone.style.margin = "0";
	clone.style.pointerEvents = "none";
	clone.style.zIndex = "-1";
	document.body.appendChild(clone);

	await inlineImagesInNode(clone);

	return clone;
}

async function renderCardToPngBlob(element: HTMLElement) {
	if (document.fonts?.ready) {
		await document.fonts.ready;
	}

	const exportNode = await createExportClone(element);
	const fontEmbedCSS = await getFontEmbedCss(element);

	try {
		try {
			const blob = await toBlob(exportNode, {
				cacheBust: true,
				pixelRatio: CARD_EXPORT_SCALE,
				backgroundColor: "#ffffff",
				skipFonts: false,
				fontEmbedCSS,
				imagePlaceholder: TRANSPARENT_PIXEL,
			});

			if (blob) return blob;
		} catch {
			// Try CSS-faithful PNG fallback below.
		}

		try {
			const dataUrl = await toPng(exportNode, {
				cacheBust: true,
				pixelRatio: CARD_EXPORT_SCALE,
				backgroundColor: "#ffffff",
				skipFonts: false,
				fontEmbedCSS,
				imagePlaceholder: TRANSPARENT_PIXEL,
			});
			return await dataUrlToBlob(dataUrl);
		} catch {
			// Last fallback to canvas renderer below.
		}

		const canvas = await html2canvas(exportNode, {
			backgroundColor: "#ffffff",
			scale: CARD_EXPORT_SCALE,
			foreignObjectRendering: true,
			useCORS: true,
			logging: false,
		});

		return await canvasToBlob(canvas);
	} finally {
		exportNode.remove();
	}
}

async function renderCardToPngDataUrlFallback(element: HTMLElement) {
	if (document.fonts?.ready) {
		await document.fonts.ready;
	}

	const exportNode = await createExportClone(element);
	const fontEmbedCSS = await getFontEmbedCss(element);

	try {
		return toPng(exportNode, {
			cacheBust: true,
			pixelRatio: 3,
			backgroundColor: "#ffffff",
			skipFonts: false,
			fontEmbedCSS,
			imagePlaceholder: TRANSPARENT_PIXEL,
		});
	} finally {
		exportNode.remove();
	}
}

function printPngBlob(imageBlob: Blob, title: string, printWin: Window) {
	const imageUrl = URL.createObjectURL(imageBlob);

	printWin.document.write(`<!DOCTYPE html>
<html>
<head>
	<meta charset="utf-8"/>
	<title>${title}</title>
	<style>
		@page { size: 86mm 54mm; margin: 0; }
		body { margin: 0; background: #fff; display: flex; align-items: center; justify-content: center; width: 86mm; height: 54mm; overflow: hidden; }
		img { width: 86mm; height: 54mm; image-rendering: auto; display: block; }
	</style>
</head>
<body><img src="${imageUrl}" alt="${title}" /></body>
</html>`);
	printWin.document.close();
	printWin.focus();
	setTimeout(() => {
		printWin.print();
		printWin.close();
		URL.revokeObjectURL(imageUrl);
	}, 500);
}

function downloadPngBlob(imageBlob: Blob, fileName: string) {
	const imageUrl = URL.createObjectURL(imageBlob);
	const link = document.createElement("a");
	link.href = imageUrl;
	link.download = fileName;
	link.rel = "noopener";
	link.style.display = "none";
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
	setTimeout(() => URL.revokeObjectURL(imageUrl), 30000);
}

function downloadPngDataUrl(imageDataUrl: string, fileName: string) {
	const link = document.createElement("a");
	link.href = imageDataUrl;
	link.download = fileName;
	link.rel = "noopener";
	link.style.display = "none";
	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);
}

function openPngPreviewWithDownload(previewWin: Window, imageUrl: string, fileName: string, title: string) {
	previewWin.document.write(`<!DOCTYPE html>
<html>
<head>
	<meta charset="utf-8" />
	<title>${title}</title>
	<style>
		body { margin: 0; padding: 16px; font-family: Arial, sans-serif; background: #f8fafc; color: #0f172a; }
		.wrap { max-width: 980px; margin: 0 auto; }
		.actions { display: flex; gap: 12px; margin-bottom: 12px; }
		a.btn { display: inline-flex; align-items: center; justify-content: center; height: 40px; padding: 0 14px; border-radius: 8px; text-decoration: none; border: 1px solid #2563eb; background: #2563eb; color: #fff; font-weight: 600; }
		.note { font-size: 12px; color: #475569; margin: 8px 0 14px; }
		img { width: 600px; height: 378px; border-radius: 10px; box-shadow: 0 6px 20px rgba(15,23,42,0.15); background: #fff; display: block; }
	</style>
</head>
<body>
	<div class="wrap">
		<div class="actions">
			<a class="btn" href="${imageUrl}" download="${fileName}">Download PNG</a>
		</div>
		<p class="note">If download is blocked by browser settings, right-click the image and choose Save image as...</p>
		<img src="${imageUrl}" alt="${title}" />
	</div>
</body>
</html>`);
	previewWin.document.close();
}

// ─── Main Step12Print Component ───────────────────────────────────────────────

export const Step12Print = ({ data, admissionPdf, admissionNumber, onNewRegistration }: Props) => {
	const [parentMode, setParentMode] = useState<"father" | "mother">(
		data.fatherPhoto ? "father" : "mother"
	);
	const printRef = useRef<HTMLDivElement>(null);
	const frontPrintRef = useRef<HTMLDivElement>(null);
	const backPrintRef = useRef<HTMLDivElement>(null);
	const [children, setChildren] = useState<ChildInfo[]>([]);
	const [isLoadingChildren, setIsLoadingChildren] = useState(false);

	const isFather      = parentMode === "father";
	const displayName   = isFather ? data.fatherName    : data.motherName;
	const displayPhone  = isFather ? data.fatherMobile  : data.motherMobile;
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
		try { printAdmissionApplicationPdf(admissionPdf); }
		catch { console.error("Unable to open print preview."); }
	};

	const handleDownloadAdmissionForm = () => {
		if (!admissionPdf) return;
		downloadAdmissionApplicationPdf(admissionPdf, admissionNumber);
	};

	const handlePrintIdCard = async (side: "front" | "back") => {
		const targetRef = side === "front" ? frontPrintRef.current : backPrintRef.current;
		if (!targetRef) return;
		const cardElement = targetRef.querySelector<HTMLElement>(side === "front" ? ".id-card-front" : ".id-card-back") || targetRef;
		const printWin = window.open("", "_blank", "width=1000,height=800");
		if (!printWin) return;

		try {
			const imageBlob = await renderCardToPngBlob(cardElement);
			printPngBlob(imageBlob, `Parent ID Card ${side === "front" ? "Front" : "Back"}`, printWin);
		} catch {
			printWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Parent ID Card ${side === "front" ? "Front" : "Back"}</title><style>@page { size: A4 landscape; margin: 8mm; } body { margin: 0; background: #fff; display: flex; align-items: center; justify-content: center; padding: 16px; }</style></head><body>${cardElement.outerHTML}</body></html>`);
			printWin.document.close();
			printWin.focus();
			setTimeout(() => { printWin.print(); printWin.close(); }, 500);
		}
	};

	const handleDownloadIdCardPng = async (side: "front" | "back") => {
		const targetRef = side === "front" ? frontPrintRef.current : backPrintRef.current;
		if (!targetRef) return;
		const cardElement = targetRef.querySelector<HTMLElement>(side === "front" ? ".id-card-front" : ".id-card-back") || targetRef;
		const fileName = `parent-id-${side}.png`;
		const title = `Parent ID Card ${side === "front" ? "Front" : "Back"}`;
		const previewWin = window.open("", "_blank", "width=1100,height=820");
		if (!previewWin) return;

		previewWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8" /><title>${title}</title><style>body{margin:0;padding:24px;font-family:Arial,sans-serif;background:#f8fafc;color:#0f172a}</style></head><body>Preparing PNG preview...</body></html>`);
		previewWin.document.close();

		try {
			const imageBlob = await renderCardToPngBlob(cardElement);
			const imageUrl = URL.createObjectURL(imageBlob);
			openPngPreviewWithDownload(previewWin, imageUrl, fileName, title);
			setTimeout(() => URL.revokeObjectURL(imageUrl), 600000);
		} catch {
			try {
				const imageDataUrl = await renderCardToPngDataUrlFallback(cardElement);
				openPngPreviewWithDownload(previewWin, imageDataUrl, fileName, title);
			} catch {
				previewWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8" /><title>${title}</title><style>body{margin:0;padding:24px;font-family:Arial,sans-serif;background:#fff;color:#991b1b}</style></head><body>Unable to generate PNG for this card. Please try Print Front/Back Side.</body></html>`);
				previewWin.document.close();
				console.error("Unable to download ID card PNG.");
			}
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
						<Button onClick={() => handlePrintIdCard("front")} className="bg-blue-600 hover:bg-blue-700 text-white">
							<Printer className="h-4 w-4 mr-2" /> Print Front Side
						</Button>
						<Button onClick={() => handlePrintIdCard("back")} variant="outline" className="border-blue-300 text-blue-800 hover:bg-blue-50">
							<Printer className="h-4 w-4 mr-2" /> Print Back Side
						</Button>
						<Button onClick={() => handleDownloadIdCardPng("front")} variant="outline" className="border-emerald-300 text-emerald-800 hover:bg-emerald-50">
							<Download className="h-4 w-4 mr-2" /> Download Front PNG
						</Button>
						<Button onClick={() => handleDownloadIdCardPng("back")} variant="outline" className="border-emerald-300 text-emerald-800 hover:bg-emerald-50">
							<Download className="h-4 w-4 mr-2" /> Download Back PNG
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

