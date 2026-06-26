import React from "react";
import { QRCodeSVG } from "qrcode.react";

const FRONT_TEMPLATE = "/id-card/front.png";
const BACK_TEMPLATE = "/id-card/back.png";
const reduce_y=50;
const PARENT_NAME_BOX = { x: 215.1, y: 130.2, width: 107.1, scaleY: 1.4, scaleX: 1.4 };
const FRONT_PARENT_PHOTO_BOX = { x: 204, y: 668, width: 925, height: 1096 };
const FRONT_CARD_NUMBER_BOX = { x: 372.63, y: 477.76, width: 596.89, height: 110.48 };
const FRONT_GENDER_BOX = { x: 1242.02, y: 1040.86-reduce_y, width: 69.09, height: 124.35 };
const FRONT_PHONE_BOX = { x: 1554.03, y: 1071.32-reduce_y, width: 650.3, height: 92.89 };
const FRONT_ADDRESS_BOX = { x: 1237.43, y: 1314.76-reduce_y, width: 966.9, height: 193.85 };
const FRONT_EMAIL_BOX = { x: 1239.43, y: 1649.76-reduce_y, width: 774.67, height: 63.38 };
const FRONT_ISSUED_BOX = { x: 1199.03, y: 2037.45-reduce_y, width: 455.05, height: 81.9 };
const FRONT_EXPIRY_BOX = { x: 1848.03, y: 2038.45-reduce_y, width: 455.05, height: 81.9 };

const PHOTO_CORNER_RADIUS = "1px";
const QR_CORNER_RADIUS = "3px";
const ROUNDED_ID_FONT_FAMILY = '"Arial Rounded MT Bold", "Arial Rounded MT", Arial, sans-serif';
const PHOTOSHOP_TRACKING_200 = "0.2em";

const CARD_TEXT_EFFECT: React.CSSProperties = {
	mixBlendMode: "multiply",
	textShadow: "0 0 0.5px rgba(0,0,0,0.97)",
};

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

export function fitTextToWidth(text: string, maxWidthPx: number, baseFontSizePt: number, fontFamily: string, letterSpacingEm = 0) {
	if (!text) return baseFontSizePt;

	let nextFontSize = baseFontSizePt;
	while (nextFontSize > 6) {
		const width = measureTextWidth(text, nextFontSize, fontFamily, letterSpacingEm);
		if (width <= maxWidthPx) return nextFontSize;
		nextFontSize -= 0.25;
	}

	return 6;
}

