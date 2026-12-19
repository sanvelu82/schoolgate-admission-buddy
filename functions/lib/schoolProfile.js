// School Profile on the server: read from app_settings/school at most once
// every 5 minutes per function instance (the bus-location trigger runs often).
import { getFirestore } from "firebase-admin/firestore";
import { defineString } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { SCHOOL_PROFILE_COLLECTION, SCHOOL_PROFILE_DOC_ID, normalizeSchoolProfile, } from "./schoolProfileLogic.js";
/**
 * Per-school settings that must not be editable from the website (Firestore is
 * still broadly writable). Set them in functions/.env.<projectId>; deploying to a
 * project without that file asks for them.
 */
/** Comma-separated usernames the office signs in with on the website. */
export const ADMIN_USERNAMES_PARAM = defineString("ADMIN_USERNAMES", {
    description: "Website office login usernames, comma separated (e.g. UDISE code,school email)",
});
/** Where fee-bill edit/delete OTPs are emailed. */
export const FEE_OTP_EMAIL_PARAM = defineString("FEE_OTP_EMAIL", {
    description: "Email address that receives the fee-bill edit/delete OTP",
});
export function adminUsernames() {
    return ADMIN_USERNAMES_PARAM.value()
        .split(",")
        .map((u) => u.trim().toLowerCase())
        .filter(Boolean);
}
export function projectId() {
    if (process.env.GCLOUD_PROJECT)
        return process.env.GCLOUD_PROJECT;
    try {
        return JSON.parse(process.env.FIREBASE_CONFIG ?? "{}").projectId ?? "";
    }
    catch {
        return "";
    }
}
const CACHE_MS = 5 * 60 * 1000;
let cached = null;
let expiresAt = 0;
let inFlight = null;
/** Last loaded profile (or the project default), without waiting. */
export function currentSchoolProfile() {
    if (!cached)
        cached = normalizeSchoolProfile(null, projectId());
    return cached;
}
/** Fresh-enough profile. Call at the start of any handler that uses it. */
export async function loadSchoolProfile() {
    if (cached && Date.now() < expiresAt)
        return cached;
    if (!inFlight) {
        inFlight = getFirestore()
            .collection(SCHOOL_PROFILE_COLLECTION)
            .doc(SCHOOL_PROFILE_DOC_ID)
            .get()
            .then((snap) => {
            cached = normalizeSchoolProfile(snap.exists ? snap.data() : null, projectId());
            expiresAt = Date.now() + CACHE_MS;
            return cached;
        })
            .catch((err) => {
            logger.warn("School profile read failed; using last known profile", { err: String(err) });
            expiresAt = Date.now() + 30 * 1000; // retry soon
            return currentSchoolProfile();
        })
            .finally(() => {
            inFlight = null;
        });
    }
    return inFlight;
}
