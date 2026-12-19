// License check for Cloud Functions. Reads license/current at most once a
// minute per instance, so a manual pause from the seller console takes effect
// within about a minute, and the busy bus-location trigger stays cheap.
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import {
  LICENSE_COLLECTION,
  LICENSE_DOC_ID,
  SERVICE_PAUSED_MESSAGE,
  isServiceOn,
  licenseStatus,
  normalizeLicense,
  type LicenseRecord,
  type LicenseStatus,
} from "./licenseLogic.js";
import { projectId } from "./schoolProfile.js";

const CACHE_MS = 60 * 1000;
let cached: LicenseRecord | null = null;
let expiresAt = 0;
let inFlight: Promise<LicenseRecord | null> | null = null;

async function loadLicense(): Promise<LicenseRecord | null> {
  if (cached && Date.now() < expiresAt) return cached;
  if (!inFlight) {
    inFlight = getFirestore()
      .collection(LICENSE_COLLECTION)
      .doc(LICENSE_DOC_ID)
      .get()
      .then((snap) => {
        cached = normalizeLicense(snap.exists ? snap.data() : null, projectId());
        expiresAt = Date.now() + CACHE_MS;
        return cached;
      })
      .catch((err) => {
        // Never stop a school because of a failed read: keep the last answer
        // (or none yet, which counts as "on") and try again soon.
        logger.warn("License read failed; keeping last known state", { err: String(err) });
        expiresAt = Date.now() + 15 * 1000;
        return cached;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

/** Current status by the server clock; null if the license could never be read. */
export async function currentLicenseStatus(): Promise<LicenseStatus | null> {
  const license = await loadLicense();
  return license ? licenseStatus(license, Date.now()) : null;
}

/** For triggers and schedules: false → skip the work (no pushes while paused). */
export async function serviceIsOn(): Promise<boolean> {
  const status = await currentLicenseStatus();
  return status === null || isServiceOn(status);
}

/** For callables: refuse while paused, with a message the apps show as is. */
export async function assertServiceOn(): Promise<void> {
  if (!(await serviceIsOn())) {
    throw new HttpsError("failed-precondition", SERVICE_PAUSED_MESSAGE, { reason: "service-paused" });
  }
}
