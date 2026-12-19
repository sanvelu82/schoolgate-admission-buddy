// Server-side sign-in for the mobile app and the office PIN reset.
//
//   appLogin          → checks the ID + PIN on the server and returns a Firebase
//                       custom token carrying the account's role.
//   setAppPin         → signed-in user chooses a new PIN (stored hashed only).
//   adminFindAppUser  → website: look up a parent / staff account by login ID.
//   adminResetPin     → website: issue a one-time 24-hour code for that account.
//
// Rules in appAuthLogic.ts. Credentials live in `appCredentials`, which only
// Cloud Functions can read (see firestore.rules).

import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type DocumentReference, type DocumentData, type DocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import {
  APP_CREDENTIALS,
  APP_LOGIN_GUARD,
  DRIVER_ID_FIELDS,
  LOGIN_IP_GUARD,
  PARENT_ID_FIELDS,
  PIN_RESET_AUDIT,
  RESET_CODE_TTL_MS,
  REVIEW_ACCOUNTS,
  STAFF_ID_FIELDS,
  accountRole,
  afterFailure,
  authUid,
  checkGuard,
  cleanLoginId,
  credentialDocId,
  displayName,
  generateResetCode,
  hashSecret,
  ipAfterFailure,
  ipAllowed,
  isSixDigitPin,
  legacyPin,
  lockMessage,
  maskPhone,
  normalizeDob,
  phoneLast6,
  readGuard,
  sha256Hex,
  verifySecret,
  weakPinReason,
  type AccountKind,
  type AppRole,
} from "./appAuthLogic.js";
import { assertServiceOn } from "./license.js";

// Set with: node functions/node_modules/firebase-tools/lib/bin/firebase.js functions:secrets:set APP_PIN_PEPPER
export const APP_PIN_PEPPER = defineSecret("APP_PIN_PEPPER");

const REGION = "asia-southeast1";
const db = () => getFirestore();

type Account = { kind: AccountKind; ref: DocumentReference; data: DocumentData };

function parseRole(value: unknown): AppRole {
  if (value === "parent" || value === "staff") return value;
  throw new HttpsError("invalid-argument", "Invalid role.");
}

function parseKind(value: unknown): AccountKind {
  if (value === "parents" || value === "staff" || value === "drivers") return value;
  throw new HttpsError("invalid-argument", "Invalid account type.");
}

function parseDocId(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_@.+-]{1,128}$/.test(value)) {
    throw new HttpsError("invalid-argument", "Invalid account.");
  }
  return value;
}

/** Same lookup the app used on the phone: document id first, then the usual ID fields. */
export async function findAccount(role: AppRole, loginId: string): Promise<Account | null> {
  const searches: Array<[AccountKind, string[]]> =
    role === "parent" ? [["parents", PARENT_ID_FIELDS]] : [["staff", STAFF_ID_FIELDS], ["drivers", DRIVER_ID_FIELDS]];
  for (const [kind, fields] of searches) {
    const col = db().collection(kind);
    const direct = await col.doc(loginId).get();
    if (direct.exists) return { kind, ref: direct.ref, data: direct.data() ?? {} };
    for (const field of fields) {
      const snap = await col.where(field, "==", loginId).limit(1).get();
      if (!snap.empty) return { kind, ref: snap.docs[0].ref, data: snap.docs[0].data() };
    }
  }
  return null;
}

function clientIpKey(request: CallableRequest): string {
  const raw = request.rawRequest;
  const fwd = String(raw?.headers?.["x-forwarded-for"] ?? "").split(",")[0].trim();
  return sha256Hex(fwd || raw?.ip || "unknown").slice(0, 32);
}

export async function assertIpAllowed(key: string, max?: number) {
  const snap = await db().collection(LOGIN_IP_GUARD).doc(key).get();
  if (!ipAllowed(snap.data(), Date.now(), max)) {
    throw new HttpsError("resource-exhausted", "Too many failed attempts from this network. Please try again later.");
  }
}

export async function recordIpFailure(key: string) {
  const ref = db().collection(LOGIN_IP_GUARD).doc(key);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    tx.set(ref, { ...ipAfterFailure(snap.data(), Date.now()), updatedAt: FieldValue.serverTimestamp() });
  });
}

