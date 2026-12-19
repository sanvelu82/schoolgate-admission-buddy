// Fee receipts (see feeReceiptLogic.ts for how they are protected).
//
//   getFeeReceipt     → office: the receipt data for printing a bill.
//   verifyFeeReceipt  → office: the bill behind a scanned QR code, as it is now.
//   getFeeReceiptPdf  → parent app: the colour PDF of a bill of the parent's own child.
//
// The code of a bill is made the first time its receipt is needed, so bills saved
// before this feature work too. It never changes afterwards: every print is the same.

import * as crypto from "crypto";
import { FieldValue, getFirestore, type DocumentData, type Firestore } from "firebase-admin/firestore";
import { defineString } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import qrcode from "qrcode-generator";
import {
  ACADEMIC_YEAR_SETTINGS_COLLECTION,
  ACADEMIC_YEAR_SETTINGS_DOC,
  studentRegKeys,
  type AcademicYearSettings,
} from "./academicYearLogic.js";
import { childStudents } from "./appAuth.js";
import { toAmount } from "./feeLogic.js";
import {
  FEE_RECEIPTS_COLLECTION,
  buildReceipt,
  cleanReceiptCode,
  istDateTime,
  makeReceiptCode,
  receiptSchool,
  receiptSiteUrl,
  showBillNo,
  verifyUrl,
  type FeeReceipt,
  type ReceiptChange,
  type ReceiptQr,
  type VerifyResult,
} from "./feeReceiptLogic.js";
import { assertServiceOn } from "./license.js";
import { isOffice, requireOffice } from "./officeAuth.js";
import { loadSchoolProfile, projectId } from "./schoolProfile.js";

const REGION = "asia-southeast1";
const BILLS = "feeBills";
const AUDIT = "feeBillAudit";

/**
 * Website address printed in the QR. Kept here and not in the School Profile, because
 * anyone who could change it could send scanned receipts to a fake page.
 * Keep the address working for good: receipts already printed carry it.
 */
const RECEIPT_SITE_URL = defineString("RECEIPT_SITE_URL", {
  default: "",
  description: "Office website address for receipt QR codes, e.g. https://admin.school.in (empty: https://<project>.web.app)",
});

function parseBillId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
    throw new HttpsError("invalid-argument", "Invalid bill.");
  }
  return value;
}

const createdMs = (d: DocumentData) => (d.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;

export function receiptQr(url: string): ReceiptQr {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount();
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; ) {
      if (!qr.isDark(y, x)) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < size && qr.isDark(y, x + w)) w++;
      path += `M${x} ${y}h${w}v1h-${w}z`;
      x += w;
    }
  }
  return { size, path };
}

/**
 * The bill's code: the one it already has, or a new one. The transaction makes sure a
 * bill never gets two codes (two staff printing at once) and two bills never share one.
 */
export async function receiptCodeFor(db: Firestore, billId: string): Promise<{ code: string; bill: DocumentData }> {
  const receipts = db.collection(FEE_RECEIPTS_COLLECTION);
  return db.runTransaction(async (tx) => {
    const [billSnap, receiptSnap] = await tx.getAll(db.collection(BILLS).doc(billId), receipts.doc(billId));
    if (!billSnap.exists) throw new HttpsError("not-found", "This bill was not found. It may have been deleted.");
    const bill = billSnap.data()!;
    const known = cleanReceiptCode(receiptSnap.get("code"));
    if (known) return { code: known, bill };

    let code = "";
    for (let tries = 0; !code; tries++) {
      if (tries >= 5) throw new HttpsError("unavailable", "Could not make the receipt. Please try again.");
      const candidate = makeReceiptCode((max) => crypto.randomInt(max));
      if ((await tx.get(receipts.where("code", "==", candidate).limit(1))).empty) code = candidate;
    }
    tx.set(receipts.doc(billId), { code, billId, createdAt: FieldValue.serverTimestamp() });
    return { code, bill };
  });
}

async function toReceipt(db: Firestore, billId: string, bill: DocumentData, code: string): Promise<FeeReceipt> {
  const [school, yearSnap] = await Promise.all([
    loadSchoolProfile(),
    db.collection(ACADEMIC_YEAR_SETTINGS_COLLECTION).doc(ACADEMIC_YEAR_SETTINGS_DOC).get(),
  ]);
  return buildReceipt({
    billId,
    bill,
    createdAtMs: createdMs(bill),
    code,
    qr: receiptQr(verifyUrl(receiptSiteUrl(RECEIPT_SITE_URL.value(), projectId()), code)),
    school: receiptSchool(school),
    yearSettings: (yearSnap.data() as AcademicYearSettings | undefined) ?? null,
  });
}

