import React from "react";
import Barcode from "react-barcode";
import { fitTextToWidth } from "./ParentIdCard";

const FRONT_TEMPLATE = "/id-card/Staff_id.png";

// Original Template Dimensions (identical to student template)
const TEMPLATE_WIDTH = 2177;
const TEMPLATE_HEIGHT = 3467;

// Viewing Dimensions (Scaled down for UI)
const CARD_WIDTH = 378;
const CARD_HEIGHT = 602;

const toCardX = (value: number) => (value / TEMPLATE_WIDTH) * CARD_WIDTH;
const toCardY = (value: number) => (value / TEMPLATE_HEIGHT) * CARD_HEIGHT;
const scaleToCardX = (value: number) => `${toCardX(value)}px`;
const scaleToCardY = (value: number) => `${toCardY(value)}px`;
const reduce_y=100;
// Bounding Boxes — exact same as StudentIdCard
const PHOTO_BOX = { x: 567, y: 881, width: 1043, height: 1043};
const NAME_BOX = { x: 108, y: 1968-reduce_y, width: 1961, height: 150 };
const DOB_BOX = { x: 108, y: 2150-reduce_y, width: 1961, height: 120 };
const FATHER_BOX = { x: 108, y: 2300-reduce_y, width: 1961, height: 120 };
const PHONE_BOX = { x: 108, y: 2380-reduce_y, width: 1961, height: 120 };
const ADDRESS_BOX = { x: 108, y: 2430-reduce_y, width: 1961, height: 150 };
const REG_NO_BOX = { x: 970, y: 2630-reduce_y, width: 1100, height: 200 };
const BARCODE_BOX = { x: 480, y: 3020, width: 1217, height: 180 };
const EXPIRY_BOX = { x: 1180, y: 3320-reduce_y, width: 800, height: 120 };

const ID_FONT_FAMILY = '"Arboria", sans-serif';

const CARD_TEXT_EFFECT: React.CSSProperties = {
	mixBlendMode: "multiply",
	textShadow: "0 0 0.5px rgba(0,0,0,0.97)",
};

/**
 * Calculate expiry date = 3 years from today.
 * Handles edge cases like Feb 29 → Feb 28 in non-leap years.
 */
export function getStaffExpiryDate(): string {
	const now = new Date();
	const expiryYear = now.getFullYear() + 3;
	const expiryMonth = now.getMonth(); // 0-indexed
	const expiryDay = now.getDate();

	// Clamp day to last valid day of the month in the expiry year
	const lastDayOfExpiryMonth = new Date(expiryYear, expiryMonth + 1, 0).getDate();
	const validDay = Math.min(expiryDay, lastDayOfExpiryMonth);

	const pad = (n: number) => String(n).padStart(2, "0");
	return `${pad(validDay)}/${pad(expiryMonth + 1)}/${expiryYear}`;
}

interface StaffIdCardProps {
	name: string;
	dob: string;
	fatherName: string;
	phone: string;
	address: string;
	staffId: string;
	photoUrl: string | null;
	expiryDate: string;
}

