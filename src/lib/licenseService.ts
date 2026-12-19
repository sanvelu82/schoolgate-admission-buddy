// School license on the website: one live listener on license/current, so a
// pause from the seller console shows up at once on every open admin page.
import { useEffect, useState, useSyncExternalStore } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "./firebase";
import { FIREBASE_PROJECT_ID } from "./schoolProfileService";
import {
  LICENSE_COLLECTION,
  LICENSE_DOC_ID,
  licenseStatus,
  normalizeLicense,
  type LicenseRecord,
  type LicenseStatus,
} from "../../functions/src/licenseLogic";

export * from "../../functions/src/licenseLogic";

type State = { license: LicenseRecord | null; loaded: boolean };

let state: State = { license: null, loaded: false };
const listeners = new Set<() => void>();
let unsubscribe: (() => void) | null = null;

function start() {
  if (unsubscribe) return;
  unsubscribe = onSnapshot(
    doc(db, LICENSE_COLLECTION, LICENSE_DOC_ID),
    (snap) => {
      state = { license: normalizeLicense(snap.exists() ? snap.data() : null, FIREBASE_PROJECT_ID), loaded: true };
      listeners.forEach((l) => l());
    },
    (err) => {
      // Can't read it (offline, …): keep working rather than locking the office out.
      console.warn("License could not be read", err);
      state = { ...state, loaded: true };
      listeners.forEach((l) => l());
    },
  );
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * License status, re-checked every minute so the page pauses on its own when
 * the end date passes. `status` is null until the first answer (or if unreadable).
 */
export function useLicenseStatus(): { status: LicenseStatus | null; license: LicenseRecord | null; loaded: boolean } {
  const s = useSyncExternalStore(subscribe, () => state);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => window.clearInterval(id);
  }, []);
  return { status: s.license ? licenseStatus(s.license, now) : null, license: s.license, loaded: s.loaded };
}
