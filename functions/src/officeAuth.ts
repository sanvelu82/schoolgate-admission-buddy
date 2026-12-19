// Who counts as the school office: only the website login (adminLogin).
//
// App logins (parents, staff, drivers) always carry a `kind`, and their `role` comes
// from the staff record. So a staff record with the role "admin" must not count as the
// office. Same rule as office() in firestore.rules.

import { HttpsError, type CallableRequest } from "firebase-functions/v2/https";

export function isOffice(auth: { token?: Record<string, unknown> } | null | undefined): boolean {
  return auth?.token?.role === "admin" && !auth.token.kind;
}

/** First thing in every function that only the office website uses. */
export function requireOffice(request: Pick<CallableRequest, "auth">, message = "This is for office use only. Please sign in again."): void {
  if (!isOffice(request.auth)) throw new HttpsError("permission-denied", message);
}
