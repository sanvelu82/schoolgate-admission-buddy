// Office PIN reset for the mobile app (see functions/src/appAuth.ts).
import { httpsCallable } from "firebase/functions";
import { collection, getDocs, limit, orderBy, query } from "firebase/firestore";
import { cloudFunctions, db } from "./firebase";
import { PIN_RESET_AUDIT, RESET_CODE_TTL_MS } from "../../functions/src/appAuthLogic";

export { RESET_CODE_TTL_MS };

export type AppAccountRole = "parent" | "staff";

export interface AppAccount {
  kind: "parents" | "staff" | "drivers";
  docId: string;
  name: string;
  role: string;
  phone: string;
  children: { name: string; className: string; section: string }[];
  hasOwnPin: boolean;
  resetPendingUntilMs: number;
  locked: boolean;
}

export interface ResetResult {
  code: string;
  expiresAtMs: number;
  name: string;
}

export interface ResetLogEntry {
  id: string;
  name: string;
  kind: string;
  by: string;
  atMs: number;
}

export async function findAppAccount(role: AppAccountRole, loginId: string): Promise<AppAccount | null> {
  const call = httpsCallable<{ role: AppAccountRole; loginId: string }, { found: boolean; account?: AppAccount }>(
    cloudFunctions,
    "adminFindAppUser",
  );
  const { data } = await call({ role, loginId: loginId.trim() });
  return data.found && data.account ? data.account : null;
}

export async function resetAppPin(account: Pick<AppAccount, "kind" | "docId">, by: string): Promise<ResetResult> {
  const call = httpsCallable<{ kind: string; docId: string; by: string }, ResetResult>(cloudFunctions, "adminResetPin");
  const { data } = await call({ kind: account.kind, docId: account.docId, by });
  return data;
}

/** The latest resets (bounded read). */
export async function recentResets(max = 15): Promise<ResetLogEntry[]> {
  const snap = await getDocs(query(collection(db, PIN_RESET_AUDIT), orderBy("at", "desc"), limit(max)));
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      id: d.id,
      name: String(x.name ?? ""),
      kind: String(x.kind ?? ""),
      by: String(x.by ?? ""),
      atMs: x.at?.toMillis?.() ?? 0,
    };
  });
}

export function roleLabel(account: Pick<AppAccount, "kind" | "role">): string {
  if (account.kind === "parents") return "Parent";
  const r = account.role.replace(/_/g, " ");
  return r.charAt(0).toUpperCase() + r.slice(1);
}

export function formatExpiry(ms: number): string {
  return new Date(ms).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