/** A parent's children. Parent records are keyed "SVVP<phone>" (or the phone),
 *  while students point at the parent by phone, so look in every place a link
 *  can be: the parent's studentIds list and students.parentId equal to the
 *  record id or the phone number. */
export async function childStudents(account: Account): Promise<DocumentSnapshot[]> {
  const found = new Map<string, DocumentSnapshot>();
  const students = db().collection("students");

  const listed = Array.isArray(account.data.studentIds)
    ? (account.data.studentIds as unknown[]).filter((x): x is string => typeof x === "string" && /^[^/]{1,128}$/.test(x)).slice(0, 20)
    : [];
  if (listed.length) {
    const snaps = await db().getAll(...listed.map((id) => students.doc(id)));
    for (const s of snaps) if (s.exists) found.set(s.id, s);
  }

  const keys = new Set<string>([account.ref.id]);
  for (const f of ["phone", "phoneLast10", "phoneDigits", "mobile", "parentPhone"]) {
    const digits = String(account.data[f] ?? "").replace(/\D/g, "");
    if (digits.length >= 10) keys.add(digits.slice(-10));
  }
  const snaps = await Promise.all([...keys].map((k) => students.where("parentId", "==", k).limit(20).get()));
  for (const snap of snaps) for (const d of snap.docs) found.set(d.id, d);

  return [...found.values()].slice(0, 20);
}

async function makeToken(account: Account, mustSetPin: boolean) {
  const claims: Record<string, unknown> = {
    role: accountRole(account.kind, account.data),
    kind: account.kind,
    docId: account.ref.id,
  };
  if (account.kind === "parents") {
    claims.studentIds = (await childStudents(account)).map((d) => d.id);
  }
  if (mustSetPin) claims.mustSetPin = true;
  return getAuth().createCustomToken(authUid(account.kind, account.ref.id), claims);
}

/** Old app versions compare the readable `pin` field on the phone. Once a PIN is
 *  server-only, replace that field with an unguessable value so those versions
 *  can neither use the old PIN nor fall back to phone digits. */
function legacyLockFields(kind: AccountKind): Record<string, unknown> {
  const random = generateResetCode();
  const out: Record<string, unknown> = { pin: random, legacyPinLocked: true };
  if (kind === "parents") out.parentPin = FieldValue.delete();
  return out;
}

