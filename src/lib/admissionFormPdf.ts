import { PDFDocument, PDFPage, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { StudentFormData } from "@/lib/admissionTypes";

const TEMPLATE_WIDTH = 768;
const TEMPLATE_HEIGHT = 1024;

const TEMPLATE_PDF_CANDIDATES = [
  "/admission-form/Admission_Form.pdf",
  "/admission-form/template.pdf",
];

type PdfField = {
  value: string;
  x: number;
  y: number;
  maxWidth?: number;
  align?: "left" | "center" | "right";
  fontSize?: number;
};

function normalize(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function toUpper(value: string | number | null | undefined) {
  return normalize(value).toUpperCase();
}

function formatDate(value: string) {
  if (!value) return "";
  const parts = value.split("-");
  if (parts.length !== 3) return value;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function isPngDataUrl(dataUrl: string) {
  return dataUrl.startsWith("data:image/png");
}

function isJpegDataUrl(dataUrl: string) {
  return dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg");
}

async function toArrayBuffer(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Template not found: ${url}`);
  }
  return response.arrayBuffer();
}

async function loadTemplatePdfBytes() {
  const failures: string[] = [];
  for (const path of TEMPLATE_PDF_CANDIDATES) {
    try {
      return await toArrayBuffer(path);
    } catch {
      failures.push(path);
    }
  }

  throw new Error(
    `Template not found. Place one of these files in public: ${failures.join(" or ")}`
  );
}

function base64ToUint8Array(dataUrl: string) {
  const base64 = dataUrl.split(",")[1] ?? "";
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

async function blobToUint8Array(blob: Blob) {
  const ab = await blob.arrayBuffer();
  return new Uint8Array(ab);
}

async function blobToPngBytes(blob: Blob) {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Unable to decode image blob."));
      img.src = objectUrl;
    });

    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth || image.width;
    canvas.height = image.naturalHeight || image.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Unable to create canvas context for image conversion.");

    ctx.drawImage(image, 0, 0);
    const pngDataUrl = canvas.toDataURL("image/png");
    return base64ToUint8Array(pngDataUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function resolveImageBytes(source: string): Promise<{ bytes: Uint8Array; format: "PNG" | "JPG" }> {
  if (isPngDataUrl(source)) {
    return { bytes: base64ToUint8Array(source), format: "PNG" };
  }

  if (isJpegDataUrl(source)) {
    return { bytes: base64ToUint8Array(source), format: "JPG" };
  }

  const response = await fetch(source);
  if (!response.ok) {
    throw new Error(`Photo fetch failed (${response.status}) for ${source.slice(0, 120)}`);
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const blob = await response.blob();

  if (contentType.includes("image/png")) {
    return { bytes: await blobToUint8Array(blob), format: "PNG" };
  }

  if (contentType.includes("image/jpeg") || contentType.includes("image/jpg")) {
    return { bytes: await blobToUint8Array(blob), format: "JPG" };
  }

  // Convert non-jpeg/png formats (like webp) into PNG that pdf-lib can embed.
  return { bytes: await blobToPngBytes(blob), format: "PNG" };
}

type DrawContext = {
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
};

function resolveX(ctx: DrawContext, x: number) {
  return x * ctx.scaleX;
}

function resolveY(ctx: DrawContext, yTop: number) {
  return ctx.height - yTop * ctx.scaleY;
}

async function drawPhoto(
  pdfDoc: PDFDocument,
  page: PDFPage,
  ctx: DrawContext,
  dataUrl: string | null,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  if (!dataUrl) return;
  const { bytes, format } = await resolveImageBytes(dataUrl);
  const image = format === "PNG"
    ? await pdfDoc.embedPng(bytes)
    : await pdfDoc.embedJpg(bytes);

  page.drawImage(image, {
    x: resolveX(ctx, x),
    y: ctx.height - (y + height) * ctx.scaleY,
    width: width * ctx.scaleX,
    height: height * ctx.scaleY,
  });
}

function drawFields(
  page: PDFPage,
  ctx: DrawContext,
  font: Awaited<ReturnType<typeof PDFDocument.prototype.embedFont>>,
  fields: PdfField[],
) {
  for (const field of fields) {
    const text = normalize(field.value) || "-";
    const size = (field.fontSize ?? 12) * ctx.scaleY;
    const maxWidth = field.maxWidth ? field.maxWidth * ctx.scaleX : undefined;
    const x = resolveX(ctx, field.x);

    page.drawText(text, {
      x,
      y: resolveY(ctx, field.y) - size * 0.35,
      size,
      font,
      color: rgb(0, 0, 0),
      maxWidth,
    });
  }
}

export async function createAdmissionApplicationPdf(data: StudentFormData) {
  const templateBytes = await loadTemplatePdfBytes();
  const pdfDoc = await PDFDocument.load(templateBytes);
  const pages = pdfDoc.getPages();

  if (pages.length < 2) {
    throw new Error("Template PDF must contain 2 pages.");
  }

  pdfDoc.registerFontkit(fontkit);
  const fontBytes = await toArrayBuffer("/fonts/Cambria.ttf");
  const font = await pdfDoc.embedFont(fontBytes);
  const page1 = pages[0];
  const page2 = pages[1];

  const page1Size = page1.getSize();
  const page2Size = page2.getSize();

  const ctx1: DrawContext = {
    width: page1Size.width,
    height: page1Size.height,
    scaleX: page1Size.width / TEMPLATE_WIDTH,
    scaleY: page1Size.height / TEMPLATE_HEIGHT,
  };

  const ctx2: DrawContext = {
    width: page2Size.width,
    height: page2Size.height,
    scaleX: page2Size.width / TEMPLATE_WIDTH,
    scaleY: page2Size.height / TEMPLATE_HEIGHT,
  };

  const isDirectAdmission = toUpper(data.admissionType) === "DIRECT";
  const previousSchoolValue = (value: string) => (isDirectAdmission ? "---" : toUpper(value));

  drawFields(page1, ctx1, font, [
    { value: toUpper(data.admissionNumber), x: 205, y: 251, maxWidth: 150 },
    { value: toUpper(data.registrationNumber || data.admissionNumber), x: 561, y: 251, maxWidth: 160 },

    { value: toUpper(data.studentFullName), x: 205, y: 279, maxWidth: 365 },
    { value: toUpper(data.aadhaarNumber), x: 205, y: 307, maxWidth: 365 },
    { value: toUpper(data.religion), x: 205, y: 335, maxWidth: 365 },
    { value: toUpper(data.community), x: 205, y: 363, maxWidth: 365 },
    { value: toUpper(data.gender), x: 205, y: 391, maxWidth: 365 },
    { value: formatDate(data.dateOfBirth), x: 205, y: 419, maxWidth: 150 },
    { value: toUpper(data.bloodGroup), x: 494, y: 419, maxWidth: 74, align: "center" },

    { value: toUpper(data.classApplyingFor), x: 205, y: 474, maxWidth: 50 },
    { value: toUpper(data.section), x: 334, y: 474, maxWidth: 70, align: "center" },
    { value: formatDate(data.dateOfAdmission), x: 615, y: 474, maxWidth: 130, align: "center" },
    { value: toUpper(data.mediumOfInstruction), x: 205, y: 502, maxWidth: 210 },
    { value: toUpper(data.admissionType), x: 615, y: 502, maxWidth: 130, align: "center" },
    { value: toUpper(data.batch ? `20${data.batch}` : ""), x: 205, y: 530, maxWidth: 210 },
    { value: toUpper(data.completionYear), x: 615, y: 530, maxWidth: 130, align: "center" },

    { value: toUpper(data.fatherName), x: 205, y: 585, maxWidth: 210 },
    { value: toUpper(data.fatherOccupation), x: 615, y: 585, maxWidth: 130, align: "center" },
    { value: toUpper(data.fatherMobile), x: 205, y: 613, maxWidth: 210 },
    { value: toUpper(data.motherName), x: 205, y: 641, maxWidth: 210 },
    { value: toUpper(data.motherOccupation), x: 615, y: 641, maxWidth: 130, align: "center" },
    { value: toUpper(data.motherMobile), x: 205, y: 669, maxWidth: 210 },

    { value: toUpper(data.doorNumber), x: 205, y: 724, maxWidth: 210 },
    { value: toUpper(data.street), x: 615, y: 724, maxWidth: 130, align: "center" },
    { value: toUpper(data.areaLocality), x: 205, y: 752, maxWidth: 210 },
    { value: toUpper(data.cityVillage), x: 615, y: 752, maxWidth: 130, align: "center" },
    { value: toUpper(data.district), x: 205, y: 780, maxWidth: 210 },
    { value: toUpper(data.state), x: 615, y: 780, maxWidth: 130, align: "center" },
    { value: toUpper(data.pincode), x: 205, y: 808, maxWidth: 210 },

    { value: toUpper(data.transportRequired), x: 205, y: 864, maxWidth: 210 },
    { value: toUpper(data.vanNumber), x: 615, y: 864, maxWidth: 130, align: "center" },
    {
      value: toUpper(
        data.transportRequired === "Yes"
          ? [data.pickupLocation, data.dropLocation].filter(Boolean).join(" / ")
          : " ---- "
      ),
      x: 205,
      y: 892,
      maxWidth: 530,
    },
  ]);

  await drawPhoto(pdfDoc, page1, ctx1, data.studentPhoto, 590, 266, 143, 136);

  drawFields(page2, ctx2, font, [
    { value: previousSchoolValue(data.emisNumber), x: 167, y: 337, maxWidth: 185 },
    { value: previousSchoolValue(data.board), x: 465, y: 337, maxWidth: 245 },
    { value: previousSchoolValue(data.previousSchoolName), x: 167, y: 365, maxWidth: 560 },
    { value: previousSchoolValue(data.transferCertificateNumber), x: 167, y: 393, maxWidth: 185 },
    { value: previousSchoolValue(data.lastClassStudied), x: 465, y: 393, maxWidth: 245 },
    { value: previousSchoolValue(data.reasonForLeaving), x: 167, y: 421, maxWidth: 560 },

    { value: toUpper(data.birthCertificateNumber), x: 273, y: 478, maxWidth: 460 },
    { value: toUpper(data.communityCertificateNumber), x: 273, y: 505, maxWidth: 460 },

    { value: toUpper(data.fatherName +" / "+ data.motherName), x: 510, y: 722, maxWidth: 230, align: "right" },
  ]);

  await drawPhoto(pdfDoc, page2, ctx2, data.fatherPhoto, 62, 78, 199, 186);
  await drawPhoto(pdfDoc, page2, ctx2, data.motherPhoto, 301, 78, 199, 186);

  const filledBytes = await pdfDoc.save();
  const arrayBuffer = new ArrayBuffer(filledBytes.byteLength);
  new Uint8Array(arrayBuffer).set(filledBytes);
  return new Blob([arrayBuffer], { type: "application/pdf" });
}

export function downloadAdmissionApplicationPdf(blob: Blob, admissionNumber: string) {
  const fileName = `admission-form-${normalize(admissionNumber) || "student"}.pdf`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function printAdmissionApplicationPdf(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const printWindow = window.open(url, "_blank", "noopener,noreferrer");
  if (!printWindow) {
    URL.revokeObjectURL(url);
    throw new Error("Unable to open print preview window.");
  }

  const revoke = () => URL.revokeObjectURL(url);
  printWindow.addEventListener("afterprint", revoke, { once: true });
  printWindow.addEventListener("beforeunload", revoke, { once: true });
}