/** The bill a code belongs to, as it is in the school record now. */
export async function lookUpReceipt(db: Firestore, code: string): Promise<VerifyResult> {
  const found = await db.collection(FEE_RECEIPTS_COLLECTION).where("code", "==", code).limit(1).get();
  if (found.empty) return { status: "unknown" };
  const billId = found.docs[0].id;
  const billSnap = await db.collection(BILLS).doc(billId).get();
  const bill = billSnap.data();

  // Unchanged bills (nearly all) skip the audit log.
  let log: DocumentData[] = [];
  if (!bill || toAmount(bill.editCount) > 0) {
    const audit = await db.collection(AUDIT).where("billId", "==", billId).limit(20).get();
    log = audit.docs.map((d) => d.data()).sort((a, b) => (b.performedAt?.toMillis?.() ?? 0) - (a.performedAt?.toMillis?.() ?? 0));
  }
  const changes: ReceiptChange[] = log.map((e) => {
    const old = (e.oldValues ?? {}) as DocumentData;
    const when = e.performedAt?.toMillis?.() ? istDateTime(e.performedAt.toMillis()) : null;
    const before = buildReceipt({ billId, bill: old, createdAtMs: createdMs(old), code, qr: { size: 0, path: "" }, school: { name: "", tag: "", contact: [], logoUrl: "" } });
    return {
      action: e.action === "delete" ? "delete" : "edit",
      when: when ? `${when.date}, ${when.time}` : "",
      by: String(e.performedBy ?? ""),
      reason: String(e.reason ?? ""),
      oldBillNo: showBillNo(old.billNumber),
      oldDate: before.date,
      oldPaid: before.paid,
      oldMode: before.mode,
    };
  });

  if (bill) return { status: "valid", receipt: await toReceipt(db, billId, bill, code), changes };
  const deleted = log.find((e) => e.action === "delete")?.oldValues as DocumentData | undefined;
  return { status: "deleted", receipt: deleted ? await toReceipt(db, billId, deleted, code) : null, changes };
}

/** True when the bill is for one of this parent's children. */
export async function isOwnChildsBill(db: Firestore, parentId: string, bill: DocumentData): Promise<boolean> {
  const regNo = String(bill.regNo ?? "").trim();
  if (!regNo) return false;
  const ref = db.collection("parents").doc(parentId);
  const parent = await ref.get();
  if (!parent.exists) return false;
  const children = await childStudents({ kind: "parents", ref, data: parent.data() ?? {} });
  return children.some((c) => studentRegKeys(c.data() ?? {}).includes(regNo));
}

export const getFeeReceipt = onCall({ region: REGION, maxInstances: 5 }, async (request): Promise<FeeReceipt> => {
  await assertServiceOn();
  requireOffice(request);
  const billId = parseBillId(request.data?.billId);
  const db = getFirestore();
  const { code, bill } = await receiptCodeFor(db, billId);
  return toReceipt(db, billId, bill, code);
});

export const verifyFeeReceipt = onCall({ region: REGION, maxInstances: 3 }, async (request): Promise<VerifyResult> => {
  await assertServiceOn();
  requireOffice(request); // before anything else: outsiders can't even learn whether a code exists
  const code = cleanReceiptCode(request.data?.code);
  if (!code) return { status: "unknown" };
  return lookUpReceipt(getFirestore(), code);
});

export const getFeeReceiptPdf = onCall(
  { region: REGION, maxInstances: 5, memory: "512MiB", timeoutSeconds: 60 },
  async (request): Promise<{ fileName: string; pdf: string }> => {
    await assertServiceOn();
    const token = request.auth?.token;
    const office = isOffice(request.auth);
    const parentId = token?.kind === "parents" && token.mustSetPin !== true ? String(token.docId ?? "") : "";
    if (!office && !/^[A-Za-z0-9_@.+-]{1,128}$/.test(parentId)) {
      throw new HttpsError("permission-denied", "Please sign in again to see this receipt.");
    }
    const billId = parseBillId(request.data?.billId);
    const db = getFirestore();
    const notYours = () => new HttpsError("not-found", "This receipt was not found. Please ask the school office.");

    if (!office) {
      const bill = (await db.collection(BILLS).doc(billId).get()).data();
      if (!bill || !(await isOwnChildsBill(db, parentId, bill))) {
        logger.warn("Receipt refused: not this parent's child", { billId, parentId });
        throw notYours();
      }
    }
    const { code, bill } = await receiptCodeFor(db, billId);
    const receipt = await toReceipt(db, billId, bill, code);
    // Loaded here so no other function carries the PDF library.
    const { renderReceiptPdf } = await import("./feeReceiptPdf.js");
    const now = istDateTime(Date.now());
    const bytes = await renderReceiptPdf(receipt, `Downloaded ${now.date}, ${now.time}.`);
    return {
      fileName: `Fee-Receipt-${receipt.billNo.replace(/[^A-Za-z0-9-]/g, "_")}.pdf`,
      pdf: Buffer.from(bytes).toString("base64"),
    };
  },
);