export const appLogin = onCall(
  { region: REGION, secrets: [APP_PIN_PEPPER], maxInstances: 10, timeoutSeconds: 30 },
  async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    const role = parseRole(request.data?.role);
    const loginId = cleanLoginId(request.data?.loginId);
    const pin = request.data?.pin;
    if (!loginId) throw new HttpsError("invalid-argument", "Enter your login ID.");
    if (!isSixDigitPin(pin)) throw new HttpsError("invalid-argument", "PIN must be exactly 6 digits.");

    const ipKey = clientIpKey(request);
    await assertIpAllowed(ipKey);

    const account = await findAccount(role, loginId);
    if (!account) {
      await recordIpFailure(ipKey);
      throw new HttpsError("unauthenticated", "Invalid ID or PIN.");
    }

    const credId = credentialDocId(account.kind, account.ref.id);
    const guardRef = db().collection(APP_LOGIN_GUARD).doc(credId);
    const credRef = db().collection(APP_CREDENTIALS).doc(credId);
    const [guardSnap, credSnap] = await Promise.all([guardRef.get(), credRef.get()]);
    const isReview = REVIEW_ACCOUNTS.has(credId);
    const guard = { ...readGuard(guardSnap.data()), ...(isReview ? { hardLocked: false } : {}) };
    const now = Date.now();
    const check = checkGuard(guard, now);
    if (!check.allowed) throw new HttpsError("resource-exhausted", lockMessage(check));

    const pepper = APP_PIN_PEPPER.value();
    const cred = credSnap.data() ?? {};
    let ok = false;
    let mustSetPin = false;
    let method = "";

    if (isReview) {
      // The fixed PIN in the account (unless it was replaced by a random one),
      // or a PIN that was set for it through the app.
      const fixed = account.data.legacyPinLocked === true ? null : legacyPin(account.data, account.kind);
      ok = (fixed !== null && fixed === pin) || (Boolean(cred.pinHash) && verifySecret(pin, cred.pinHash, pepper));
      method = "review";
    } else if (cred.resetHash && Number(cred.resetExpiresAtMs) > now && verifySecret(pin, cred.resetHash, pepper)) {
      ok = true;
      mustSetPin = true;
      method = "reset-code";
    } else if (cred.pinHash) {
      ok = verifySecret(pin, cred.pinHash, pepper);
      mustSetPin = cred.mustSetPin === true;
      method = "pin";
    } else if (!credSnap.exists && account.data.legacyPinLocked !== true) {
      // Never signed in through the server yet.
      const oldPin = legacyPin(account.data, account.kind);
      if (account.kind === "parents") {
        // Parents: the PIN they already had, or (if none) the last 6 phone digits
        // together with a child's date of birth. Either way they must choose a new PIN.
        if (oldPin) {
          ok = oldPin === pin;
          method = "legacy-pin";
        } else {
          const dob = normalizeDob(request.data?.childDob);
          if (!dob) {
            throw new HttpsError("failed-precondition", "needs-child-dob");
          }
          const last6 = phoneLast6(account.data);
          if (last6 && last6 === pin) {
            const kids = await childStudents(account);
            ok = kids.some((k) => normalizeDob(k.get("dateOfBirth") ?? k.get("dob")) === dob);
          }
          method = "phone-dob";
        }
      } else if (oldPin) {
        // Staff created before server sign-in: their existing PIN, once.
        ok = oldPin === pin;
        method = "legacy-pin";
      } else {
        throw new HttpsError(
          "failed-precondition",
          "Your account has no PIN yet. Please ask the school office for a first-login code.",
        );
      }
      mustSetPin = true;
    }

    if (!ok) {
      const next = { ...afterFailure(guard, now), ...(isReview ? { hardLocked: false } : {}) };
      await Promise.all([
        guardRef.set({ ...next, updatedAt: FieldValue.serverTimestamp() }),
        recordIpFailure(ipKey),
      ]);
      const after = checkGuard(next, now);
      if (!after.allowed) throw new HttpsError("resource-exhausted", lockMessage(after));
      throw new HttpsError("unauthenticated", "Invalid ID or PIN.");
    }

    if (guardSnap.exists) await guardRef.delete();
    account.ref.update({ lastLogin: FieldValue.serverTimestamp() }).catch(() => undefined);
    logger.info("appLogin ok", { kind: account.kind, docId: account.ref.id, method });

    return {
      token: await makeToken(account, mustSetPin),
      kind: account.kind,
      docId: account.ref.id,
      docPath: account.ref.path,
      role: accountRole(account.kind, account.data),
      mustSetPin,
    };
  },
);

export const setAppPin = onCall(
  { region: REGION, secrets: [APP_PIN_PEPPER], maxInstances: 10, timeoutSeconds: 30 },
  async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    const token = request.auth?.token;
    if (!token) throw new HttpsError("unauthenticated", "Please sign in again.");
    const kind = parseKind(token.kind);
    const docId = parseDocId(token.docId);
    const newPin = request.data?.newPin;

    if (REVIEW_ACCOUNTS.has(credentialDocId(kind, docId))) {
      throw new HttpsError("failed-precondition", "This demo account's PIN can't be changed.");
    }
    const ref = db().collection(kind).doc(docId);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError("not-found", "Account not found.");
    const data = snap.data() ?? {};

    const weak = weakPinReason(String(newPin ?? ""), data);
    if (weak) throw new HttpsError("invalid-argument", weak);
    if (data.legacyPinLocked !== true && legacyPin(data, kind) === newPin) {
      throw new HttpsError("invalid-argument", "Choose a different PIN from your old one.");
    }

    const credId = credentialDocId(kind, docId);
    await db().collection(APP_CREDENTIALS).doc(credId).set(
      {
        pinHash: hashSecret(newPin as string, APP_PIN_PEPPER.value()),
        mustSetPin: false,
        pinSetAt: FieldValue.serverTimestamp(),
        resetHash: FieldValue.delete(),
        resetExpiresAtMs: FieldValue.delete(),
      },
      { merge: true },
    );
    await ref.set(legacyLockFields(kind), { merge: true });
    await db().collection(APP_LOGIN_GUARD).doc(credId).delete();
    logger.info("setAppPin", { kind, docId });

    return { token: await makeToken({ kind, ref, data }, false) };
  },
);

