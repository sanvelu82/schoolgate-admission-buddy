import { httpsCallable } from "firebase/functions";
import { cloudFunctions } from "./firebase";
import type { PickupCodeAnswer } from "../../functions/src/pickupCodeLogic";

export * from "../../functions/src/pickupCodeLogic";

const call = (action: "check" | "confirm", code: string, studentIds: string[]) =>
  httpsCallable<{ action: string; code: string; studentIds: string[] }, PickupCodeAnswer>(cloudFunctions, "officePickupCode")({
    action,
    code,
    studentIds,
  }).then((r) => r.data);

/** Asks the server about a passcode. Does not use it up. */
export const checkPickupCode = (code: string, studentIds: string[]) => call("check", code, studentIds);

/** Checks again, uses the passcode up and saves the pickup, all on the server. */
export const confirmPickupWithCode = (code: string, studentIds: string[]) => call("confirm", code, studentIds);

type Family = { parentIdNumber?: string | null; fatherMobile?: string | null; motherMobile?: string | null };
const phones = (f: Family) => [f.fatherMobile, f.motherMobile].map((p) => String(p ?? "").trim()).filter(Boolean);

/**
 * Does a scanned parent card belong to this student? Its QR holds the parent number.
 * `withNumber`: students recorded under that number. A brother or sister may have another
 * number; they count as one family when they share a parent's phone.
 */
export function parentCardMatches(student: Family, cardNumber: string, withNumber: Family[]): boolean {
  if (!cardNumber) return false;
  if (student.parentIdNumber === cardNumber) return true;
  const own = phones(student);
  return withNumber.some((s) => phones(s).some((p) => own.includes(p)));
}
