// Website (school office) sign-in, checked on the server.
//
//   adminLogin     → username + password → Firebase custom token with role "admin".
//                    The password lives only in Secret Manager (ADMIN_WEB_PASSWORD),
//                    never in the website code.
//   verifyAdminPin → the extra PIN asked when a device is enrolled as Admin
//                    (ADMIN_ENROLL_PIN), also server-only.
//
// Failed attempts are limited per network address and in total, so the password
// cannot be guessed by trying many times.

import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall, type CallableRequest } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { APP_LOGIN_GUARD, afterFailure, checkGuard, lockMessage, readGuard, safeEqual, sha256Hex } from "./appAuthLogic.js";
import { assertIpAllowed, recordIpFailure } from "./appAuth.js";
import { adminUsernames } from "./schoolProfile.js";
import { assertServiceOn } from "./license.js";
import { requireOffice } from "./officeAuth.js";

export const ADMIN_WEB_PASSWORD = defineSecret("ADMIN_WEB_PASSWORD");
export const ADMIN_ENROLL_PIN = defineSecret("ADMIN_ENROLL_PIN");

const REGION = "asia-southeast1";

// Usernames the office signs in with (not secret; the password is) come from the
// ADMIN_USERNAMES param in functions/.env.<projectId> (see schoolProfile.ts).

/** Wrong passwords allowed per network address per hour, and from everywhere together. */
const ADMIN_IP_MAX_FAILS = 10;
const ADMIN_TOTAL_MAX_FAILS = 100;
const ADMIN_TOTAL_KEY = "admin_all";

function ipKey(request: CallableRequest): string {
  const raw = request.rawRequest;
  const fwd = String(raw?.headers?.["x-forwarded-for"] ?? "").split(",")[0].trim();
  return "admin_" + sha256Hex(fwd || raw?.ip || "unknown").slice(0, 32);
}

export const adminLogin = onCall(
  { region: REGION, secrets: [ADMIN_WEB_PASSWORD], maxInstances: 5, timeoutSeconds: 30 },
  async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    const username = String(request.data?.username ?? "").trim().toLowerCase();
    const password = String(request.data?.password ?? "");
    if (!username || !password || username.length > 100 || password.length > 200) {
      throw new HttpsError("invalid-argument", "Enter your username and password.");
    }

    const key = ipKey(request);
    await assertIpAllowed(key, ADMIN_IP_MAX_FAILS);
    await assertIpAllowed(ADMIN_TOTAL_KEY, ADMIN_TOTAL_MAX_FAILS);

    const userOk = adminUsernames().some((u) => safeEqual(u, username));
    const passOk = safeEqual(ADMIN_WEB_PASSWORD.value(), password);
    if (!userOk || !passOk) {
      await Promise.all([recordIpFailure(key), recordIpFailure(ADMIN_TOTAL_KEY)]);
      logger.warn("adminLogin failed", { key });
      throw new HttpsError("unauthenticated", "Invalid username or password.");
    }

    const uid = "web_" + sha256Hex(username).slice(0, 20);
    const token = await getAuth().createCustomToken(uid, { role: "admin" });
    logger.info("adminLogin ok", { uid });
    return { token, username };
  },
);

export const verifyAdminPin = onCall(
  { region: REGION, secrets: [ADMIN_ENROLL_PIN], maxInstances: 5 },
  async (request) => {
    await assertServiceOn(); // paused school: refuse (license.ts)
    requireOffice(request, "Please sign in again.");
    const pin = String(request.data?.pin ?? "").trim();
    const ref = getFirestore().collection(APP_LOGIN_GUARD).doc("webpin_" + request.auth!.uid);
    const snap = await ref.get();
    // Timed lock only: a permanent lock here would block the office itself.
    const guard = { ...readGuard(snap.data()), hardLocked: false };
    const now = Date.now();
    const check = checkGuard(guard, now);
    if (!check.allowed) throw new HttpsError("resource-exhausted", lockMessage(check).replace(/PINs/g, "Admin PINs"));

    if (!pin || !safeEqual(ADMIN_ENROLL_PIN.value(), pin)) {
      const next = { ...afterFailure(guard, now), hardLocked: false };
      await ref.set({ ...next, updatedAt: FieldValue.serverTimestamp() });
      throw new HttpsError("permission-denied", "Invalid Admin PIN");
    }
    if (snap.exists) await ref.delete();
    return { ok: true };
  },
);