export function countWrappedLines(text: string, maxWidthPx: number, fontSizePt: number, fontFamily: string, letterSpacingEm = 0) {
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

export function fitTextToLineCount(text: string, maxWidthPx: number, maxLines: number, baseFontSizePt: number, fontFamily: string, letterSpacingEm = 0) {
	if (!text) return baseFontSizePt;

	let nextFontSize = baseFontSizePt;
	while (nextFontSize > 3) {
		const lineCount = countWrappedLines(text, maxWidthPx, nextFontSize, fontFamily, letterSpacingEm);
		if (lineCount <= maxLines) return nextFontSize;
		nextFontSize -= 0.25;
	}

	return 3;
}

function capitalizeWords(text: string) {
	return text.toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
}

export function ParentIdCardFront({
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
			<img
				src={FRONT_TEMPLATE}
				alt=""
				crossOrigin="anonymous"
				style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill", display: "block", userSelect: "none" }}
				draggable={false}
			/>

			<div style={{ ...TEXT, top: scaleToCardY(FRONT_CARD_NUMBER_BOX.y), left: scaleToCardX(FRONT_PARENT_PHOTO_BOX.x), width: scaleToCardX(FRONT_PARENT_PHOTO_BOX.width), height: scaleToCardY(FRONT_CARD_NUMBER_BOX.height), display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: "14.40pt", fontWeight: 700, fontFamily: ROUNDED_ID_FONT_FAMILY, letterSpacing: PHOTOSHOP_TRACKING_200 }}>
				{parentId}
			</div>

			<div style={{ position: "absolute", top: scaleToCardY(FRONT_PARENT_PHOTO_BOX.y), left: scaleToCardX(FRONT_PARENT_PHOTO_BOX.x), width: scaleToCardX(FRONT_PARENT_PHOTO_BOX.width), height: scaleToCardY(FRONT_PARENT_PHOTO_BOX.height), overflow: "hidden", borderRadius: PHOTO_CORNER_RADIUS, border: "3px solid rgba(0,0,0,0.51)", backgroundColor: "white" }}>
				{photoUrl && (
					<img src={photoUrl} alt="Parent" crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
				)}
			</div>
			<div style={{ ...TEXT, top: `${PARENT_NAME_BOX.y}px`, left: `${PARENT_NAME_BOX.x}px`, width: `${PARENT_NAME_BOX.width}px`, opacity: 0.97, fontSize: `${fitTextToWidth(displayName, PARENT_NAME_BOX.width, 10.40, "'Univers Next Typewriter Pro', monospace")}pt`, fontWeight: 700, whiteSpace: "nowrap", transform: `scale(${PARENT_NAME_BOX.scaleX}, ${PARENT_NAME_BOX.scaleY})`, transformOrigin: "top left" }}>
				{displayName}
			</div>

			<div style={{ ...TEXT, top: scaleToCardY(FRONT_GENDER_BOX.y), left: scaleToCardX(FRONT_GENDER_BOX.x), width: scaleToCardX(FRONT_GENDER_BOX.width), minHeight: scaleToCardY(FRONT_GENDER_BOX.height), display: "flex", alignItems: "center", fontSize: "14.90pt", fontWeight: 700 }}>
				{gender || "\u2014"}
			</div>

			<div style={{ ...TEXT, top: scaleToCardY(FRONT_PHONE_BOX.y), left: scaleToCardX(FRONT_PHONE_BOX.x), width: scaleToCardX(FRONT_PHONE_BOX.width), minHeight: scaleToCardY(FRONT_PHONE_BOX.height), display: "flex", alignItems: "center", fontSize: "10.64pt", fontWeight: 700 }}>
				{phone ? phone.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3") : "\u2014"}
			</div>

			<div style={{ ...TEXT, top: scaleToCardY(FRONT_ADDRESS_BOX.y), left: scaleToCardX(FRONT_ADDRESS_BOX.x), width: scaleToCardX(FRONT_ADDRESS_BOX.width), minHeight: scaleToCardY(FRONT_ADDRESS_BOX.height), fontSize: `${addressFontSize}pt`, lineHeight: addressLineHeight, whiteSpace: "pre-wrap", wordBreak: "break-word", overflow: "visible" }}>
				{displayAddress}
			</div>

			<div style={{ ...TEXT, top: scaleToCardY(FRONT_EMAIL_BOX.y), left: scaleToCardX(FRONT_EMAIL_BOX.x), width: scaleToCardX(FRONT_EMAIL_BOX.width), minHeight: scaleToCardY(FRONT_EMAIL_BOX.height), fontSize: "7.0pt" }}>
				{email || "\u2014"}
			</div>

			<div style={{ position: "absolute", top: "47.89%", left: "66.44%", width: "24.69%", height: "36.24%", overflow: "hidden", borderRadius: QR_CORNER_RADIUS, border: "5px solid #ffffff", display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "center", backgroundColor: "#fff" }}>
				{qrData ? (
					<QRCodeSVG value={qrData} width="100%" height="100%" display="block" />
				) : null}
			</div>

			<div style={{ ...TEXT, top: scaleToCardY(FRONT_ISSUED_BOX.y), left: scaleToCardX(FRONT_ISSUED_BOX.x), width: scaleToCardX(FRONT_ISSUED_BOX.width), minHeight: scaleToCardY(FRONT_ISSUED_BOX.height), display: "flex", alignItems: "center", fontSize: "9.2pt", fontWeight: 700 }}>
				{issuedDate}
			</div>

			<div style={{ ...TEXT, top: scaleToCardY(FRONT_EXPIRY_BOX.y), left: scaleToCardX(FRONT_EXPIRY_BOX.x), width: scaleToCardX(FRONT_EXPIRY_BOX.width), minHeight: scaleToCardY(FRONT_EXPIRY_BOX.height), display: "flex", alignItems: "center", fontSize: "9.2pt", fontWeight: 700 }}>
				{expiryDate}
			</div>
		</div>
	);
}

export interface ChildInfo {
	regNo: string;
	name: string;
	photo: string | null;
	grade: string;
	completionYear: string;
}

const BACK_SLOT_PHOTO_BOXES = [
	{ x: 129, y: 566, width: 677, height: 802 },
	{ x: 955, y: 566, width: 677, height: 802 },
	{ x: 1781, y: 566, width: 677, height: 802 },
	{ x: 2607, y: 566, width: 677, height: 802 },
] as const;

const BACK_SLOT_REG_BOXES = [
	{ x: 184.63, y: 1400.76, width: 571.4, height: 110.48 },
	{ x: 1024.63, y: 1400.76, width: 571.4, height: 110.48 },
	{ x: 1864.63, y: 1400.76, width: 571.4, height: 110.48 },
	{ x: 2704.63, y: 1400.76, width: 571.4, height: 110.48 },
] as const;

const BACK_SLOT_NAME_BOXES = [
	{ x: 222.02, y: 1536.86, height: 81.09 },
	{ x: 1062.02, y: 1536.86, height: 81.09 },
	{ x: 1902.02, y: 1536.86, height: 81.09 },
	{ x: 2742.02, y: 1536.86, height: 81.09 },
] as const;

export function ParentIdCardBack({ children }: { children: ChildInfo[] }) {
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
					<div
						style={{
							position: "absolute",
							top: scaleToCardY(photoBox.y),
							left: scaleToCardX(photoBox.x),
							width: scaleToCardX(photoBox.width),
							height: scaleToCardY(photoBox.height),
							overflow: "hidden",
							borderRadius: PHOTO_CORNER_RADIUS,
							border: "3px solid rgba(0,0,0,0.51)",
						}}
					>
						{child.photo && (
							<img src={child.photo} alt={child.name} crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
						)}
					</div>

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
