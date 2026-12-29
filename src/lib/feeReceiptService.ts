// Fee receipts on the website: the office print and the QR verify page.
// The receipt (code, QR, amounts) always comes from the server, never from this page.
import { httpsCallable } from "firebase/functions";
import { cloudFunctions } from "./firebase";
import type { FeeReceipt, VerifyResult } from "../../functions/src/feeReceiptLogic";
import { printReceiptHtml, type ReceiptPrintLayout } from "./feeReceiptPrint";

export * from "../../functions/src/feeReceiptLogic";
export {
  getStoredReceiptLayout,
  setStoredReceiptLayout,
  type ReceiptPrintLayout,
} from "./feeReceiptPrint";

export async function getFeeReceipt(billId: string): Promise<FeeReceipt> {
  const res = await httpsCallable<{ billId: string }, FeeReceipt>(cloudFunctions, "getFeeReceipt")({ billId });
  return res.data;
}

export async function verifyFeeReceipt(code: string): Promise<VerifyResult> {
  const res = await httpsCallable<{ code: string }, VerifyResult>(cloudFunctions, "verifyFeeReceipt")({ code });
  return res.data;
}

/** Opens the print window with the office receipt (A4 portrait top third, or centered vertical 1/3 strip). */
export async function printFeeReceipt(billId: string, layout: ReceiptPrintLayout = "a4"): Promise<void> {
  await printReceiptHtml(await getFeeReceipt(billId), layout);
}

/** Message for staff when a receipt could not be made or checked. */
export function describeReceiptError(error: unknown): string {
  const e = error as { code?: string; message?: string } | undefined;
  if (e?.code === "functions/permission-denied" || e?.code === "functions/unauthenticated") {
    return "Your office login has ended. Please log in again.";
  }
  if ((e?.code === "functions/not-found" && !/^not[- ]found$/i.test(e.message ?? "")) || e?.code === "functions/failed-precondition") {
    return e.message ?? "";
  }
  return "Could not reach the school server. Check the internet connection and try again.";
}