export function StaffIdCardFront({
	name,
	dob,
	fatherName,
	phone,
	address,
	staffId,
	photoUrl,
	expiryDate,
}: StaffIdCardProps) {
	const displayName = name ? name.toUpperCase() : "\u2014";
	const displayFather = fatherName ? fatherName.toUpperCase() : "\u2014";
	const displayAddress = address ? address.toUpperCase() : "\u2014";

	const nameFontSize = fitTextToWidth(displayName, toCardX(NAME_BOX.width), 22.79, ID_FONT_FAMILY);
	const dobFontSize = fitTextToWidth(dob, toCardX(DOB_BOX.width), 18.0, ID_FONT_FAMILY); // Increased max font size for role
	const fatherFontSize = fitTextToWidth(displayFather, toCardX(FATHER_BOX.width), 12.89, ID_FONT_FAMILY);
	const phoneFontSize = fitTextToWidth(phone, toCardX(PHONE_BOX.width), 12.89, ID_FONT_FAMILY);
	const addressFontSize = fitTextToWidth(displayAddress, toCardX(ADDRESS_BOX.width), 12.89, ID_FONT_FAMILY);
	const regNoFontSize = fitTextToWidth(staffId.split("").join(" "), toCardX(REG_NO_BOX.width), 16.27, ID_FONT_FAMILY, 0.2);
	const expiryFontSize = fitTextToWidth(expiryDate, toCardX(EXPIRY_BOX.width), 12.18, ID_FONT_FAMILY);

	const estimatedBarcodeWidth = ((staffId || "").length * 11 + 35) * 2.2;
	const barcodeBoxWidth = toCardX(BARCODE_BOX.width);
	const barcodeScale = estimatedBarcodeWidth > barcodeBoxWidth ? (barcodeBoxWidth / estimatedBarcodeWidth) * 0.95 : 1;

	const TEXT: React.CSSProperties = {
		position: "absolute",
		fontFamily: ID_FONT_FAMILY,
		fontWeight: 700,
		display: "flex",
		alignItems: "center",
		whiteSpace: "nowrap",
		...CARD_TEXT_EFFECT,
	};

	const CENTER_TEXT: React.CSSProperties = {
		...TEXT,
		justifyContent: "center",
		textAlign: "center",
	};

	return (
		<div
			className="id-card-front"
			style={{
				position: "relative",
				width: `${CARD_WIDTH}px`,
				height: `${CARD_HEIGHT}px`,
				borderRadius: "10px",
				overflow: "hidden",
				boxShadow: "0 4px 16px rgba(0,0,0,0.22)",
				flexShrink: 0,
				backgroundColor: "#ffffff"
			}}
		>
			<img
				src={FRONT_TEMPLATE}
				alt=""
				crossOrigin="anonymous"
				style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "fill", display: "block", userSelect: "none" }}
				draggable={false}
			/>

			{/* Photo - Circle */}
			<div style={{ position: "absolute", top: scaleToCardY(PHOTO_BOX.y), left: scaleToCardX(PHOTO_BOX.x), width: scaleToCardX(PHOTO_BOX.width), height: scaleToCardY(PHOTO_BOX.height), overflow: "hidden", borderRadius: "50%", backgroundColor: "white" }}>
				{photoUrl && (
					<img src={photoUrl} alt="Staff" crossOrigin="anonymous" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
				)}
			</div>

			{/* Name */}
			<div style={{ ...CENTER_TEXT, top: scaleToCardY(NAME_BOX.y), left: scaleToCardX(NAME_BOX.x), width: scaleToCardX(NAME_BOX.width), height: scaleToCardY(NAME_BOX.height), fontSize: `${nameFontSize}pt`, color: "#f39016" }}>
				{displayName}
			</div>

			{/* DOB (role/designation for staff) */}
			<div style={{ ...CENTER_TEXT, top: scaleToCardY(DOB_BOX.y), left: scaleToCardX(DOB_BOX.x), width: scaleToCardX(DOB_BOX.width), height: scaleToCardY(DOB_BOX.height), fontSize: `${dobFontSize}pt`, color: "#16a34a", fontWeight: "normal" }}>
				{dob}
			</div>

			{/* Father's Name (or emergency contact) */}
			<div style={{ ...CENTER_TEXT, top: scaleToCardY(FATHER_BOX.y), left: scaleToCardX(FATHER_BOX.x), width: scaleToCardX(FATHER_BOX.width), height: scaleToCardY(FATHER_BOX.height), fontSize: `${fatherFontSize}pt`, color: "black" }}>
				{displayFather}
			</div>

			{/* Phone */}
			<div style={{ ...CENTER_TEXT, top: scaleToCardY(PHONE_BOX.y), left: scaleToCardX(PHONE_BOX.x), width: scaleToCardX(PHONE_BOX.width), height: scaleToCardY(PHONE_BOX.height), fontSize: `${phoneFontSize}pt`, color: "black" }}>
				{phone}
			</div>

			{/* Address */}
			<div style={{ ...CENTER_TEXT, top: scaleToCardY(ADDRESS_BOX.y), left: scaleToCardX(ADDRESS_BOX.x), width: scaleToCardX(ADDRESS_BOX.width), height: scaleToCardY(ADDRESS_BOX.height), fontSize: `${addressFontSize}pt`, color: "black" }}>
				{displayAddress}
			</div>

			{/* Staff ID (same position as Reg No) */}
			{staffId && (
				<div style={{ ...TEXT, justifyContent: "flex-start", top: scaleToCardY(REG_NO_BOX.y), left: scaleToCardX(REG_NO_BOX.x), width: scaleToCardX(REG_NO_BOX.width), height: scaleToCardY(REG_NO_BOX.height), fontSize: `${regNoFontSize}pt`, color: "white", letterSpacing: "0.2em", textShadow: "none", mixBlendMode: "normal" }}>
					{staffId.split("").join(" ")}
				</div>
			)}

			{/* Barcode */}
			{staffId && (
				<div style={{ position: "absolute", top: scaleToCardY(BARCODE_BOX.y), left: scaleToCardX(BARCODE_BOX.x), width: scaleToCardX(BARCODE_BOX.width), height: scaleToCardY(BARCODE_BOX.height), display: "flex", justifyContent: "center", alignItems: "center" }}>
					<div style={{ transform: `scale(${barcodeScale})`, transformOrigin: "center", display: "flex", justifyContent: "center", alignItems: "center" }}>
						<Barcode value={staffId} format="CODE128" displayValue={false} background="transparent" width={2.2} height={45} margin={0} />
					</div>
				</div>
			)}

			{/* Expiry Date */}
			<div style={{ ...TEXT, justifyContent: "flex-start", top: scaleToCardY(EXPIRY_BOX.y), left: scaleToCardX(EXPIRY_BOX.x), width: scaleToCardX(EXPIRY_BOX.width), height: scaleToCardY(EXPIRY_BOX.height), fontSize: `${expiryFontSize}pt`, color: "black" }}>
				{expiryDate}
			</div>
		</div>
	);
}