function requireAdmin(request: CallableRequest) {
  if (request.auth?.token?.role !== "admin") {
    throw new HttpsError("permission-denied", "Only the school office can do this.");
  }
}

async function describeAccount(account: Account) {
  const credId = credentialDocId(account.kind, account.ref.id);
  const [cred, guard] = await Promise.all([
    db().collection(APP_CREDENTIALS).doc(credId).get(),
    db().collection(APP_LOGIN_GUARD).doc(credId).get(),
  ]);
  const g = readGuard(guard.data());
  const children =
    account.kind === "parents"
      ? (await childStudents(account)).map((s) => ({
          name: String(s.get("studentFullName") ?? s.get("studentName") ?? s.get("name") ?? "").trim(),
          className: String(s.get("classApplyingFor") ?? s.get("class") ?? "").trim(),
          section: String(s.get("section") ?? "").trim(),
        }))
      : [];
  const resetExpiresAtMs = Number(cred.get("resetExpiresAtMs")) || 0;
  return {
    kind: account.kind,
    docId: account.ref.id,
    name: displayName(account.data),
    role: accountRole(account.kind, account.data),
    phone: maskPhone(account.data),
    children,
    hasOwnPin: Boolean(cred.get("pinHash")),
    resetPendingUntilMs: resetExpiresAtMs > Date.now() ? resetExpiresAtMs : 0,
    locked: !checkGuard(g, Date.now()).allowed,
  };
}

export const adminFindAppUser = onCall({ region: REGION, maxInstances: 5 }, async (request) => {
  await assertServiceOn(); // paused school: refuse (license.ts)
  requireAdmin(request);
  const role = parseRole(request.data?.role);
  const loginId = cleanLoginId(request.data?.loginId);
  if (!loginId) throw new HttpsError("invalid-argument", "Enter the login ID or phone number.");
  const account = await findAccount(role, loginId);
  if (!account) return { found: false };
  return { found: true, account: await describeAccount(account) };
});

export const adminResetPin = onCall(
  { region: REGION, secrets: [APP_PIN_PEPPER], maxInstances: 5 },
  async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    requireAdmin(request);
    const kind = parseKind(request.data?.kind);
    const docId = parseDocId(request.data?.docId);
    const by = String(request.data?.by ?? "").trim().slice(0, 80) || "School office";
    if (REVIEW_ACCOUNTS.has(credentialDocId(kind, docId))) {
      throw new HttpsError("failed-precondition", "This is the Google Play demo account. Its PIN stays fixed.");
    }

    const ref = db().collection(kind).doc(docId);
    const snap = await ref.get();
    if (!snap.exists) throw new HttpsError("not-found", "Account not found.");

    const code = generateResetCode();
    const expiresAtMs = Date.now() + RESET_CODE_TTL_MS;
    const credId = credentialDocId(kind, docId);
    const batch = db().batch();
    batch.set(
      db().collection(APP_CREDENTIALS).doc(credId),
      {
        resetHash: hashSecret(code, APP_PIN_PEPPER.value()),
        resetExpiresAtMs: expiresAtMs,
        mustSetPin: true,
        pinHash: FieldValue.delete(),
        resetAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    batch.set(ref, legacyLockFields(kind), { merge: true });
    batch.delete(db().collection(APP_LOGIN_GUARD).doc(credId));
    batch.create(db().collection(PIN_RESET_AUDIT).doc(), {
      kind,
      docId,
      name: displayName(snap.data() ?? {}),
      by,
      byUid: request.auth?.uid ?? "",
      at: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    // Sign the account out everywhere: old sessions must use the new code.
    await getAuth().revokeRefreshTokens(authUid(kind, docId)).catch(() => undefined);
    logger.info("adminResetPin", { kind, docId, by });

    return { code, expiresAtMs, name: displayName(snap.data() ?? {}) };
  },
);
